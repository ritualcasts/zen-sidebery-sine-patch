/*
 * Native Sidebery for Zen
 *
 * Original concept/script:
 *   Erudition - https://gist.github.com/Erudition/36f5932e0874fc7ddde9fbe5ee15595f
 *
 * Adapted for Sine:
 * - uses Sine's `scripts` metadata instead of fx-autoconfig headers
 * - waits for Zen's browser chrome and Sidebery to be available
 * - is idempotent (safe to run more than once)
 * - cleans up an earlier instance before re-initializing
 * - supports newly opened browser windows because the script runs in browser.xhtml
 *
 * NOTE:
 * This script intentionally uses privileged Firefox/Zen chrome APIs.
 */

(() => {
  "use strict";

  const STATE_KEY = "__nativeSideberySine";
  const SIDEbery_ID = "sidebery";
  const TABS_SELECTOR = "#TabsToolbar-customization-target";
  const MAX_WAIT_MS = 15000;
  const POLL_MS = 100;

  // If Sine re-injects this script, clean up the previous instance first.
  try {
    if (window[STATE_KEY]?.cleanup) {
      window[STATE_KEY].cleanup();
    }
  } catch (error) {
    console.warn("[Native Sidebery] Previous instance cleanup failed:", error);
  }

  const state = {
    browser: null,
    oldTabsContainer: null,
    oldTabsDisplay: "",
    zoomHandlers: [],
    waitTimer: null,
    cleanedUp: false,
  };

  window[STATE_KEY] = {
    cleanup,
    state,
  };

  function log(...args) {
    console.log("[Native Sidebery]", ...args);
  }

  function warn(...args) {
    console.warn("[Native Sidebery]", ...args);
  }

  function getSideberyPolicy() {
    try {
      if (typeof WebExtensionPolicy === "undefined") {
        return null;
      }

      return WebExtensionPolicy
        .getActiveExtensions()
        .find((extension) => extension.name === "Sidebery") ?? null;
    } catch (error) {
      warn("Unable to query WebExtensionPolicy:", error);
      return null;
    }
  }

  function getTabsContainer() {
    return document.querySelector(TABS_SELECTOR);
  }

  function createSidebery(policy, tabsContainer) {
    const extension = policy.extension;
    const sidebarURI = extension?.manifest?.sidebar_action?.default_panel;

    if (!sidebarURI) {
      throw new Error("Sidebery does not expose sidebar_action.default_panel");
    }

    // Sidebery's UI needs a permissive CSP for the way its extension page
    // is being embedded into a privileged browser chrome <browser>.
    policy.baseCSP =
      "script-src 'self' https://* http://localhost:* http://127.0.0.1:* " +
      "moz-extension: blob: filesystem: 'unsafe-eval' " +
      "'wasm-unsafe-eval' 'unsafe-inline' chrome:;";

    const browserElement = document.createXULElement("browser");

    browserElement.setAttribute("id", SIDEbery_ID);
    browserElement.setAttribute("type", "content");
    browserElement.setAttribute("flex", "1");
    browserElement.setAttribute("disableglobalhistory", "true");
    browserElement.setAttribute("messagemanagergroup", "webext-browsers");
    browserElement.setAttribute("autocompletepopup", "PopupAutoComplete");
    browserElement.setAttribute("transparent", "true");

    // Keep the embedded browser in Sidebery's extension browsing-context group.
    if (policy.browsingContextGroupId) {
      browserElement.setAttribute(
        "initialBrowsingContextGroupId",
        policy.browsingContextGroupId
      );
    }

    browserElement.setAttribute("remote", "true");
    browserElement.setAttribute("remoteType", "extension");
    browserElement.setAttribute("src", sidebarURI);

    tabsContainer.insertAdjacentElement("beforebegin", browserElement);

    state.browser = browserElement;
    state.oldTabsContainer = tabsContainer;
    state.oldTabsDisplay = tabsContainer.style.display;

    // Hide Zen's native tab strip while Sidebery is embedded.
    tabsContainer.style.display = "none";

    installZoomSync(browserElement);

    browserElement.addEventListener(
      "DOMWindowClose",
      (event) => event.stopPropagation()
    );

    initializeExtensionBrowser(browserElement);

    log("Sidebery embedded successfully.");
  }

  function installZoomSync(browserElement) {
    const enlarge = () => {
      try {
        const outerBrowser = window.gBrowser?.selectedBrowser;
        const zoomManager = window.ZoomManager;

        if (!outerBrowser || !zoomManager) return;

        let zoom = outerBrowser.fullZoom + 0.1;
        zoom = Math.min(zoom, zoomManager.MAX);
        outerBrowser.fullZoom = zoom;
      } catch (error) {
        warn("Zoom increase failed:", error);
      }
    };

    const reduce = () => {
      try {
        const outerBrowser = window.gBrowser?.selectedBrowser;
        const zoomManager = window.ZoomManager;

        if (!outerBrowser || !zoomManager) return;

        let zoom = outerBrowser.fullZoom - 0.1;
        zoom = Math.max(zoom, zoomManager.MIN);
        outerBrowser.fullZoom = zoom;
      } catch (error) {
        warn("Zoom decrease failed:", error);
      }
    };

    browserElement.addEventListener("DoZoomEnlargeBy10", enlarge, true);
    browserElement.addEventListener("DoZoomReduceBy10", reduce, true);

    state.zoomHandlers.push(
      ["DoZoomEnlargeBy10", enlarge],
      ["DoZoomReduceBy10", reduce]
    );
  }

  function initializeExtensionBrowser(browserElement) {
    try {
      const { ExtensionParent } = ChromeUtils.importESModule(
        "resource://gre/modules/ExtensionParent.sys.mjs"
      );

      ExtensionParent.apiManager.emit(
        "extension-browser-inserted",
        browserElement,
        null
      );

      browserElement.messageManager.loadFrameScript(
        "chrome://extensions/content/ext-browser-content.js",
        false,
        true
      );

      browserElement.messageManager.sendAsyncMessage(
        "Extension:InitBrowser",
        {
          stylesheets: ["chrome://browser/content/extension.css"],
        }
      );

      log("Sidebery extension browser initialized.");
    } catch (error) {
      warn("Could not initialize Sidebery extension browser:", error);
    }
  }

  function tryInitialize() {
    if (state.cleanedUp) return true;

    const existing = document.getElementById(SIDEbery_ID);
    if (existing) {
      log("Sidebery integration already exists; leaving it alone.");
      state.browser = existing;
      return true;
    }

    const policy = getSideberyPolicy();
    const tabsContainer = getTabsContainer();

    if (!policy || !tabsContainer) {
      return false;
    }

    createSidebery(policy, tabsContainer);
    return true;
  }

  function waitForEnvironment() {
    const start = performance.now();

    const tick = () => {
      if (state.cleanedUp) return;

      try {
        if (tryInitialize()) {
          state.waitTimer = null;
          return;
        }
      } catch (error) {
        warn("Initialization attempt failed:", error);
      }

      if (performance.now() - start >= MAX_WAIT_MS) {
        state.waitTimer = null;
        warn(
          "Timed out waiting for Sidebery/Zen chrome. " +
          "Make sure Sidebery is installed and enabled."
        );
        return;
      }

      state.waitTimer = window.setTimeout(tick, POLL_MS);
    };

    tick();
  }

  function cleanup() {
    if (state.cleanedUp) return;
    state.cleanedUp = true;

    if (state.waitTimer !== null) {
      window.clearTimeout(state.waitTimer);
      state.waitTimer = null;
    }

    const browserElement = state.browser;

    if (browserElement) {
      for (const [eventName, handler] of state.zoomHandlers) {
        try {
          browserElement.removeEventListener(eventName, handler, true);
        } catch {}
      }

      try {
        browserElement.remove();
      } catch {}

      state.browser = null;
    }

    if (state.oldTabsContainer?.isConnected) {
      state.oldTabsContainer.style.display = state.oldTabsDisplay;
    }

    state.oldTabsContainer = null;
    state.zoomHandlers = [];

    if (window[STATE_KEY]?.state === state) {
      delete window[STATE_KEY];
    }

    log("Cleaned up.");
  }

  // browser.xhtml is normally already parsed when Sine injects the script,
  // but this also handles early execution.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", waitForEnvironment, {
      once: true,
    });
  } else {
    waitForEnvironment();
  }
})();

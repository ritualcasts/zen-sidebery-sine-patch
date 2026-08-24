# Native Sidebery for Zen — Sine mod

This is a Sine-compatible adaptation of Erudition's **Sidebery replacement for Zen Browser Tabs**:

https://gist.github.com/Erudition/36f5932e0874fc7ddde9fbe5ee15595f

It embeds Sidebery's extension sidebar as a privileged XUL `<browser>` immediately before Zen's native tab toolbar and hides the native tab container.

## Requirements

- Zen Browser
- Sidebery extension installed and enabled
- Sine 2.3 or newer

Sine 2.3 introduced the current JavaScript management system and the `scripts` metadata format.

## Installation

1. Open Zen Settings.
2. Open **Sine**.
3. Choose the option to install/add a local or GitHub Sine mod.
4. Point Sine at this repository/folder.
5. Enable **Native Sidebery for Zen**.
6. No browser restart should be required.

If installing from a local folder, use the folder containing `theme.json`.

## What this version changes

Compared with the original Gist:

- Uses Sine's `scripts` metadata.
- No `fx-autoconfig` headers.
- Waits for Sidebery and Zen's tab toolbar to exist.
- Safe to execute more than once.
- Removes a previous injected Sidebery browser before reinitializing.
- Handles Sidebery not being ready immediately.
- Cleans up the injected browser when the script is explicitly re-run.
- Runs against `chrome://browser/content/browser.xhtml`, so it applies to Zen browser windows.

## Restart-free behavior

Sine 2.3 introduced instant JS loading and live JS management. This mod is written to be safe with that system.

The script itself does **not** require a browser restart to initialize after Sine loads it. If Sidebery is not yet available at the moment of injection, it waits briefly rather than failing immediately.

The script is also idempotent: re-running it won't create multiple Sidebery panels.

## Sidebery CSS

For a more native-looking transparent integration, Erudition recommends putting the following in Sidebery's:

**Sidebery Settings → Styles editor → Sidebar**

```css
#root.root {--frame-bg: transparent;}
#root.root {--toolbar-bg: transparent;}
:root {background-color: transparent;}
```

## Important limitation

The underlying Firefox/Zen APIs used by this integration are internal browser APIs. Zen or Firefox updates can therefore break the integration even when Sine itself continues working.

This mod intentionally follows the original Gist's architecture rather than attempting to replace Sidebery with a normal web-extension API.

## Credits

Original script/concept: Erudition

https://gist.github.com/Erudition/36f5932e0874fc7ddde9fbe5ee15595f

Sine compatibility adaptation: OpenAI

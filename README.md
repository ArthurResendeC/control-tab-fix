# Ctrl+Tab Previews

A mod for [Zen Browser](https://zen-browser.app), installed through [Sine](https://github.com/CosmoCreeper/Sine), that replaces the default `Ctrl+Tab` with a carousel of tab thumbnails.

![The Ctrl+Tab panel cycling through tab thumbnails in a carousel](assets/demo.gif)

Works on Windows, macOS and Linux (tested on CachyOS).

## Features

- **Tab carousel:** the selected tab sits front and center, with smaller neighbors on either side.
- **Most recently used order:** a single `Ctrl+Tab` takes you back to the last tab you used. You can also follow the tab bar order.
- **Fresh thumbnails:** the selected tab and its neighbors are recaptured as you move through the panel, and each tab is captured when you leave it.
- **Unloaded tabs:** they stay in the list with their last saved thumbnail, even after restarting Zen. Without a thumbnail, the card shows the favicon and title.
- **Footer:** the selected tab's favicon and title, one dot per tab (up to 10 tabs), and a `position / total` counter.
- **Fits in with Zen:** it uses your theme's accent color and respects the system's reduced motion setting.

Unloaded pinned tabs and Essentials don't appear in the panel. In private windows, the mod doesn't save thumbnails to disk.

## Installation

You need Zen with [Sine](https://github.com/CosmoCreeper/Sine#%EF%B8%8F-installation) installed.

1. In `about:config`, set these two prefs:

   | Pref | Value | Why |
   |---|---|---|
   | `sine.allow-unsafe-js` | `true` | **Required.** Without it, Sine ignores JavaScript from mods outside its store: the mod shows as enabled but does nothing |
   | `browser.ctrlTab.sortByRecentlyUsed` | `false` | Turns off the native panel so it doesn't compete for the shortcut |

2. In Zen's settings, open the Sine section and install the mod using this repository's URL:

   ```
   https://github.com/ArthurResendeC/control-tab-fix
   ```

3. Quit Zen completely and open it again.

Prefs are set per profile, so repeat step 1 on each computer or profile.

## Shortcuts

On macOS, the key is also `Ctrl`, not `Cmd`.

| Action | Shortcut |
|---|---|
| Open the panel and move forward | `Ctrl+Tab` |
| Move backward | `Ctrl+Shift+Tab` |
| Navigate while the panel is open | `←` / `→` |
| Switch to the selected tab | Release `Ctrl` |
| Go straight to a tab | Click its card |
| Cancel | `Esc` |

## Settings

Optional, in `about:config`. If a pref doesn't exist, create it as a boolean.

| Pref | Default | Effect |
|---|---|---|
| `zen.mods.ctrl-tab-previews.enabled` | `true` | Turns the panel on or off |
| `zen.mods.ctrl-tab-previews.sort-by-recent` | `true` | Most recently used order. When `false`, follows the tab bar order |
| `zen.mods.ctrl-tab-previews.show-pending` | `true` | Shows regular unloaded tabs |

## Troubleshooting

- **The mod is enabled, but the shortcut hasn't changed:** check that `sine.allow-unsafe-js` is `true`, then restart Zen.
- **The panel doesn't open:** you need at least two tabs that can appear in the list. Unloaded pinned tabs and Essentials don't count.
- **Cards appear without thumbnails:** check that `browser.pagethumbnails.capturing_disabled` is `false`.

To dig deeper, turn on `devtools.chrome.enabled` and `devtools.debugger.remote-enabled`, open the Browser Toolbox (`Cmd+Option+Shift+I` on macOS, `Ctrl+Alt+Shift+I` on Linux), and look for `[ctrl-tab-previews]` in the console. If `window.gZenCtrlTabPreviews` returns `undefined`, the mod wasn't loaded.

## Credits and license

Port of the panel proposed by gordonn in Zen's [PR #12397](https://github.com/zen-browser/desktop/pull/12397). Code licensed under the [MPL 2.0](http://mozilla.org/MPL/2.0/).

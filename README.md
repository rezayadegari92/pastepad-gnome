# PastePad

**Clipboard history for GNOME, Windows 11 style.**
Press <kbd>Super</kbd> + <kbd>V</kbd> to see everything you copied, text and images, in a small popup next to your mouse.

![PastePad screenshot](docs/screenshot.png)

## Features

- 📋 **Text and images.** Screenshots and copied pictures show as thumbnails.
- ⌨️ **<kbd>Super</kbd> + <kbd>V</kbd>** opens a compact floating panel. The screen isn't dimmed or locked.
- 🔍 **Search** through your history as you type.
- 📌 **Pin** items so they stay at the top and are never removed.
- ⚡ **Paste on select.** Choose an item and it's pasted straight into the window you were using.
- 💾 **History survives restarts.** It's stored locally in `~/.local/share/pastepad/`.
- 🔒 **Skips passwords** that password managers mark as secret.
- 🪶 **Works on Wayland**, where most clipboard managers struggle.

## Requirements

- GNOME Shell **46** (Ubuntu 24.04 LTS)
- Works on both Wayland and X11

## Install

```bash
git clone https://github.com/rezayadegari92/pastepad-gnome.git
cd pastepad-gnome
./install.sh
```

Then **log out and log back in**, and enable it:

```bash
gnome-extensions enable pastepad@rezayadegari92.github.io
```

> The installer moves GNOME's notification panel shortcut from <kbd>Super</kbd> + <kbd>V</kbd> to <kbd>Super</kbd> + <kbd>M</kbd>, so PastePad can use <kbd>Super</kbd> + <kbd>V</kbd>.

## Usage

| Key / action | What it does |
|---|---|
| <kbd>Super</kbd> + <kbd>V</kbd> | Open / close PastePad |
| <kbd>↑</kbd> <kbd>↓</kbd> | Move between items |
| <kbd>Enter</kbd> or click | Paste the selected item |
| Type | Search |
| <kbd>Shift</kbd> + <kbd>Delete</kbd> | Remove the selected item |
| <kbd>Esc</kbd>, ✕ button, click outside | Close |
| 📌 button | Pin / unpin |
| **Clear all** | Remove everything except pinned items |

> **Terminals:** most terminals paste with <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>V</kbd>, so auto-paste won't work there. The item is still copied, so just press that shortcut.

## Settings

```bash
SCHEMA_DIR=~/.local/share/gnome-shell/extensions/pastepad@rezayadegari92.github.io/schemas

# keep 100 items instead of 50
gsettings --schemadir $SCHEMA_DIR set org.gnome.shell.extensions.pastepad max-items 100

# only copy when choosing an item, don't auto-paste
gsettings --schemadir $SCHEMA_DIR set org.gnome.shell.extensions.pastepad paste-on-select false

# hide the top bar icon
gsettings --schemadir $SCHEMA_DIR set org.gnome.shell.extensions.pastepad show-indicator false

# change the shortcut
gsettings --schemadir $SCHEMA_DIR set org.gnome.shell.extensions.pastepad toggle-shortcut "['<Super><Shift>v']"
```

Log out and back in after changing `max-items` or `show-indicator`.

## Uninstall

```bash
./uninstall.sh           # remove the extension, keep your history
./uninstall.sh --purge   # also delete your saved history
```

## Development

GNOME caches extension code, so on Wayland you have to log out and back in to see changes. To test faster, run a nested GNOME Shell in a window:

```bash
dbus-run-session -- gnome-shell --nested --wayland
```

Watch the logs:

```bash
journalctl -f -o cat /usr/bin/gnome-shell | grep -i -E "pastepad|error"
```

### Project layout

| File | Purpose |
|---|---|
| `extension.js` | Watches the clipboard, registers the shortcut, pastes |
| `dialog.js` | The popup panel (UI and keyboard handling) |
| `history.js` | Saves and loads history (JSON and image files) |
| `stylesheet.css` | Look and feel |
| `schemas/` | Settings (shortcut, limits, options) |

## License

[GPL-2.0-or-later](LICENSE), the same license GNOME Shell uses.

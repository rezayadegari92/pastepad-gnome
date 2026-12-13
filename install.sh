#!/usr/bin/env bash
# Installs the PastePad GNOME Shell extension for the current user.
set -e

UUID="pastepad@rezayadegari92.github.io"
SRC="$(cd "$(dirname "$0")" && pwd)"
EXT_DIR="$HOME/.local/share/gnome-shell/extensions"
DEST="$EXT_DIR/$UUID"

# Remove the early test version ("my-clipboard@reza") if it is installed.
# Your history is kept: PastePad moves it over automatically.
if [ -d "$EXT_DIR/my-clipboard@reza" ]; then
    echo "→ Removing old test version (my-clipboard@reza)"
    gnome-extensions disable my-clipboard@reza 2>/dev/null || true
    rm -rf "$EXT_DIR/my-clipboard@reza"
fi

echo "→ Copying files to $DEST"
mkdir -p "$DEST"
cp -r "$SRC/metadata.json" "$SRC/extension.js" "$SRC/history.js" \
      "$SRC/dialog.js" "$SRC/stylesheet.css" "$SRC/schemas" "$DEST/"

echo "→ Compiling settings schema"
glib-compile-schemas "$DEST/schemas"

echo "→ Moving the notification panel shortcut from Super+V to Super+M"
gsettings set org.gnome.shell.keybindings toggle-message-tray "['<Super>m']"

echo "→ Stopping CopyQ (if running) so it doesn't fight over the clipboard"
pkill -x copyq 2>/dev/null || true

echo
echo "Done. Now:"
echo "  1. Log out and log back in (Wayland needs this to load new code)"
echo "  2. Run:  gnome-extensions enable $UUID"
echo "  3. Copy something, then press Super+V"

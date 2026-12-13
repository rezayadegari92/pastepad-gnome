#!/usr/bin/env bash
# Removes PastePad. Pass --purge to also delete your saved clipboard history.
set -e

UUID="pastepad@rezayadegari92.github.io"

gnome-extensions disable "$UUID" 2>/dev/null || true
rm -rf "$HOME/.local/share/gnome-shell/extensions/$UUID"
gsettings reset org.gnome.shell.keybindings toggle-message-tray

if [ "$1" = "--purge" ]; then
    rm -rf "$HOME/.local/share/pastepad"
    echo "Clipboard history deleted."
fi

echo "PastePad removed. Log out and back in to finish."

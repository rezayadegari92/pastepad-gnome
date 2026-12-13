// PastePad — clipboard history for GNOME Shell 46 (Wayland & X11)

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {History} from './history.js';
import {ClipboardDialog} from './dialog.js';

const CB = St.ClipboardType.CLIPBOARD;
const TEXT_TYPES = ['text/plain', 'text/plain;charset=utf-8', 'UTF8_STRING', 'STRING', 'TEXT'];

export default class PastePadExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._history = new History(this._settings.get_int('max-items'));
        this._clipboard = St.Clipboard.get_default();
        this._dialog = null;
        this._readTimeout = 0;
        this._pasteTimeout = 0;

        // Watch for anything new copied to the clipboard
        this._selection = global.display.get_selection();
        this._ownerChangedId = this._selection.connect('owner-changed', (_sel, type) => {
            if (type !== Meta.SelectionType.SELECTION_CLIPBOARD)
                return;
            if (this._readTimeout)
                GLib.source_remove(this._readTimeout);
            // small delay: the new owner needs a moment to offer its data
            this._readTimeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
                this._readTimeout = 0;
                this._readClipboard();
                return GLib.SOURCE_REMOVE;
            });
        });

        // Super+V
        Main.wm.addKeybinding('toggle-shortcut', this._settings,
            Meta.KeyBindingFlags.NONE,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._toggle());

        // Top bar icon
        if (this._settings.get_boolean('show-indicator')) {
            this._indicator = new PanelMenu.Button(0.0, 'PastePad', true);
            this._indicator.add_child(new St.Icon({
                icon_name: 'edit-paste-symbolic',
                style_class: 'system-status-icon',
            }));
            this._indicator.connect('button-press-event', () => {
                this._toggle();
                return Clutter.EVENT_STOP;
            });
            Main.panel.addToStatusArea(this.uuid, this._indicator);
        }

        this._maxItemsId = this._settings.connect('changed::max-items', () => {
            this._history.maxItems = this._settings.get_int('max-items');
        });
    }

    disable() {
        if (this._readTimeout)
            GLib.source_remove(this._readTimeout);
        if (this._pasteTimeout)
            GLib.source_remove(this._pasteTimeout);
        this._readTimeout = this._pasteTimeout = 0;

        this._selection?.disconnect(this._ownerChangedId);
        this._settings?.disconnect(this._maxItemsId);
        Main.wm.removeKeybinding('toggle-shortcut');

        this._dialog?.destroy();
        this._indicator?.destroy();
        this._virtualKeyboard?.run_dispose();

        this._dialog = this._indicator = this._virtualKeyboard = null;
        this._selection = this._clipboard = this._history = this._settings = null;
    }

    _readClipboard() {
        if (!this._clipboard)
            return;
        const mimes = this._clipboard.get_mimetypes(CB) ?? [];
        if (mimes.length === 0)
            return;
        // password managers mark secrets with this — don't store them
        if (mimes.includes('x-kde-passwordManagerHint'))
            return;

        if (mimes.some(m => TEXT_TYPES.includes(m))) {
            this._clipboard.get_text(CB, (_c, text) => {
                if (text)
                    this._history?.addText(text);
            });
            return;
        }

        const imageMime = mimes.find(m => m === 'image/png') ?? mimes.find(m => m.startsWith('image/'));
        if (imageMime) {
            this._clipboard.get_content(CB, imageMime, (_c, bytes) => {
                if (bytes && bytes.get_size() > 0)
                    this._history?.addImage(bytes, imageMime);
            });
        }
    }

    _toggle() {
        if (this._dialog) {
            this._dialog.close();
            return;
        }
        this._dialog = new ClipboardDialog(this._history, item => this._activate(item));
        this._dialog.connect('destroy', () => {
            this._dialog = null;
        });
        this._dialog.open();
    }

    _activate(item) {
        try {
            if (item.type === 'text') {
                this._clipboard.set_text(CB, item.text);
            } else {
                const [, contents] = Gio.File.new_for_path(item.path).load_contents(null);
                this._clipboard.set_content(CB, item.mime, new GLib.Bytes(contents));
            }
        } catch (e) {
            console.error(`[pastepad] could not restore item: ${e}`);
            return;
        }

        if (this._settings.get_boolean('paste-on-select')) {
            // wait for the popup to close and the previous window to get focus back
            this._pasteTimeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
                this._pasteTimeout = 0;
                this._sendCtrlV();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _sendCtrlV() {
        if (!this._virtualKeyboard) {
            const seat = Clutter.get_default_backend().get_default_seat();
            this._virtualKeyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        }
        const vk = this._virtualKeyboard;
        const t = GLib.get_monotonic_time();
        vk.notify_keyval(t, Clutter.KEY_Control_L, Clutter.KeyState.PRESSED);
        vk.notify_keyval(t, Clutter.KEY_v, Clutter.KeyState.PRESSED);
        vk.notify_keyval(t, Clutter.KEY_v, Clutter.KeyState.RELEASED);
        vk.notify_keyval(t, Clutter.KEY_Control_L, Clutter.KeyState.RELEASED);
    }
}

// Stores the clipboard history on disk:
//   ~/.local/share/pastepad/history.json   (list of items)
//   ~/.local/share/pastepad/images/         (copied images)

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

const MAX_TEXT_LENGTH = 100000; // skip giant texts

export class History {
    constructor(maxItems) {
        this.maxItems = maxItems;
        this._dir = GLib.build_filenamev([GLib.get_user_data_dir(), 'pastepad']);
        this._imgDir = GLib.build_filenamev([this._dir, 'images']);
        this._migrateOldData();
        GLib.mkdir_with_parents(this._imgDir, 0o700);
        this._file = Gio.File.new_for_path(GLib.build_filenamev([this._dir, 'history.json']));
        this.items = [];
        this._load();
    }

    // Move history from the old "my-clipboard" folder (early test version), once.
    _migrateOldData() {
        const oldDir = Gio.File.new_for_path(
            GLib.build_filenamev([GLib.get_user_data_dir(), 'my-clipboard']));
        const newDir = Gio.File.new_for_path(this._dir);
        if (oldDir.query_exists(null) && !newDir.query_exists(null)) {
            try {
                oldDir.move(newDir, Gio.FileCopyFlags.NONE, null, null);
            } catch (e) {
                console.error(`[pastepad] could not move old history: ${e}`);
            }
        }
    }

    _load() {
        try {
            const [, contents] = this._file.load_contents(null);
            this.items = JSON.parse(new TextDecoder().decode(contents));
        } catch (e) {
            this.items = [];
        }
        // image paths are rebuilt from the file name, so the folder can move
        this.items.forEach(i => {
            if (i.type === 'image')
                i.path = GLib.build_filenamev([this._imgDir, GLib.path_get_basename(i.path)]);
        });
        // drop image items whose file was deleted
        this.items = this.items.filter(i =>
            i.type === 'text' || GLib.file_test(i.path, GLib.FileTest.EXISTS));
    }

    save() {
        try {
            const data = new TextEncoder().encode(JSON.stringify(this.items));
            this._file.replace_contents(data, null, false,
                Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        } catch (e) {
            console.error(`[pastepad] save failed: ${e}`);
        }
    }

    // Items for display: pinned first, then newest first
    sorted() {
        return [...this.items.filter(i => i.pinned), ...this.items.filter(i => !i.pinned)];
    }

    _moveToTop(index) {
        const [item] = this.items.splice(index, 1);
        item.time = Date.now();
        this.items.unshift(item);
    }

    addText(text) {
        if (!text || !text.trim() || text.length > MAX_TEXT_LENGTH)
            return;
        const index = this.items.findIndex(i => i.type === 'text' && i.text === text);
        if (index === 0)
            return;
        if (index > 0) {
            this._moveToTop(index);
        } else {
            this.items.unshift({
                id: GLib.uuid_string_random(),
                type: 'text',
                text,
                pinned: false,
                time: Date.now(),
            });
        }
        this._trim();
        this.save();
    }

    addImage(bytes, mime) {
        const hash = GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, bytes);
        const index = this.items.findIndex(i => i.type === 'image' && i.hash === hash);
        if (index === 0)
            return;
        if (index > 0) {
            this._moveToTop(index);
        } else {
            const ext = (mime.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
            const path = GLib.build_filenamev([this._imgDir, `${hash}.${ext}`]);
            try {
                Gio.File.new_for_path(path).replace_contents(bytes.toArray(), null, false,
                    Gio.FileCreateFlags.REPLACE_DESTINATION, null);
            } catch (e) {
                console.error(`[pastepad] could not save image: ${e}`);
                return;
            }
            this.items.unshift({
                id: GLib.uuid_string_random(),
                type: 'image',
                path,
                mime,
                hash,
                pinned: false,
                time: Date.now(),
            });
        }
        this._trim();
        this.save();
    }

    _deleteFile(item) {
        if (item.type !== 'image')
            return;
        try {
            Gio.File.new_for_path(item.path).delete(null);
        } catch (e) { /* already gone */ }
    }

    _trim() {
        let unpinned = 0;
        this.items = this.items.filter(item => {
            if (item.pinned)
                return true;
            unpinned++;
            if (unpinned <= this.maxItems)
                return true;
            this._deleteFile(item);
            return false;
        });
    }

    togglePin(id) {
        const item = this.items.find(i => i.id === id);
        if (item) {
            item.pinned = !item.pinned;
            this.save();
        }
    }

    remove(id) {
        const index = this.items.findIndex(i => i.id === id);
        if (index < 0)
            return;
        this._deleteFile(this.items[index]);
        this.items.splice(index, 1);
        this.save();
    }

    clearUnpinned() {
        this.items.filter(i => !i.pinned).forEach(i => this._deleteFile(i));
        this.items = this.items.filter(i => i.pinned);
        this.save();
    }
}

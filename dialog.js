// The Super+V popup: a small floating panel (Windows 11 style).
//
// How it works:
//  - A transparent full-screen layer catches clicks outside the panel (to close it).
//    It is invisible: the screen is NOT dimmed.
//  - The panel itself opens next to the mouse pointer.
//  - Ways to close: Esc, the ✕ button, clicking outside, Super+V again.

import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

function timeAgo(ms) {
    const s = Math.floor((Date.now() - ms) / 1000);
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m} min ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} h ago`;
    return `${Math.floor(h / 24)} d ago`;
}

function preview(text) {
    const lines = text.replace(/\t/g, '    ').split('\n').filter(l => l.trim() !== '');
    let out = lines.slice(0, 3).map(l => (l.length > 80 ? `${l.slice(0, 80)}…` : l)).join('\n');
    if (lines.length > 3)
        out += '\n…';
    return out || text.trim();
}

function iconButton(iconName, extraClass = '') {
    return new St.Button({
        style_class: `myclip-icon-btn ${extraClass}`,
        can_focus: false,
        child: new St.Icon({icon_name: iconName, icon_size: 14}),
    });
}

export const ClipboardDialog = GObject.registerClass(
class ClipboardDialog extends St.Widget {
    _init(history, onActivate) {
        // full-screen, transparent, catches outside clicks
        super._init({reactive: true, x: 0, y: 0});
        this.add_constraint(new Clutter.BindConstraint({
            source: global.stage,
            coordinate: Clutter.BindCoordinate.ALL,
        }));

        this._history = history;
        this._onActivate = onActivate;
        this._rows = [];
        this._selected = 0;
        this._grab = null;
        this._closing = false;

        this._panel = new St.BoxLayout({
            vertical: true,
            reactive: true,
            style_class: 'myclip-panel',
        });
        this._panel.set_pivot_point(0.5, 0);
        this.add_child(this._panel);

        // ── Header: title, Clear all, ✕ ──
        const header = new St.BoxLayout({style_class: 'myclip-header'});
        header.add_child(new St.Label({
            text: 'Clipboard',
            style_class: 'myclip-title',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const clearBtn = new St.Button({
            label: 'Clear all',
            style_class: 'myclip-clear',
            can_focus: false,
            y_align: Clutter.ActorAlign.CENTER,
        });
        clearBtn.connect('clicked', () => {
            this._history.clearUnpinned();
            this._selected = 0;
            this._rebuild();
        });
        header.add_child(clearBtn);
        const closeBtn = iconButton('window-close-symbolic', 'myclip-close');
        closeBtn.y_align = Clutter.ActorAlign.CENTER;
        closeBtn.connect('clicked', () => this.close());
        header.add_child(closeBtn);
        this._panel.add_child(header);

        // ── Search ──
        this._search = new St.Entry({
            hint_text: 'Search',
            style_class: 'myclip-search',
            can_focus: true,
            x_expand: true,
            primary_icon: new St.Icon({icon_name: 'edit-find-symbolic', icon_size: 14}),
        });
        this._panel.add_child(this._search);

        // ── List ──
        this._list = new St.BoxLayout({vertical: true, style_class: 'myclip-list'});
        this._scroll = new St.ScrollView({
            style_class: 'myclip-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
        });
        this._scroll.child = this._list;
        this._panel.add_child(this._scroll);

        // ── Footer hint ──
        this._panel.add_child(new St.Label({
            text: '↑↓ select   ·   Enter paste   ·   Esc close',
            style_class: 'myclip-footer',
            x_align: Clutter.ActorAlign.CENTER,
        }));

        // events
        this._search.clutter_text.connect('text-changed', () => {
            this._selected = 0;
            this._rebuild();
        });
        this._search.clutter_text.connect('key-press-event', (_a, e) => this._onKey(e));
        this.connect('key-press-event', (_a, e) => this._onKey(e));

        // Click / tap outside the panel → close.
        // (We check the click position, because GNOME 46 removed event.get_source().)
        this.connect('button-press-event', (_a, event) => {
            if (!this._isInsidePanel(event)) {
                this.close();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        this.connect('touch-event', (_a, event) => {
            if (event.type() === Clutter.EventType.TOUCH_BEGIN && !this._isInsidePanel(event)) {
                this.close();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        this.connect('destroy', () => this._releaseGrab());

        this._rebuild();
    }

    // ───────────── open / close ─────────────

    open() {
        Main.layoutManager.uiGroup.add_child(this);

        this._grab = Main.pushModal(this, {actionMode: Shell.ActionMode.POPUP});
        if (this._grab.get_seat_state() === Clutter.GrabState.NONE) {
            this._releaseGrab();
            this.destroy();
            return false;
        }

        this._placeNearPointer();
        this._panel.opacity = 0;
        this._panel.scale_x = this._panel.scale_y = 0.96;
        this._panel.ease({
            opacity: 255,
            scale_x: 1,
            scale_y: 1,
            duration: 140,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
        this._search.grab_key_focus();
        return true;
    }

    close() {
        if (this._closing)
            return;
        this._closing = true;
        this._releaseGrab();
        this._panel.ease({
            opacity: 0,
            scale_x: 0.97,
            scale_y: 0.97,
            duration: 100,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => this.destroy(),
        });
    }

    _isInsidePanel(event) {
        const [x, y] = event.get_coords();
        const [px, py] = this._panel.get_transformed_position();
        const [pw, ph] = this._panel.get_transformed_size();
        return x >= px && x <= px + pw && y >= py && y <= py + ph;
    }

    _releaseGrab() {
        if (this._grab) {
            Main.popModal(this._grab);
            this._grab = null;
        }
    }

    _placeNearPointer() {
        const [px, py] = global.get_pointer();
        const wa = Main.layoutManager.getWorkAreaForMonitor(global.display.get_current_monitor());
        const [, w] = this._panel.get_preferred_width(-1);
        const [, h] = this._panel.get_preferred_height(w);
        const margin = 10;

        let x = px - 40;
        let y = py + 16;
        if (y + h > wa.y + wa.height - margin)   // not enough room below → open above
            y = py - h - 16;

        x = Math.max(wa.x + margin, Math.min(x, wa.x + wa.width - w - margin));
        y = Math.max(wa.y + margin, Math.min(y, wa.y + wa.height - h - margin));
        this._panel.set_position(Math.round(x), Math.round(y));
    }

    // ───────────── list ─────────────

    _rebuild() {
        this._list.destroy_all_children();
        this._rows = [];

        const q = this._search.get_text().toLowerCase();
        const items = this._history.sorted().filter(i =>
            !q || (i.type === 'text' && i.text.toLowerCase().includes(q)));

        if (items.length === 0) {
            const empty = new St.BoxLayout({vertical: true, style_class: 'myclip-empty', x_expand: true});
            empty.add_child(new St.Icon({icon_name: 'edit-paste-symbolic', icon_size: 32, style_class: 'myclip-empty-icon'}));
            empty.add_child(new St.Label({
                text: q ? 'No matches' : 'Nothing here yet.\nCopy something and it will show up.',
                x_align: Clutter.ActorAlign.CENTER,
                style_class: 'myclip-empty-text',
            }));
            this._list.add_child(empty);
            return;
        }

        items.forEach((item, index) => {
            const row = this._makeCard(item, index);
            this._list.add_child(row);
            this._rows.push({row, item});
        });
        this._selected = Math.min(this._selected, this._rows.length - 1);
        this._updateSelection();
    }

    _makeCard(item, index) {
        const card = new St.Button({style_class: 'myclip-card', x_expand: true, can_focus: false});
        const box = new St.BoxLayout({x_expand: true, style_class: 'myclip-card-box'});
        card.set_child(box);

        // left: content + time
        const content = new St.BoxLayout({vertical: true, x_expand: true, style_class: 'myclip-content'});
        if (item.type === 'text') {
            const label = new St.Label({text: preview(item.text), style_class: 'myclip-text', x_expand: true});
            label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            content.add_child(label);
        } else {
            content.add_child(new St.Widget({
                style_class: 'myclip-image',
                style: `background-image: url("file://${item.path}");`,
            }));
        }
        content.add_child(new St.Label({text: timeAgo(item.time), style_class: 'myclip-time'}));
        box.add_child(content);

        // right: delete (top) + pin (bottom), like Windows
        const side = new St.BoxLayout({vertical: true, style_class: 'myclip-side'});
        const delBtn = iconButton('window-close-symbolic');
        delBtn.connect('clicked', () => {
            this._history.remove(item.id);
            this._rebuild();
        });
        side.add_child(delBtn);
        side.add_child(new St.Widget({y_expand: true}));
        const pinBtn = iconButton('view-pin-symbolic', item.pinned ? 'pinned' : '');
        pinBtn.connect('clicked', () => {
            this._history.togglePin(item.id);
            this._rebuild();
        });
        side.add_child(pinBtn);
        box.add_child(side);

        card.connect('clicked', () => this._choose(item));
        card.connect('notify::hover', () => {
            if (card.hover) {
                this._selected = index;
                this._updateSelection();
            }
        });
        return card;
    }

    _updateSelection() {
        this._rows.forEach(({row}, i) => {
            if (i === this._selected)
                row.add_style_pseudo_class('selected');
            else
                row.remove_style_pseudo_class('selected');
        });
    }

    _scrollToSelected() {
        const entry = this._rows[this._selected];
        const adj = this._list.vadjustment;
        if (!entry || !adj)
            return;
        const box = entry.row.get_allocation_box();
        if (box.y1 < adj.value)
            adj.value = box.y1;
        else if (box.y2 > adj.value + adj.page_size)
            adj.value = box.y2 - adj.page_size;
    }

    _move(delta) {
        if (this._rows.length === 0)
            return;
        this._selected = Math.max(0, Math.min(this._rows.length - 1, this._selected + delta));
        this._updateSelection();
        this._scrollToSelected();
    }

    // ───────────── keyboard ─────────────

    _onKey(event) {
        const sym = event.get_key_symbol();
        const state = event.get_state();
        const shift = state & Clutter.ModifierType.SHIFT_MASK;
        const superKey = state & (Clutter.ModifierType.SUPER_MASK | Clutter.ModifierType.MOD4_MASK);

        if (sym === Clutter.KEY_Escape || (superKey && (sym === Clutter.KEY_v || sym === Clutter.KEY_V))) {
            this.close();
            return Clutter.EVENT_STOP;
        }
        if (sym === Clutter.KEY_Down) {
            this._move(1);
            return Clutter.EVENT_STOP;
        }
        if (sym === Clutter.KEY_Up) {
            this._move(-1);
            return Clutter.EVENT_STOP;
        }
        if (sym === Clutter.KEY_Return || sym === Clutter.KEY_KP_Enter) {
            const entry = this._rows[this._selected];
            if (entry)
                this._choose(entry.item);
            return Clutter.EVENT_STOP;
        }
        if (sym === Clutter.KEY_Delete && shift) {
            const entry = this._rows[this._selected];
            if (entry) {
                this._history.remove(entry.item.id);
                this._rebuild();
            }
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _choose(item) {
        this.close();
        this._onActivate(item);
    }
});

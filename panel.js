import Clutter from 'gi://Clutter';
import St from 'gi://St';
import GObject from 'gi://GObject';
import Mtk from 'gi://Mtk';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Params from 'resource:///org/gnome/shell/misc/params.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import {gridColumns, gridViewport} from './candidateGrid.js';

function createLabel(params) {
    let label = new St.Label(params);
    label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    label.clutter_text.line_wrap = false;
    return label;
}

function measureLabel(label) {
    const layout = label.clutter_text.get_layout().copy();
    layout.set_width(-1);
    layout.set_text(label.text, -1);
    const [width] = layout.get_pixel_size();
    return label.get_theme_node().adjust_preferred_width(width, width)[1];
}

export class InputPanel extends GObject.Object {
    static {
        GObject.registerClass(this);
    }

    _init(params) {
        params = Params.parse(params, {kimpanel : null});
        this.kimpanel = params.kimpanel;
        this._arrowSide = St.Side.TOP;
        // create boxpointer as UI
        this.panel = new BoxPointer.BoxPointer(this._arrowSide,
                                               {x_align : Clutter.ActorAlign.START});
        this.panel.style_class = 'popup-menu-boxpointer';
        this.panel.add_style_class_name('popup-menu');
        this.panel.add_style_class_name('minwidth-zero');
        this.panel.add_style_class_name('kimpanel-popup-boxpointer');

        this._cursor = new St.Label({});

        this.layout = new St.BoxLayout({
            style_class : 'popup-menu-content',
            vertical : true,
        });
        this.layout.add_style_class_name('kimpanel-popup-content');
        this.panel.bin.set_child(this.layout);

        this.upperLayout = new St.BoxLayout();
        this.lookupTableLayout = new St.BoxLayout(
            {vertical : this.kimpanel.isLookupTableVertical()});

        this.candidateItems = [];
        this.gridRows = [];
        this.gridColumns = 0;
        this.gridCursor = -1;
        this.layout.add_child(this.upperLayout);

        this.text_style = this.kimpanel.getTextStyle();
        this.auxText = createLabel({
            style_class : 'kimpanel-label',
            style : this.text_style,
            text : ''
        });
        this.preeditText = createLabel({
            style_class : 'kimpanel-label',
            style : this.text_style,
            text : ''
        });

        this.upperLayout.add_child(this.auxText);
        this.upperLayout.add_child(this.preeditText);
        this.hide();
        this.panel.hide();
    }

    destroy() {
        if (!this.kimpanel) {
            return;
        }
        this.kimpanel = null;
        this.layout = null;
        this.upperLayout = null;
        this.lookupTableLayout.destroy();
        this.lookupTableLayout = null;
        this.gridRows = [];
        this.candidateItems = [];
        this.auxText = null;
        this.preeditText = null;
        this.panel.destroy();
        this.panel = null;
        this._cursor.destroy();
        this._cursor = null;
    }

    setAuxText(text) {
        this.auxText.set_text(text);
        if (!this.auxText.visible) {
            this.auxText.show();
        }
    }
    setPreeditText(text, pos) {
        let charArray = [...text ];
        let cat = charArray.slice(0, pos).join('') + "|" +
                  charArray.slice(pos).join('');
        this.preeditText.set_text(cat);
        if (!this.preeditText.visible)
            this.preeditText.show();
    }
    _candidateClicked(widget) {
        if (this.gridColumns) {
            this.kimpanel.selectGridCandidate(this.gridLayout,
                widget.candidate_index - this.gridAuxiliary);
        } else {
            this.kimpanel.selectCandidate(widget.candidate_index);
        }
    }
    _createCandidate(container, index, inGrid) {
        const props = {
            style_class: 'popup-menu-item kimpanel-label kimpanel-candidate-item',
            style: this.text_style,
            reactive: true,
        };
        const item = inGrid ? new St.BoxLayout(props) : createLabel(props);
        if (inGrid) {
            item.add_style_class_name('kimpanel-grid-cell');
            item.numberLabel = createLabel({y_align: Clutter.ActorAlign.CENTER});
            item.wordLabel = createLabel({
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            item.wordLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            item.add_child(item.numberLabel);
            item.add_child(item.wordLabel);
        }
        item.candidate_index = index;
        item.connect('button-release-event', () => {
            if (!item.ignore_focus)
                this._candidateClicked(item);
        });
        item.connect('enter-event', () => {
            if (!item.ignore_focus)
                item.add_style_pseudo_class('hover');
        });
        item.connect('leave-event', () => item.remove_style_pseudo_class('hover'));
        container.add_child(item);
        return item;
    }

    setLookupTable(label, table, visible, layout) {
        this.gridLayout = layout;
        const count = visible ? table.length : 0;
        const columns = count ? gridColumns(layout) : 0;
        // The protocol puts auxiliary text before the candidate slots.
        const auxiliary = columns && label[0] === '' ? 1 : 0;
        if (this.candidateItems.length !== count || this.gridColumns !== columns ||
            this.gridAuxiliary !== auxiliary) {
            this.lookupTableLayout.destroy_all_children();
            this.candidateItems = [];
            this.gridRows = [];
            this.gridColumns = columns;
            this.gridAuxiliary = auxiliary;
            this.setVertical(this.kimpanel.isLookupTableVertical());
            let row = this.lookupTableLayout;
            for (let i = 0; i < count; i++) {
                if (columns && i >= auxiliary && (i - auxiliary) % columns === 0) {
                    row = new St.BoxLayout();
                    this.gridRows.push(row);
                    this.lookupTableLayout.add_child(row);
                }
                this.candidateItems.push(this._createCandidate(row, i, columns && i >= auxiliary));
            }
        }
        if (count && !this.lookupTableLayout.get_parent())
            this.layout.add_child(this.lookupTableLayout);
        else if (!count && this.lookupTableLayout.get_parent())
            this.layout.remove_child(this.lookupTableLayout);

        const gridNumbers = Array(columns).fill('');
        for (let i = auxiliary; columns && i < count; i++) {
            const number = label[i]?.trimEnd();
            if (number)
                gridNumbers[(i - auxiliary) % columns] = number + '\u2009';
        }
        this.candidateItems.forEach((item, i) => {
            item.ignore_focus = !label[i];
            if (item.numberLabel) {
                // The invisible number reserves the same text indent in every row.
                item.numberLabel.text = gridNumbers[(i - auxiliary) % columns];
                item.numberLabel.opacity = label[i]?.trimEnd() ? 255 : 0;
                item.wordLabel.text = table[i];
            } else {
                item.text = (label[i] ?? '') + table[i];
            }
            if (item.ignore_focus)
                item.remove_style_pseudo_class('hover');
        });
    }

    setLookupTableCursor(cursor) {
        this.gridCursor = cursor;
        this.candidateItems.forEach((item, i) => {
            if (i === cursor)
                item.add_style_pseudo_class('active');
            else
                item.remove_style_pseudo_class('active');
        });
    }

    setVertical(vertical) {
        this.lookupTableLayout.set_vertical(this.gridColumns > 0 || vertical);
    }

    _fitGrid(workArea, rect) {
        const maxCellWidth = Math.max(1, Math.min(150,
            Math.floor((workArea.width - 56) / this.gridColumns)));
        const items = this.candidateItems.slice(this.gridAuxiliary);
        const cellWidths = Array(this.gridColumns).fill(0);
        items.forEach((item, i) => {
            const column = i % this.gridColumns;
            // Reused cells already have a fixed width. Measure the current
            // labels directly so the previous allocation cannot cap them.
            const theme = item.get_theme_node();
            const contentWidth = measureLabel(item.numberLabel) +
                measureLabel(item.wordLabel) + theme.get_length('spacing');
            const [, width] = theme.adjust_preferred_width(contentWidth, contentWidth);
            cellWidths[column] = Math.max(cellWidths[column], Math.ceil(width));
        });
        items.forEach((item, i) => {
            item.set_width(Math.min(maxCellWidth, cellWidths[i % this.gridColumns]));
        });
        const heights = this.gridRows.map(row => {
            row.show();
            const height = row.get_preferred_height(row.get_preferred_width(-1)[1])[1];
            row.hide();
            return height;
        });
        const chrome = this.panel.get_preferred_height(-1)[1];
        const viewport = gridViewport(heights,
            Math.floor((this.gridCursor - this.gridAuxiliary) / this.gridColumns),
            Math.max(0, rect.y - workArea.y),
            Math.max(0, workArea.y + workArea.height - rect.y - rect.height),
            chrome);
        this.gridRows.forEach((row, i) =>
            (row.visible = i >= viewport.first && i < viewport.end));
        this._arrowSide = viewport.above ? St.Side.BOTTOM : St.Side.TOP;
    }

    updateFont(textStyle) {
        this.text_style = textStyle;
        this.auxText.set_style(this.text_style);
        this.preeditText.set_style(this.text_style);
        let lookupTable = this.candidateItems;
        for (let i = 0; i < lookupTable.length; i++)
            lookupTable[i].set_style(this.text_style);
    }
    hideAux() {
        if (this.auxText.visible)
            this.auxText.hide();
    }
    hidePreedit() {
        if (this.preeditText.visible)
            this.preeditText.hide();
    }

    updatePosition() {
        let kimpanel = this.kimpanel;
        let x = kimpanel.x;
        let y = kimpanel.y;
        let w = kimpanel.w;
        let h = kimpanel.h;
        let rect;
        const focusWindow = global.display.focus_window;
        if (kimpanel.relative && focusWindow) {
            let shellScale =
                St.ThemeContext.get_for_stage(global.stage).scale_factor;
            rect = new Mtk.Rectangle({
                x : x * (shellScale / kimpanel.scale),
                y : y * (shellScale / kimpanel.scale),
                width : w * (shellScale / kimpanel.scale),
                height : h * (shellScale / kimpanel.scale)}
            );
            rect = focusWindow.protocol_to_stage_rect(rect);
            let window =
                global.display.focus_window.get_compositor_private();
            if (window) {
                rect.x += window.x;
                rect.y += window.y;
            }
        } else {
            rect = new Mtk.Rectangle({x : x, y : y, width : w, height : h});
            if (focusWindow) {
                rect = focusWindow.protocol_to_stage_rect(rect);
            }
        }
        // Based on the implementation, it should always return an index
        // Unless there is no monitor at all.
        let monitorIndex = global.display.get_monitor_index_for_rect(rect);
        let monitor = null;
        if (monitorIndex >= 0 && monitorIndex < Main.layoutManager.monitors.length) {
            monitor = Main.layoutManager.monitors[monitorIndex];
        }

        x = rect.x;
        y = rect.y;
        w = rect.width ?? rect.w;
        h = rect.height ?? rect.h;

        const panelHeight = this.panel.get_preferred_height(-1)[1];

        if (h == 0) {
            h = 20;
            y = y - 20;
        }

        // Cap the position within monitor.
        if (monitor) {
            if (this.gridColumns) {
                const workArea = Main.layoutManager.getWorkAreaForMonitor(monitorIndex);
                this._fitGrid(workArea, {y, height: h});
            } else if (y + panelHeight + h >= monitor.y + monitor.height) {
                this._arrowSide = St.Side.BOTTOM;

                if (y + h >= monitor.y + monitor.height) {
                    y = monitor.y + monitor.height - 1;
                    h = 1;
                }
            } else {
                this._arrowSide = St.Side.TOP;
            }

            if (x < monitor.x) {
                x = monitor.x;
            }
            if (x >= monitor.x + monitor.width) {
                x = monitor.x + monitor.width - 1;
            }
        }

        this._cursor.set_position(x, y);
        this._cursor.set_size((w == 0 ? 1 : w), (h == 0 ? 1 : h));

        this.panel._arrowSide = this._arrowSide;
        this.panel.queue_relayout();

        this.visible = kimpanel.showAux || kimpanel.showPreedit ||
                       kimpanel.showLookupTable;
        if (this.visible) {
            this.show();
        } else {
            this.hide();
        }
    }

    show() {
        this.panel.setPosition(this._cursor, 0.0);
        this.panel.open(BoxPointer.PopupAnimation.NONE);
        this.panel.get_parent().set_child_above_sibling(this.panel, null);
    }
    hide() { this.panel.close(BoxPointer.PopupAnimation.NONE); }
}

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import GObject from 'gi://GObject';
import Mtk from 'gi://Mtk';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Params from 'resource:///org/gnome/shell/misc/params.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import {gridColumns, gridViewport} from './candidateGrid.js';

const toolIconDirectory = Gio.File.new_for_uri(import.meta.url).get_parent().get_child('icons');
const TOOL_ICONS = new Map(['calculator', 'clipboard', 'hotwords', 'symbols'].map(id =>
    [id, Gio.FileIcon.new(toolIconDirectory.get_child(`${id}-symbolic.svg`))]));

function createLabel(params) {
    let label = new St.Label(params);
    label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    label.clutter_text.line_wrap = false;
    return label;
}

function naturalWidth(actor) {
    return Math.ceil(actor.get_preferred_width(-1)[1]);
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
        this.gridScroll = new St.ScrollView({overlay_scrollbars: true, x_expand: true});
        this.gridScroll.set_policy(St.PolicyType.AUTOMATIC, St.PolicyType.AUTOMATIC);

        this.candidateItems = [];
        this.gridRows = [];
        this.gridColumns = 0;
        this.gridCursor = -1;
        this.gridFocusIdle = 0;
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
        if (this.gridFocusIdle)
            GLib.Source.remove(this.gridFocusIdle);
        this.kimpanel = null;
        this.layout = null;
        this.upperLayout = null;
        this.lookupTableLayout.destroy();
        this.lookupTableLayout = null;
        this.gridScroll.destroy();
        this.gridScroll = null;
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
        const item = new St.BoxLayout(props);
        item.numberLabel = createLabel({y_align: Clutter.ActorAlign.CENTER});
        item.wordLabel = createLabel({x_expand: inGrid, y_align: Clutter.ActorAlign.CENTER});
        if (inGrid) {
            item.add_style_class_name('kimpanel-grid-cell');
        }
        item.add_child(item.numberLabel);
        item.add_child(item.wordLabel);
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

    setLookupTable(label, table, visible, layout, actions, allowsUnnumberedCandidates) {
        this.gridLayout = layout;
        const count = visible ? table.length : 0;
        const reportedColumns = count ? gridColumns(layout) : 0;
        // The auxiliary row can change while Fcitx keeps the same candidates.
        // Action IDs address the actual candidates, excluding that row.
        const actionOffset = table.length - actions.length;
        const hasActions = actions.length > 0 &&
            (actionOffset === 0 || (actionOffset === 1 && label[0] === ''));
        const auxiliary = hasActions ? actionOffset :
            Number(label[0] === '' && Boolean(reportedColumns || label[1]));
        const columns = count > auxiliary ? reportedColumns : 0;
        const gridAuxiliary = columns ? auxiliary : 0;
        if (!columns && this.gridColumns) {
            this.panel.set_width(-1);
            this.lookupTableLayout.set_width(-1);
        }
        if (this.candidateItems.length !== count || this.gridColumns !== columns ||
            this.gridAuxiliary !== gridAuxiliary) {
            this.lookupTableLayout.destroy_all_children();
            this.candidateItems = [];
            this.gridRows = [];
            this.gridColumns = columns;
            this.gridAuxiliary = gridAuxiliary;
            this.setVertical(this.kimpanel.isLookupTableVertical());
            let row = this.lookupTableLayout;
            for (let i = 0; i < count; i++) {
                if (columns && i >= auxiliary && (i - auxiliary) % columns === 0) {
                    row = new St.BoxLayout({style_class: 'kimpanel-grid-row'});
                    this.gridRows.push(row);
                    this.lookupTableLayout.add_child(row);
                }
                this.candidateItems.push(this._createCandidate(row, i, columns && i >= auxiliary));
            }
        }
        this._attachLookupTable(count, columns);

        const gridNumbers = Array(columns).fill('');
        for (let i = auxiliary; columns && i < count; i++) {
            if (label[i]?.trim())
                gridNumbers[(i - auxiliary) % columns] = label[i];
        }
        // A short last page does not have labels for its unused columns.
        // Keep their number space for the complete rows above it.
        const numberTemplate = gridNumbers.find(number => /^[1-9]/u.test(number)) ?? '1';
        for (let column = 0; column < columns; column++)
            gridNumbers[column] ||= numberTemplate.replace(/^[1-9]/u, String(column + 1));
        this.candidateItems.forEach((item, i) => {
            // Fcitx accepts valid candidate positions even with empty labels
            // and discards clicks on an auxiliary row without a label.
            item.ignore_focus = i < auxiliary || (!allowsUnnumberedCandidates && !label[i]);
            const icon = hasActions ? TOOL_ICONS.get(actions[i - auxiliary]) : undefined;
            if (icon) {
                if (!item.toolIcon) {
                    item.toolIcon = new St.Icon({
                        style_class: 'kimpanel-tool-icon',
                        y_align: Clutter.ActorAlign.CENTER,
                    });
                    item.insert_child_above(item.toolIcon, item.numberLabel);
                }
                item.toolIcon.gicon = icon;
            } else if (item.toolIcon) {
                item.toolIcon.destroy();
                item.toolIcon = null;
            }
            item.accessible_name = (label[i] ?? '') + table[i];
            if (columns && i >= auxiliary) {
                // The invisible number reserves the same text indent in every row.
                item.numberLabel.text = gridNumbers[(i - auxiliary) % columns];
                item.numberLabel.opacity = label[i]?.trimEnd() ? 255 : 0;
                item.wordLabel.text = table[i];
            } else if (icon) {
                // WeTypeX can provide the number as part of the text instead
                // of using Fcitx's separate candidate label.
                const number = label[i]?.trim() ? '' : table[i].match(/^[1-9]/u)?.[0] ?? '';
                item.numberLabel.text = (label[i] ?? '') + number;
                item.numberLabel.visible = Boolean(item.numberLabel.text.trim());
                item.wordLabel.text = table[i].slice(number.length);
            } else {
                item.numberLabel.hide();
                item.wordLabel.text = item.accessible_name;
            }
            if (item.ignore_focus)
                item.remove_style_pseudo_class('hover');
        });
    }

    _attachLookupTable(count, columns) {
        const lookup = this.lookupTableLayout;
        const target = count ? (columns ? this.gridScroll : this.layout) : null;
        const parent = lookup.get_parent();
        if (parent === target)
            return;
        if (parent === this.gridScroll) {
            this.gridScroll.set_child(null);
            this.layout.remove_child(this.gridScroll);
        } else if (parent) {
            parent.remove_child(lookup);
        }
        if (target === this.gridScroll) {
            this.gridScroll.set_child(lookup);
            this.layout.add_child(this.gridScroll);
        } else if (target) {
            target.add_child(lookup);
        }
    }

    setLookupTableCursor(cursor) {
        if (cursor !== this.gridCursor && this.gridColumns && !this.gridFocusIdle) {
            this.gridFocusIdle = GLib.idle_add(GLib.PRIORITY_LOW, () => {
                this.gridFocusIdle = 0;
                this._showGridSelection();
                return GLib.SOURCE_REMOVE;
            });
        }
        this.gridCursor = cursor;
        this.candidateItems.forEach((item, i) => {
            if (i === cursor)
                item.add_style_pseudo_class('active');
            else
                item.remove_style_pseudo_class('active');
        });
    }

    _showGridSelection() {
        if (!this.gridColumns)
            return;
        const item = this.candidateItems[this.gridCursor];
        const row = item?.get_parent();
        if (!row?.visible || !this.gridRows.includes(row))
            return;
        const {hadjustment, vadjustment} = this.gridScroll;
        const x = row.x + item.x;
        const y = row.y + item.y;
        if (hadjustment.upper > hadjustment.page_size)
            hadjustment.clamp_page(x, x + Math.min(item.width, hadjustment.page_size));
        if (vadjustment.upper > vadjustment.page_size)
            vadjustment.clamp_page(y, y + Math.min(item.height, vadjustment.page_size));
    }

    setVertical(vertical) {
        this.lookupTableLayout.set_vertical(this.gridColumns > 0 || vertical);
    }

    _fitGrid(workArea, rect) {
        // Candidates are single-line, so row heights can be measured before
        // choosing the columns for the visible rows.
        const heights = this.gridRows.map(row => {
            row.show();
            return row.get_preferred_height(-1)[1];
        });
        const auxiliary = this.gridAuxiliary ? this.candidateItems[0].get_preferred_height(-1)[1] : 0;
        this.gridScroll.hide();
        const chrome = this.panel.get_preferred_height(-1)[1] + auxiliary;
        const viewport = gridViewport(heights,
            Math.floor((this.gridCursor - this.gridAuxiliary) / this.gridColumns),
            Math.max(0, rect.y - workArea.y),
            Math.max(0, workArea.y + workArea.height - rect.y - rect.height),
            chrome);
        this.gridRows.forEach((row, i) =>
            (row.visible = i >= viewport.first && i < viewport.end));

        const visibleRows = this.gridRows.slice(viewport.first, viewport.end);
        const widths = Array(this.gridColumns).fill(0);
        for (const row of visibleRows) {
            row.get_children().forEach((item, column) => {
                // Measure the children instead of the cell, whose width can
                // still be fixed to the previous page's column width.
                const width = item.get_children().reduce((total, child) => total + naturalWidth(child), 0);
                const natural = item.get_theme_node().adjust_preferred_width(width, width)[1];
                widths[column] = Math.max(widths[column], Math.ceil(natural));
            });
        }
        for (const row of visibleRows)
            row.get_children().forEach((item, column) => item.set_width(widths[column]));

        const gap = visibleRows[0].get_theme_node().get_length('spacing');
        const columnCount = Math.max(...visibleRows.map(row => row.get_n_children()));
        const rowWidth = widths.reduce((sum, width) => sum + width, gap * (columnCount - 1));
        const contentWidth = this.gridAuxiliary ? Math.max(rowWidth, naturalWidth(this.candidateItems[0])) : rowWidth;
        const chromeWidth = [this.panel, this.panel.bin, this.layout].reduce((width, actor) =>
            width + actor.get_theme_node().adjust_preferred_width(0, 0)[1],
            2 * this.panel.get_theme_node().get_length('-arrow-border-width'));
        this.panel.set_width(Math.min(contentWidth + chromeWidth, Math.max(1, workArea.width - 16)));
        this.lookupTableLayout.set_width(contentWidth);
        const rowsHeight = heights.slice(viewport.first, viewport.end).reduce((sum, height) => sum + height, 0);
        this.gridScroll.set_height(Math.min(rowsHeight, viewport.capacity) + auxiliary);
        this.gridScroll.show();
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

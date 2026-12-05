import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import GObject from 'gi://GObject';
import Mtk from 'gi://Mtk';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Params from 'resource:///org/gnome/shell/misc/params.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import {fitGridWidths, gridColumns, gridViewport} from './candidateGrid.js';

const toolIconDirectory = Gio.File.new_for_uri(import.meta.url).get_parent().get_child('icons');
const TOOL_ICONS = new Map(['calculator', 'clipboard', 'hotwords', 'symbols'].map(id =>
    [id, Gio.FileIcon.new(toolIconDirectory.get_child(`${id}-symbolic.svg`))]));

function createLabel(params) {
    let label = new St.Label(params);
    label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    label.clutter_text.line_wrap = false;
    return label;
}

function measureLabel(label, text = label.text) {
    const layout = label.clutter_text.get_layout().copy();
    layout.set_width(-1);
    layout.set_text(text, -1);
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
        this.flatPanelWidth = 0;
        this.flatTableWidth = 0;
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
        const item = new St.BoxLayout(props);
        item.numberLabel = createLabel({y_align: Clutter.ActorAlign.CENTER});
        item.wordLabel = createLabel({x_expand: inGrid, y_align: Clutter.ActorAlign.CENTER});
        if (inGrid) {
            item.add_style_class_name('kimpanel-grid-cell');
            item.wordLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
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
        const columns = count ? gridColumns(layout) : 0;
        // The auxiliary row can change while Fcitx keeps the same candidates.
        // Action IDs address the actual candidates, excluding that row.
        const actionOffset = table.length - actions.length;
        const hasActions = actions.length > 0 &&
            (actionOffset === 0 || (actionOffset === 1 && label[0] === ''));
        const auxiliary = hasActions ? actionOffset :
            Number(label[0] === '' && Boolean(columns || label[1]));
        const gridAuxiliary = columns ? auxiliary : 0;
        if (!this.gridColumns && this.panel.visible && this.candidateItems.length) {
            const [panelWidth] = this.panel.get_allocation_box().get_size();
            const [tableWidth] = this.lookupTableLayout.get_allocation_box().get_size();
            if (panelWidth > 0 && tableWidth > 0) {
                this.flatPanelWidth = panelWidth;
                this.flatTableWidth = tableWidth;
            }
        }
        if (!columns && this.gridColumns) {
            this.panel.set_width(-1);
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
            if (label[i]?.trim())
                gridNumbers[(i - auxiliary) % columns] = label[i];
        }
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
                item.wordText = table[i];
                item.wordLabel.text = item.wordText;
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
        const firstRowWidths = Array(this.gridColumns).fill(0);
        const toolWidths = Array(this.gridColumns).fill(0);
        const minimums = Array(this.gridColumns).fill(0);
        const firstGlyphWidths = Array(this.gridColumns).fill(0);
        let rowMargins = 0;
        const metrics = [];
        items.forEach((item, i) => {
            const column = i % this.gridColumns;
            // Reused cells already have a fixed width. Measure the current
            // labels directly so the previous allocation cannot cap them.
            const theme = item.get_theme_node();
            const iconWidth = item.toolIcon?.get_preferred_width(-1)[1] ?? 0;
            const labelWidth = measureLabel(item.numberLabel) + iconWidth;
            const wordWidth = measureLabel(item.wordLabel, item.wordText);
            const contentWidth = labelWidth + wordWidth;
            const [, width] = theme.adjust_preferred_width(contentWidth, contentWidth);
            const cellWidth = item.toolIcon ? Math.ceil(width) :
                Math.min(maxCellWidth, Math.ceil(width));
            cellWidths[column] = Math.max(cellWidths[column], cellWidth);
            if (i < this.gridColumns) {
                firstRowWidths[column] = cellWidth;
                rowMargins += item.get_margin_left() + item.get_margin_right();
            }
            if (item.toolIcon)
                toolWidths[column] = Math.max(toolWidths[column], cellWidth);
            const letters = Array.from(item.wordText);
            const wordMinimum = letters.length > 2
                ? measureLabel(item.wordLabel, letters[0] + '…') : wordWidth;
            const paddedMinimum = theme.adjust_preferred_width(0,
                labelWidth + wordMinimum)[1];
            minimums[column] = Math.max(minimums[column],
                Math.min(cellWidth, Math.ceil(paddedMinimum)));
            const firstGlyph = letters.length > 1
                ? measureLabel(item.wordLabel, letters[0]) : wordWidth;
            const paddedFirstGlyph = theme.adjust_preferred_width(0, labelWidth + firstGlyph)[1];
            firstGlyphWidths[column] = Math.max(firstGlyphWidths[column],
                Math.min(minimums[column], Math.ceil(paddedFirstGlyph)));
            metrics.push({first: letters[0] ?? '', width, paddedMinimum});
        });
        // Lock the outer actor to the actual preceding single-row allocation.
        // Later rows share that budget even when their widest cells differ.
        const available = Math.max(0, workArea.width - 56 - rowMargins);
        const baseline = this.flatTableWidth ? this.flatTableWidth - rowMargins :
            firstRowWidths.reduce((sum, width) => sum + width, 0);
        const budget = Math.max(0, Math.floor(Math.min(baseline, available)));
        const widths = [toolWidths, firstRowWidths, minimums, cellWidths].reduce((reserved, preferred) => {
            const targets = preferred.map((width, column) => Math.max(width, reserved[column]));
            return fitGridWidths(targets, reserved, budget);
        }, firstGlyphWidths);
        if (this.flatPanelWidth)
            this.panel.set_width(Math.min(this.flatPanelWidth, workArea.width - 16));
        items.forEach((item, i) => {
            const width = widths[i % this.gridColumns];
            const measure = metrics[i];
            // If the budget fits one Han character but no ellipsis, keep the
            // character visible instead of turning the whole word into dots.
            item.wordLabel.text = width < measure.width && width < measure.paddedMinimum &&
                /^\p{Unified_Ideograph}$/u.test(measure.first) ? measure.first : item.wordText;
            item.set_width(width);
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

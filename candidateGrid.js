// This private range matches WeTypeX's CandidateLayoutHint extension.
const GRID_LAYOUT = 0x40000000;
const ACTIONS_LAYOUT = 0x20000000;

export function hasCandidateActions(layout) {
    return (layout & ACTIONS_LAYOUT) !== 0;
}

export function flatLayout(layout) {
    return hasCandidateActions(layout) ? layout & 0xf : layout;
}

export function gridColumns(layout) {
    if (!Number.isInteger(layout) || (layout & 0xC0000000) !== GRID_LAYOUT)
        return 0;
    const columns = layout & 0xf;
    return columns >= 3 && columns <= 9 ? columns : 0;
}

export function fitGridWidths(widths, minimums, budget) {
    const total = widths.reduce((sum, width) => sum + width, 0);
    if (total <= budget)
        return widths;
    const minimum = minimums.reduce((sum, width) => sum + width, 0);
    const reserve = minimum <= budget ? minimums : widths.map(() => 0);
    const spare = budget - reserve.reduce((sum, width) => sum + width, 0);
    const weights = minimum <= budget
        ? widths.map((width, column) => width - reserve[column]) : minimums;
    const remaining = weights.reduce((sum, width) => sum + width, 0);
    let used = 0;
    let weight = 0;
    return weights.map((width, column) => {
        weight += width;
        const next = Math.floor(weight * spare / remaining);
        const allocation = reserve[column] + next - used;
        used = next;
        return allocation;
    });
}

export function gridViewport(rowHeights, active, spaceAbove, spaceBelow, chrome) {
    const height = chrome + rowHeights.reduce((sum, row) => sum + row, 0);
    const above = height > spaceBelow && spaceAbove > spaceBelow;
    const capacity = Math.max(0, (above ? spaceAbove : spaceBelow) - chrome);
    const row = Math.max(0, Math.min(active, rowHeights.length - 1));
    let first = row;
    let end = row + 1;
    let used = rowHeights[row] ?? 0;
    // Keep the active row visible even when space only permits one row.
    while (first > 0 && used + rowHeights[first - 1] <= capacity)
        used += rowHeights[--first];
    while (end < rowHeights.length && used + rowHeights[end] <= capacity)
        used += rowHeights[end++];
    return {above, first, end};
}

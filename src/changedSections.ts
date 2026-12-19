import { patchCoordinates } from '@mattbusel/throng-review/coordinates';

export function changedSections(patch: string, headings: readonly { lineIndex: number; rawContent: string }[]) {
    const items: { label: string; description: string; line: number }[] = [];
    let index = -1;
    let previous: number | undefined;
    for (const row of patchCoordinates(patch)) {
        if (row.type !== 'added') continue;
        const line = row.newLine - 1;
        while (index + 1 < headings.length && headings[index + 1].lineIndex <= line) index++;
        if (index === previous) continue;
        const label = index < 0 ? 'Document start' : headings[index].rawContent.replace(/\\s+/g, ' ').trim() || 'Untitled heading';
        items.push({ label, description: 'Line ' + row.newLine, line });
        previous = index;
    }
    return items;
}

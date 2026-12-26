import { directionOf } from './layout.js';

/**
 * Draws a table through a small backend, so both libraries share the same logic.
 * backend: { lines(text, width, header), drawLines(lines, x, y, width, align, header), lineHeight, rect(x, y, w, h, fill), bottom, top, newPage() }
 */
export function table(backend, { head, rows, x, y, width, columns, align = [], direction, padding }) {
  const body = rows.map(r => r.map(c => String(c ?? '')));
  const header = head?.map(c => String(c ?? ''));
  const count = Math.max(header?.length || 0, ...body.map(r => r.length));
  if (!count) return y;
  const dir = direction || directionOf([...(header || []), ...body.flat()].join(' '));
  const weights = Array.from({ length: count }, (_, i) => columns?.[i] ?? 1);
  const total = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map(w => w / total * width);
  // the first column sits on the right in a right-to-left table
  const lefts = [];
  let used = 0;
  for (const w of widths) { lefts.push(dir === 'rtl' ? x + width - used - w : x + used); used += w; }

  const measure = (cells, isHead) => {
    const lines = widths.map((w, i) => backend.lines(cells[i] ?? '', w - padding * 2, isHead, dir));
    return { lines, isHead, height: Math.max(...lines.map(l => l.length)) * backend.lineHeight + padding * 2 };
  };
  const draw = row => {
    row.lines.forEach((lines, i) => {
      backend.rect(lefts[i], y, widths[i], row.height, row.isHead);
      backend.drawLines(lines, lefts[i] + padding, y + padding, widths[i] - padding * 2, align[i] ?? (dir === 'rtl' ? 'right' : 'left'), row.isHead);
    });
    y += row.height;
  };
  const top = header && measure(header, true);
  if (top) {
    if (y + top.height > backend.bottom) { backend.newPage(); y = backend.top; }
    draw(top);
  }
  for (const cells of body) {
    const row = measure(cells, false);
    if (y + row.height > backend.bottom && y > backend.top + (top?.height || 0)) {
      backend.newPage();
      y = backend.top;
      if (top) draw(top);
    }
    draw(row);
  }
  return y;
}

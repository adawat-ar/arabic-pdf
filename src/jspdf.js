import { shift, sideOf } from './layout.js';
import { table } from './table.js';
import { lay, drawLine } from './jspdf-core.js';

const stepOf = (doc, factor) => doc.getFontSize() * factor / doc.internal.scaleFactor;

/** Size of the text without drawing it, in the document's unit. */
export function measureText(doc, text, { maxWidth, lineHeightFactor = 1.6, direction, fallbackFont } = {}) {
  const lines = lay(doc, text, { maxWidth, direction, fallbackFont });
  return { width: Math.max(0, ...lines.map(l => l.width)), height: lines.length * stepOf(doc, lineHeightFactor), lines: lines.map(l => l.text) };
}

/** Like doc.text(text, x, y, { align, maxWidth }): x is the edge that `align` names and y the baseline of the first line. */
export function drawText(doc, text, x, y, { align, maxWidth, lineHeightFactor = 1.6, direction, fallbackFont } = {}) {
  const step = stepOf(doc, lineHeightFactor);
  for (const line of lay(doc, text, { maxWidth, direction, fallbackFont })) {
    drawLine(doc, line, x + shift(sideOf(align, line.direction), line.width, 0), y);
    y += step;
  }
  return doc;
}

/** Draws a table. In a right-to-left table the first column is on the right. Returns the y under it. */
export function drawTable(doc, { head, rows, x, y, width, margin, columns, align, direction, padding, headFill = '#eef1f4', border = '#c5ccd3', lineHeightFactor = 1.6, fallbackFont, headFont }) {
  const unit = 1 / doc.internal.scaleFactor, page = () => doc.internal.pageSize;
  margin ??= 40 * unit; padding ??= 6 * unit; x ??= margin; y ??= margin; width ??= page().getWidth() - margin - x;
  const step = stepOf(doc, lineHeightFactor), main = doc.getFont();
  const use = isHead => isHead && headFont ? doc.setFont(headFont) : doc.setFont(main.fontName, main.fontStyle);
  const before = { draw: doc.getDrawColor(), fill: doc.getFillColor(), line: doc.getLineWidth() };
  const end = table({
    lineHeight: step,
    get bottom() { return page().getHeight() - margin; },
    top: margin,
    newPage: () => doc.addPage(),
    lines(text, w, isHead, base) { use(isHead); return lay(doc, text, { maxWidth: w, direction: direction && base, fallbackFont }); },
    drawLines(lines, left, top, w, side, isHead) {
      use(isHead);
      lines.forEach((l, i) => drawLine(doc, l, left + shift(sideOf(side, l.direction), l.width, w), top + step * (i + 0.7)));
    },
    rect(left, top, w, h, isHead) {
      doc.setLineWidth(0.7 * unit).setDrawColor(border);
      if (isHead && headFill) doc.setFillColor(headFill).rect(left, top, w, h, 'FD'); else doc.rect(left, top, w, h, 'S');
    },
  }, { head, rows, x, y, width, columns, align, direction, padding });
  use(false);
  doc.setDrawColor(before.draw).setFillColor(before.fill).setLineWidth(before.line);
  return end;
}

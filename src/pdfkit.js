import { layout, shape, shift, sideOf } from './layout.js';
import { table } from './table.js';

const PLAIN = { lineBreak: false, features: [] };

function current(doc) {
  if (!doc._font?.font?.layout) throw new Error('arabic-pdf: choose a font file with Arabic letters first, for example doc.font("Cairo-Regular.ttf")');
  return { kit: doc._font.font, pdf: doc._font };
}
function fontsOf(doc, fallback) {
  const main = current(doc);
  if (!fallback) return [main];
  const size = doc._fontSize;
  doc.font(fallback);
  const other = current(doc);
  doc._font = main.pdf; doc._fontSize = size;
  return [main, other];
}

/** PDFKit lets fontkit guess the direction from the letters. Give it the one the bidi algorithm found. */
function withDirection(kit, rtl, draw) {
  const own = Object.hasOwn(kit, 'layout'), before = kit.layout, proto = { layout: before.bind(kit), hasGlyphForCodePoint: c => kit.hasGlyphForCodePoint(c) };
  kit.layout = text => shape(proto, text, rtl);
  try { return draw(); } finally { if (own) kit.layout = before; else delete kit.layout; }
}

function drawLine(doc, line, x, y, options) {
  const main = doc._font;
  for (const run of line.runs) {
    doc._font = run.font.pdf;
    // same baseline when the fallback font is taller or shorter
    const dy = (main.ascender - run.font.pdf.ascender) / 1000 * doc._fontSize;
    withDirection(run.font.kit, run.rtl, () => doc.text(run.text, x, y + dy, { ...options, ...PLAIN }));
    if (run.rtl) readable(run);
    x += run.width;
  }
  doc._font = main;
}

/** PDF readers flip right-to-left text letter by letter, so a glyph that stands for two letters must hold them flipped. */
function readable({ font, glyphs }) {
  for (const g of glyphs) {
    if (g.codePoints.length < 2) continue;
    const id = font.pdf.subset.includeGlyph(g.id);
    if (font.pdf.unicode?.[id]) font.pdf.unicode[id] = [...g.codePoints].reverse();
  }
}

/** Size of the text without drawing it. */
export function measureText(doc, text, { width, lineGap = 0, direction, fallbackFont } = {}) {
  const lines = layout(text, { fonts: fontsOf(doc, fallbackFont), size: doc._fontSize, maxWidth: width, direction });
  return { width: Math.max(0, ...lines.map(l => l.width)), height: lines.length * (doc.currentLineHeight(true) + lineGap), lines: lines.map(l => l.text) };
}

/** Like doc.text(text, x, y, { width, align }): x is the left edge of the box and y the top of the first line. */
export function drawText(doc, text, x = doc.x, y = doc.y, options = {}) {
  if (x && typeof x === 'object') { options = x; x = doc.x; y = doc.y; }
  const { width = doc.page.width - doc.page.margins.right - x, align, lineGap = 0, direction, fallbackFont, ...rest } = options;
  const lines = layout(text, { fonts: fontsOf(doc, fallbackFont), size: doc._fontSize, maxWidth: width, direction });
  const step = doc.currentLineHeight(true) + lineGap;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  for (const line of lines) {
    if (y + step > bottom() + 1e-6 && y > doc.page.margins.top) { doc.addPage(); y = doc.page.margins.top; }
    drawLine(doc, line, x + shift(sideOf(align, line.direction), line.width, width), y, rest);
    y += step;
  }
  doc.x = x; doc.y = y;
  return doc;
}

/** Draws a table. In a right-to-left table the first column is on the right. Returns the y under it. */
export function drawTable(doc, { head, rows, x = doc.page.margins.left, y = doc.y, width = doc.page.width - doc.page.margins.right - x, columns, align, direction, padding = 6, headFill = '#eef1f4', border = '#c5ccd3', fallbackFont, headFont }) {
  const main = doc._font, size = doc._fontSize;
  const use = isHead => { if (isHead && headFont) doc.font(headFont); else doc._font = main; };
  const color = doc._fillColor;
  const end = table({
    lineHeight: doc.currentLineHeight(true),
    get bottom() { return doc.page.height - doc.page.margins.bottom; },
    get top() { return doc.page.margins.top; },
    newPage: () => doc.addPage(),
    lines(text, w, isHead, base) { use(isHead); return layout(text, { fonts: fontsOf(doc, fallbackFont), size, maxWidth: w, direction: direction && base }); },
    drawLines(lines, left, top, w, side, isHead) {
      use(isHead);
      const step = doc.currentLineHeight(true);
      lines.forEach((l, i) => drawLine(doc, l, left + shift(sideOf(side, l.direction), l.width, w), top + i * step, {}));
    },
    rect(left, top, w, h, isHead) {
      doc.save().lineWidth(0.7).rect(left, top, w, h);
      if (isHead && headFill) doc.fillAndStroke(headFill, border); else doc.stroke(border);
      doc.restore();
      if (color) doc.fillColor(...color); else doc.fillColor('black');
    },
  }, { head, rows, x, y, width, columns, align, direction, padding });
  doc._font = main;
  doc.x = x; doc.y = end;
  return end;
}

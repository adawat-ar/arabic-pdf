import { create } from 'fontkit';
import { layout, shift, sideOf } from './layout.js';
import { table } from './table.js';

const states = new WeakMap();

function bytesOf(raw) {
  if (typeof raw !== 'string') return new Uint8Array(raw);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
function open(font) {
  const metadata = font.metadata;
  if (!metadata?.rawData || font.encoding !== 'Identity-H') throw new Error('arabic-pdf: choose an Arabic .ttf font first with doc.addFileToVFS, doc.addFont and doc.setFont');
  if (!states.has(metadata)) states.set(metadata, { metadata, kit: create(bytesOf(metadata.rawData)), codes: new Map(), pairs: new Map(), next: 0xE000 });
  return states.get(metadata);
}
function fontsOf(doc, fallback) {
  const font = doc.getFont(), main = { ...open(font), font };
  if (!fallback) return [main];
  doc.setFont(fallback);
  const other = doc.getFont();
  doc.setFont(font.fontName, font.fontStyle);
  if (other === font) return [main];
  return [main, { ...open(other), font: other }];
}

/** jsPDF writes characters, not glyphs, so each glyph gets a private character that leads to it. */
function character(state, id) {
  const { codes, metadata } = state, map = metadata.cmap.unicode.codeMap, shared = states.get(metadata);
  if (!codes.has(id)) {
    while (map[shared.next] !== undefined) shared.next++;
    if (shared.next > 0xFAFF) throw new Error('arabic-pdf: too many different glyphs in one font');
    map[shared.next] = id;
    codes.set(id, String.fromCharCode(shared.next++));
  }
  return codes.get(id);
}

/**
 * jsPDF records one letter per glyph, so searching for a word with a joined pair such as لا would fail.
 * On save, give those glyphs all their letters. PDF readers flip right-to-left text glyph by glyph, so the letters go in flipped.
 */
const hooked = new WeakSet();
const hex = code => code > 0xFFFF
  ? hex(0xD800 + ((code - 0x10000) >> 10)) + hex(0xDC00 + ((code - 0x10000) & 0x3FF))
  : code.toString(16).padStart(4, '0');
function recordPairs(doc) {
  if (hooked.has(doc)) return;
  hooked.add(doc);
  for (const entry of Object.values(doc.internal.events.getTopics?.().putFont || {})) {
    const write = entry[0];
    entry[0] = function (args) {
      const pairs = states.get(args.font?.metadata)?.pairs;
      if (!pairs?.size) return write.call(this, args);
      return write.call(this, { ...args, putStream(stream) {
        if (typeof stream.data === 'string' && stream.data.startsWith('/CIDInit')) {
          const data = stream.data.replace(/^<([0-9a-f]{4})><[0-9a-f]{4}>$/gm, (all, id) => pairs.has(parseInt(id, 16)) ? `<${id}><${pairs.get(parseInt(id, 16))}>` : all);
          stream = { ...stream, data };
        }
        return args.putStream(stream);
      } });
    };
  }
}
const lay = (doc, text, options) => layout(text, { ...options, fonts: fontsOf(doc, options.fallbackFont), size: doc.getFontSize() / doc.internal.scaleFactor });

function drawLine(doc, line, x, y) {
  recordPairs(doc);
  const main = doc.getFont(), options = { align: 'left', baseline: 'alphabetic', R2L: false, charSpace: 0 };
  for (const { font, glyphs, positions, k, rtl } of line.runs) {
    if (font.font !== doc.getFont()) doc.setFont(font.font.fontName, font.font.fontStyle);
    let text = '', left = x;
    const flush = () => { if (text) doc.text(text, left, y, options); text = ''; };
    glyphs.forEach((g, i) => {
      const p = positions[i], natural = !p.xOffset && !p.yOffset;
      if (!natural) flush();
      if (!text) left = x + p.xOffset * k;
      text += character(font, g.id);
      x += p.xAdvance * k;
      if (!natural) { doc.text(text, left, y - p.yOffset * k, options); text = ''; }
      else if (Math.abs(p.xAdvance - g.advanceWidth) > 0.5) flush();
    });
    flush();
    for (const g of glyphs) {
      if (g.codePoints.length) font.metadata.toUnicode[g.id] = g.codePoints[0]; else delete font.metadata.toUnicode[g.id];
      if (g.codePoints.length > 1 || g.codePoints[0] > 0xFFFF) font.pairs.set(g.id, (rtl ? [...g.codePoints].reverse() : g.codePoints).map(hex).join(''));
    }
  }
  if (doc.getFont() !== main) doc.setFont(main.fontName, main.fontStyle);
}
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

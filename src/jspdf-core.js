import { create } from 'fontkit';
import { layout } from './layout.js';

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
export const lay = (doc, text, options) => layout(text, { ...options, fonts: fontsOf(doc, options.fallbackFont), size: doc.getFontSize() / doc.internal.scaleFactor });

export function drawLine(doc, line, x, y, write = doc.text.bind(doc)) {
  recordPairs(doc);
  const main = doc.getFont(), options = { align: 'left', baseline: 'alphabetic', R2L: false, charSpace: 0 };
  for (const { font, glyphs, positions, k, rtl } of line.runs) {
    if (font.font !== doc.getFont()) doc.setFont(font.font.fontName, font.font.fontStyle);
    let text = '', left = x;
    const flush = () => { if (text) write(text, left, y, options); text = ''; };
    glyphs.forEach((g, i) => {
      const p = positions[i], natural = !p.xOffset && !p.yOffset;
      if (!natural) flush();
      if (!text) left = x + p.xOffset * k;
      text += character(font, g.id);
      x += p.xAdvance * k;
      if (!natural) { write(text, left, y - p.yOffset * k, options); text = ''; }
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
/** True when the current font is an embedded .ttf, the only kind jsPDF can write Arabic with. */
export const canDraw = doc => !!doc.getFont().metadata?.rawData && doc.getFont().encoding === 'Identity-H';

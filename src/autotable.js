import * as plugin from 'jspdf-autotable';
import { directionOf } from './layout.js';
import { lay, drawLine, canDraw } from './jspdf-core.js';

const lib = plugin.__createTable ? plugin : plugin.default;
const RLM = '\u200F', LRM = '\u200E', ALM = '\u061C';

/** While the table is made, its measuring, wrapping and drawing go through arabic-pdf. */
function patch(doc, fallbackFont) {
  const own = {}, original = {}, widths = new Map();
  const set = (name, make) => {
    if (Object.hasOwn(doc, name)) own[name] = doc[name];
    original[name] = doc[name].bind(doc);
    doc[name] = make(original[name]);
  };
  const measure = text => {
    const font = doc.getFont(), key = `${font.id} ${text}`;
    if (!widths.has(key)) {
      const size = doc.getFontSize() / doc.internal.scaleFactor;
      widths.set(key, Math.max(0, ...lay(doc, text, { fallbackFont }).map(l => l.width)) / size);
    }
    return widths.get(key);
  };
  set('setFont', call => (name, style, ...rest) => {
    // tables ask for a bold header even when the font was added without a bold file
    const styles = doc.getFontList()[name];
    return call(name, styles && style && !styles.includes(style) ? styles[0] : style, ...rest);
  });
  set('getStringUnitWidth', call => (text, ...rest) => canDraw(doc) ? measure(String(text)) : call(text, ...rest));
  set('getTextWidth', call => (text, ...rest) => canDraw(doc) ? measure(String(text)) * doc.getFontSize() / doc.internal.scaleFactor : call(text, ...rest));
  set('splitTextToSize', call => (text, width, ...rest) => {
    if (!canDraw(doc)) return call(text, width, ...rest);
    return [].concat(text).flatMap(paragraph => lay(doc, paragraph, { maxWidth: width, fallbackFont }).map((line, i, all) => {
      // a line is drawn on its own later, so it has to carry the direction of its paragraph
      const arabicBefore = i > 0 && /[\u0600-\u06FF]/.test(all[i - 1].text);
      const lost = directionOf(line.text, '') !== line.direction || /^\P{L}*\d/u.test(line.text);
      return lost && i > 0 ? (line.direction === 'rtl' ? (arabicBefore ? ALM : RLM) : LRM) + line.text : line.text;
    }));
  });
  set('text', call => (text, x, y, options, ...rest) => {
    const lines = [].concat(text).map(String);
    const { align = 'left', maxWidth, angle } = options && typeof options === 'object' ? options : {};
    if (!canDraw(doc) || angle || typeof x !== 'number') return call(text, x, y, options, ...rest);
    const step = doc.getFontSize() * doc.getLineHeightFactor() / doc.internal.scaleFactor;
    for (const line of lines.flatMap(t => lay(doc, t, { maxWidth, fallbackFont }))) {
      const justify = align === 'justify' && line.direction === 'rtl' ? (maxWidth || 0) - line.width : 0;
      drawLine(doc, line, x + justify - (align === 'right' ? line.width : align === 'center' ? line.width / 2 : 0), y, original.text);
      y += step;
    }
    return doc;
  });
  return () => { for (const name of Object.keys(original)) if (name in own) doc[name] = own[name]; else delete doc[name]; };
}

function textOf(options) {
  const cell = c => c && typeof c === 'object' ? c.content ?? c.header ?? c.title ?? '' : c ?? '';
  const row = r => (Array.isArray(r) ? r : Object.values(r || {})).map(cell).join(' ');
  let html = options.html;
  if (typeof html === 'string') html = globalThis.document?.querySelector(html);
  const rows = part => (Array.isArray(part) ? (part.length && !Array.isArray(part[0]) && typeof part[0] !== 'object' ? [part] : part) : []).map(row);
  return [html?.textContent, ...rows(options.head), (options.columns || []).map(cell).join(' '), ...rows(options.body)].join(' ');
}

/** Puts the first column on the right. A cell that spans columns is drawn from its last one. */
function mirror(table) {
  for (const row of [...table.head, ...table.body, ...table.foot]) {
    const cells = table.columns.map(c => row.cells[c.index]);
    cells.forEach((cell, i) => {
      if (!cell || !(cell.colSpan > 1)) return;
      const last = Math.min(i + cell.colSpan, table.columns.length) - 1;
      delete row.cells[table.columns[i].index];
      row.cells[table.columns[last].index] = cell;
    });
  }
  table.columns.reverse();
}

/** The same call and options as jspdf-autotable, plus `direction` and `fallbackFont`. */
export function autoTable(doc, options) {
  const { direction = directionOf(textOf(options), 'ltr'), fallbackFont, ...rest } = options;
  const rtl = direction === 'rtl';
  if (rtl && rest.horizontalPageBreak) throw new Error('arabic-pdf: horizontalPageBreak is not supported in a right-to-left table');
  const font = canDraw(doc) ? { font: doc.getFont().fontName } : {};
  const restore = patch(doc, fallbackFont);
  try {
    const table = lib.__createTable(doc, { ...rest, styles: { ...font, ...(rtl ? { halign: 'right' } : {}), ...rest.styles } });
    if (rtl) mirror(table);
    lib.__drawTable(doc, table);
  } finally { restore(); }
  return doc;
}
export default autoTable;

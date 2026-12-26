import bidiFactory from 'bidi-js';

const bidi = bidiFactory();
const CONTROLS = /[\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u0870-\u08FF\uFB50-\uFDFF\uFE70-\uFEFC]/;
const HEBREW = /[\u0590-\u05FF\uFB1D-\uFB4F]/;
const IGNORABLE = /[\u200C\u200D\s]/;

/** Direction of the first strong letter, or `fallback` when the text has none. */
export function directionOf(text, fallback = 'rtl') {
  for (const c of text) {
    const type = bidi.getBidiCharTypeName(c);
    if (type === 'L') return 'ltr';
    if (type === 'R' || type === 'AL') return 'rtl';
  }
  return fallback;
}

/** Runs of `text[start, end)` in the order they appear on paper, left to right. */
function visualRuns(text, levels, start, end) {
  const runs = [];
  for (let i = start; i < end;) {
    let j = i + 1;
    while (j < end && levels[j] === levels[i]) j++;
    runs.push({ start: i, end: j, level: levels[i] });
    i = j;
  }
  let top = 0;
  for (const r of runs) top = Math.max(top, r.level);
  for (let level = top; level > 0; level--) {
    for (let i = 0; i < runs.length;) {
      if (runs[i].level < level) { i++; continue; }
      let j = i;
      while (j < runs.length && runs[j].level >= level) j++;
      runs.splice(i, j - i, ...runs.slice(i, j).reverse());
      i = j;
    }
  }
  return runs.map(r => {
    const rtl = r.level % 2 === 1;
    let s = text.slice(r.start, r.end).replace(CONTROLS, '');
    if (rtl) s = Array.from(s, c => bidi.getMirroredCharacter(c) || c).join('');
    return { text: s, rtl };
  }).filter(r => r.text);
}

function call(font, text, rtl, features) {
  const script = ARABIC.test(text) ? 'arab' : HEBREW.test(text) ? 'hebr' : 'latn';
  const run = font.layout(text, features, script, undefined, rtl ? 'rtl' : 'ltr');
  // ZWNJ and ZWJ have done their work by now. Depending on its version, fontkit leaves them as they are,
  // as a space without width, or as an empty box when the font has no glyph for them.
  const box = /[\u200C\u200D]/.test(text) && Array.from(text).every(c => /[\u200C\u200D]/.test(c) || font.hasGlyphForCodePoint(c.codePointAt(0)));
  const keep = run.glyphs.map((g, i) => {
    const c = g.codePoints.length === 1 && g.codePoints[0];
    return !(c === 0x200C || c === 0x200D || (c === 0x20 && run.positions[i].xAdvance === 0) || (box && g.id === 0));
  });
  if (keep.includes(false)) {
    run.glyphs = run.glyphs.filter((_, i) => keep[i]);
    run.positions = run.positions.filter((_, i) => keep[i]);
  }
  return run;
}

/** Shapes one run. Some fonts (Almarai) make fontkit throw while it places marks: draw them unplaced instead of failing. */
export function shape(font, text, rtl, features) {
  try { return call(font, text, rtl, features); } catch (error) {
    try { return call(font, text, rtl, { ...features, mark: false, mkmk: false }); } catch { throw error; }
  }
}

/** Splits a run where a word exists only in the fallback font. A word is never cut, so its letters stay joined. */
function byFont(run, fonts) {
  if (fonts.length < 2) return [{ ...run, font: fonts[0] }];
  const has = (f, word) => Array.from(word).every(c => IGNORABLE.test(c) || f.kit.hasGlyphForCodePoint(c.codePointAt(0)));
  const out = [];
  const add = (text, font) => {
    const last = out.at(-1);
    if (last?.font === font) last.text += text; else out.push({ text, rtl: run.rtl, font });
  };
  for (const word of run.text.match(/[\p{L}\p{M}\u200C\u200D]+|[^\p{L}\p{M}\u200C\u200D]/gu) || []) {
    if (IGNORABLE.test(word) && word.length === 1) add(word, out.at(-1)?.font || fonts[0]);
    else add(word, fonts.find(f => has(f, word)) || fonts[0]);
  }
  return run.rtl ? out.reverse() : out;
}

/**
 * Breaks text into lines and shapes them.
 * fonts: [{ kit, ... }], first one preferred. Widths are in the unit of `size`.
 */
export function layout(text, { fonts, size, maxWidth, direction }) {
  const lines = [];
  for (const raw of String(text ?? '').split(/\r\n?|\n/)) {
    const para = raw.replace(/\t/g, ' ');
    const dir = direction || directionOf(para);
    const { levels } = bidi.getEmbeddingLevels(para, dir);
    const build = (start, end) => {
      let width = 0;
      const runs = visualRuns(para, levels, start, end).flatMap(r => byFont(r, fonts)).map(r => {
        const { glyphs, positions } = shape(r.font.kit, r.text, r.rtl);
        const k = size / r.font.kit.unitsPerEm;
        const w = positions.reduce((s, p) => s + p.xAdvance, 0) * k;
        width += w;
        return { ...r, glyphs, positions, k, width: w };
      });
      return { text: para.slice(start, end), direction: dir, runs, width };
    };
    if (!maxWidth || !para) { lines.push(build(0, para.length)); continue; }
    const fits = (a, b) => build(a, b).width <= maxWidth + 1e-6;
    const words = [...para.matchAll(/\S+/g)].map(m => [m.index, m.index + m[0].length]);
    if (!words.length) { lines.push(build(0, 0)); continue; }
    let start = 0, end = 0;
    for (let [a, b] of words) {
      if (end && fits(start, b)) { end = b; continue; }
      if (end) { lines.push(build(start, end)); start = a; }
      // one word wider than the box (a long link): cut it
      while (!fits(start, b)) {
        let cut = start;
        for (const c of para.slice(start, b)) {
          if (cut > start && !fits(start, cut + c.length)) break;
          cut += c.length;
        }
        if (cut >= b) break;
        lines.push(build(start, cut));
        start = cut;
      }
      end = b;
    }
    lines.push(build(start, end));
  }
  return lines;
}

export const shift = (align, width, box) => align === 'left' ? 0 : align === 'center' ? (box - width) / 2 : box - width;
export const sideOf = (align, direction) => {
  if (align === undefined || align === 'start') return direction === 'rtl' ? 'right' : 'left';
  if (align === 'end') return direction === 'rtl' ? 'left' : 'right';
  if (align === 'left' || align === 'right' || align === 'center') return align;
  throw new TypeError(`arabic-pdf: unknown align "${align}"`);
};

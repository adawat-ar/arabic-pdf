import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { jsPDF } from 'jspdf';
import PDFDocument from 'pdfkit';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { create } from 'fontkit';
import { layout } from '../src/layout.js';
import * as J from '../src/jspdf.js';
import plugin from 'jspdf-autotable';
import { autoTable } from '../src/autotable.js';
import * as K from '../src/pdfkit.js';

const file = name => fileURLToPath(new URL(`fonts/${name}.ttf`, import.meta.url));
const FONTS = ['cairo', 'almarai', 'tajawal', 'ibmplexsansarabic'];

function withJsPdf(font, draw, options = {}) {
  const doc = new jsPDF({ unit: 'pt', format: [500, 400], orientation: 'l', ...options });
  for (const name of FONTS) { doc.addFileToVFS(name + '.ttf', fs.readFileSync(file(name), 'latin1')); doc.addFont(name + '.ttf', name, 'normal'); }
  doc.setFont(font); doc.setFontSize(16);
  draw(doc);
  return Buffer.from(doc.output('arraybuffer'));
}
async function withPdfKit(font, draw) {
  const doc = new PDFDocument({ size: [500, 400], margin: 20 }), chunks = [];
  doc.on('data', c => chunks.push(c));
  const done = new Promise(r => doc.on('end', r));
  for (const name of FONTS) doc.registerFont(name, file(name));
  doc.font(font).fontSize(16);
  draw(doc);
  doc.end();
  await done;
  return Buffer.concat(chunks);
}
/** Text pieces of every page with where they were drawn. */
async function read(bytes) {
  const pdf = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise, pages = [];
  for (let i = 1; i <= pdf.numPages; i++) pages.push((await (await pdf.getPage(i)).getTextContent()).items.filter(t => t.str.trim()).map(t => ({ s: t.str.normalize('NFKC'), x: t.transform[4], y: t.transform[5], w: t.width })));
  return pages;
}
const both = (font, text, options = {}) => [
  ['jspdf', withJsPdf(font, d => J.drawText(d, text, 480, 40, { maxWidth: 460, ...options }))],
  ['pdfkit', withPdfKit(font, d => K.drawText(d, text, 20, 20, { width: 460, ...options }))],
];
const find = (items, s) => { const i = items.find(t => t.s.includes(s)); assert.ok(i, `"${s}" not found in ${JSON.stringify(items.map(t => t.s))}`); return i; };

for (const font of FONTS) {
  test(`${font}: an invoice line keeps its order and can be searched`, async () => {
    for (const [name, pdf] of both(font, 'فاتورة رقم 1024 إلى شركة ABC المبلغ 350 ريال')) {
      const [items] = await read(await pdf), text = items.map(t => t.s).join('');
      for (const w of ['فاتورة', 'رقم', 'إلى', 'شركة', 'المبلغ', 'ريال']) assert.ok(text.includes(w), `${name}: ${w} in ${text}`);
      const order = ['فاتورة', '1024', 'شركة', 'ABC', 'المبلغ', '350', 'ريال'].map(w => find(items, w).x);
      assert.deepEqual(order, [...order].sort((a, b) => b - a), name);
    }
  });
}

test('marks, pairs, Arabic digits, Persian and Urdu can be read back', async () => {
  for (const [, pdf] of both('ibmplexsansarabic', 'الإجمالي ضريبة لا ٠٥٠١٢٣ ۴۵۰ کتاب شکریہ')) {
    const text = (await read(await pdf))[0].map(t => t.s).join(' ');
    for (const w of ['الإجمالي', 'ضريبة', 'لا', '٠٥٠١٢٣', '۴۵۰', 'کتاب', 'شکریہ']) assert.ok(text.includes(w), `${w} in ${text}`);
  }
});

test('the Persian joiner mark takes no space', () => {
  withJsPdf('cairo', doc => {
    const run = layout('می\u200Cخواهم', { fonts: [{ kit: create(fs.readFileSync(file('cairo'))) }], size: 16 })[0].runs[0];
    assert.ok(!run.glyphs.some(g => g.codePoints.includes(0x200C)));
    assert.equal(run.glyphs.length, run.positions.length);
  });
});

test('Almarai with marks on الله does not throw', async () => {
  for (const [, pdf] of both('almarai', 'رَسُولُ اللهِ')) assert.ok((await pdf).length > 1000);
});

test('words missing from the font come whole from the fallback font', async () => {
  for (const [, pdf] of both('tajawal', 'هذا کتاب جديد', { fallbackFont: 'ibmplexsansarabic' })) {
    const [items] = await read(await pdf);
    assert.ok(find(items, 'هذا').x > find(items, 'کتاب').x && find(items, 'کتاب').x > find(items, 'جديد').x);
  }
});

test('long text wraps inside the box and a long word is cut', () => {
  withJsPdf('cairo', doc => {
    const text = 'يجب سداد المبلغ 350 ريال خلال 30 يوماً من تاريخ الإصدار';
    const size = J.measureText(doc, text, { maxWidth: 150 });
    assert.ok(size.lines.length > 2 && size.width <= 150);
    assert.equal(size.lines.join(' '), text);
    const link = 'https://example.com/a-very-long-address-without-spaces';
    const cut = J.measureText(doc, link, { maxWidth: 100 });
    assert.ok(cut.width <= 100);
    assert.equal(cut.lines.join(''), link);
    assert.equal(J.measureText(doc, 'أ\n\nب').lines.length, 3);
    assert.equal(J.measureText(doc, '').width, 0);
    assert.equal(J.measureText(doc, null).width, 0);
  });
});

test('alignment and direction', () => {
  withJsPdf('cairo', doc => {
    assert.throws(() => J.drawText(doc, 'نص', 100, 100, { align: 'middle' }), /align/);
  });
});

test('tables: first column on the right, header on every page', async () => {
  const table = { head: ['الصنف', 'السعر'], rows: Array.from({ length: 30 }, (_, i) => [`صنف ${i + 1}`, `${i * 10} ر.س`]) };
  for (const pdf of [withJsPdf('cairo', d => J.drawTable(d, table)), await withPdfKit('cairo', d => K.drawTable(d, table))]) {
    const pages = await read(pdf);
    assert.ok(pages.length > 1);
    for (const items of pages) assert.ok(find(items, 'الصنف').x > find(items, 'السعر').x);
    assert.ok(pages.at(-1).some(t => t.s.includes('30')));
  }
});

test('leaves the document as it was', async () => {
  withJsPdf('cairo', doc => {
    const before = [doc.getFont().fontName, doc.getFontSize(), doc.getTextColor(), doc.getDrawColor(), doc.getFillColor(), doc.getLineWidth()];
    J.drawTable(doc, { head: ['أ'], rows: [['ب']], fallbackFont: 'tajawal', headFont: 'almarai' });
    assert.deepEqual([doc.getFont().fontName, doc.getFontSize(), doc.getTextColor(), doc.getDrawColor(), doc.getFillColor(), doc.getLineWidth()], before);
  });
  await withPdfKit('cairo', doc => {
    const font = doc._font, layout = font.font.layout;
    doc.fillColor('red');
    K.drawTable(doc, { head: ['أ'], rows: [['ب']], fallbackFont: 'tajawal', headFont: 'almarai' });
    assert.equal(doc._font, font); assert.equal(font.font.layout, layout);
    assert.equal(doc._fontSize, 16);
  });
});

test('a clear error without an Arabic font', () => {
  assert.throws(() => J.drawText(new jsPDF(), 'نص', 10, 10), /arabic-pdf: choose/);
  assert.throws(() => K.drawText(new PDFDocument(), 'نص'), /arabic-pdf: choose/);
});

test('works with require()', () => {
  const require = createRequire(import.meta.url);
  assert.equal(typeof require('../src/jspdf.js').drawText, 'function');
});

test('autotable: right-to-left columns, spans, wrapping, bold header without a bold font', async () => {
  const seen = [];
  const pdf = withJsPdf('cairo', doc => autoTable(doc, {
    head: [['الصنف', 'الكمية', 'السعر']],
    body: [
      ['جهاز ABC-200 (أسود)', 2, '1,250.50 ر.س'],
      [{ content: 'الإجمالي', colSpan: 2 }, '3,000 ر.س'],
      [{ content: 'ملاحظات', rowSpan: 2 }, 'يجب سداد المبلغ خلال 30 يوماً من تاريخ الإصدار وفي حال التأخير تضاف رسوم إضافية بنسبة 5% حسب الاتفاقية الموقعة بين الطرفين', 'نهاية'],
      ['ب', 'ج'],
    ],
    didDrawCell: d => seen.push(d.cell.raw?.content ?? d.cell.raw),
  }));
  const [items] = await read(pdf);
  const x = s => find(items, s).x;
  assert.ok(x('الصنف') > x('الكمية') && x('الكمية') > x('السعر'));
  assert.ok(x('الإجمالي') > x('3,000'));
  assert.ok(x('ملاحظات') > x('سداد') && x('سداد') > x('نهاية'));
  assert.ok(Math.abs(find(items, 'الصنف').y - find(items, 'السعر').y) < 1);
  assert.ok(seen.includes('الصنف') && seen.includes('ج'));
});

test('autotable: a wrapped line that starts with a number stays right to left', async () => {
  let lines;
  withJsPdf('cairo', doc => autoTable(doc, { body: [['المبلغ المتبقي 350 ريال']], styles: { cellWidth: 95 }, didDrawCell: d => { lines = d.cell.text; } }));
  assert.ok(lines.length > 1);
  assert.equal(lines.join(' ').replace(/[\u061C\u200E\u200F]/g, ''), 'المبلغ المتبقي 350 ريال');
  for (const l of lines.slice(1)) if (/^\d/.test(l)) assert.fail('lost its direction');
});

test('autotable: English tables with standard fonts come out the same as without this package', () => {
  const make = f => { const doc = new jsPDF(); doc.setCreationDate(new Date(0)); doc.setFileId('0'.repeat(32)); f(doc, { head: [['Item', 'Price']], body: [['Service', '350'], [{ content: 'Total', colSpan: 2 }]] }); return doc.output(); };
  assert.equal(make(autoTable), make(plugin.default ?? plugin));
});

test('autotable: the document gets its own methods back, also after an error', () => {
  withJsPdf('cairo', doc => {
    const names = ['text', 'setFont', 'getTextWidth', 'getStringUnitWidth', 'splitTextToSize'], before = names.map(n => doc[n]);
    autoTable(doc, { body: [['نص']] });
    assert.throws(() => autoTable(doc, { body: [['نص']], didParseCell: () => { throw new Error('mine'); } }), /mine/);
    assert.throws(() => autoTable(doc, { body: [['نص']], horizontalPageBreak: true }), /horizontalPageBreak/);
    assert.deepEqual(names.map(n => doc[n]), before);
    assert.ok(doc.lastAutoTable.finalY > 0);
  });
});

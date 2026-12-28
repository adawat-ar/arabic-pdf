import { jsPDF } from 'jspdf';
import plainTable from 'jspdf-autotable';
import * as pdfjs from 'pdfjs-dist';
import { drawText } from '../src/jspdf.js';
import { autoTable } from '../src/autotable.js';

pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.js';
const $ = id => document.getElementById(id);
const W = 460, H = 290, M = 26;

const words = {
  ar: {
    title: 'اكتب عربي وشوفه في ملف PDF', lead: 'مكتبة jsPDF تضيّع حروف وتلخبط الترتيب. arabic-pdf تصلحها. الورقتين تحت ملفات PDF حقيقية، وتتغير وأنت تكتب.',
    examples: 'أمثلة', font: 'الخط', plain: 'jsPDF لوحدها', ours: 'jsPDF مع arabic-pdf', save: 'نزّل ملف PDF',
    use: 'استخدمها في مشروعك', useText: 'هذا الكود اللي يطلع الورقة الصح. تشتغل مع jsPDF و jspdf-autotable و PDFKit، مجانية ومفتوحة المصدر.',
    copy: 'نسخ', copied: 'انتسخ', article: 'لماذا يخرب النص العربي في البحث وملفات PDF، وكيف تصلحه', foot: 'رخصة MIT. الخطوط من Google Fonts برخصة OFL.', lang: 'English',
    tableHint: 'كل سطر صف، وافصل بين الأعمدة بعلامة |', empty: 'اكتب نص عشان يطلع في الورقتين.', cut: 'النص أطول من الورقة، فالباقي ما يظهر هنا.', failed: 'ما قدرنا نسوي الملف. حدّث الصفحة وجرب مرة ثانية.',
    names: { invoice: 'فاتورة', table: 'جدول', letter: 'خطاب', fa: 'فارسي', ur: 'أردو' },
  },
  en: {
    title: 'Type Arabic and see it in a PDF', lead: 'jsPDF drops letters and mixes up the order. arabic-pdf fixes both. The two sheets below are real PDF files, and they change as you type.',
    examples: 'Examples', font: 'Font', plain: 'jsPDF alone', ours: 'jsPDF with arabic-pdf', save: 'Download the PDF',
    use: 'Use it in your project', useText: 'This code makes the correct sheet. It works with jsPDF, jspdf-autotable and PDFKit, and it is free and open source.',
    copy: 'Copy', copied: 'Copied', article: 'Why Arabic text breaks in search and PDFs, and how to fix it', foot: 'MIT license. Fonts from Google Fonts under the OFL.', lang: 'العربية',
    tableHint: 'One row per line. Separate columns with |', empty: 'Type some text to fill the two sheets.', cut: 'The text is longer than the sheet, so the rest is not shown here.', failed: 'The PDF could not be made. Reload the page and try again.',
    names: { invoice: 'Invoice', table: 'Table', letter: 'Letter', fa: 'Persian', ur: 'Urdu' },
  },
};
const samples = {
  invoice: 'فاتورة رقم 1024 إلى شركة ABC\nالتاريخ: 26/12/2026 الساعة 7:30 م\nالإجمالي (شامل ضريبة 15%): 1,250.50 ر.س\nللتواصل: info@example.com أو +966 50 000 0000',
  table: 'الصنف | الكمية | السعر\nجهاز ABC-200 (أسود) مع ضمان سنتين | 2 | 1,250.50 ر.س\nخدمة التركيب | 1 | 350 ر.س\nالإجمالي شامل الضريبة 15% | | 1,840.58 ر.س',
  letter: 'السَّلامُ عليكم ورحمةُ اللهِ وبركاته،\nنفيدكم بأنه تم اعتماد طلبكم رقم 3307 بتاريخ 26/12/2026، ويجب سداد المبلغ المتبقي 350 ريال خلال 30 يوماً من تاريخ الإصدار، وفي حال التأخير تضاف رسوم بنسبة 5% حسب الاتفاقية.\nمع التحية، قسم الحسابات (فرع جدة)',
  fa: 'فاکتور شمارهٔ ۱۲۳ برای شرکت ABC\nمی‌خواهم ۴ کتاب بخرم (قیمت: ۴۵۰ تومان)\nگزارش پایان سال 2026',
  ur: 'رسید نمبر 77 برائے کمپنی ABC\nکل رقم (بشمول ٹیکس 15%): 1,250 روپے\nآپ کا بہت شکریہ',
};

let lang = 'ar', sample = 'invoice', run = 0, lastPdf = null;
const fonts = new Map();
const font = name => {
  if (!fonts.has(name)) fonts.set(name, fetch(`fonts/${name}.ttf`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => {
    const bytes = new Uint8Array(b); let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return s;
  }));
  return fonts.get(name);
};
const rowsOf = text => { const rows = text.split('\n').filter(l => l.trim()).map(l => l.split('|').map(c => c.trim())); return { head: rows.slice(0, 1), body: rows.slice(1) }; };
const isTable = text => text.split('\n').some(l => l.includes('|'));

function make(text, name, files, ours) {
  const doc = new jsPDF({ unit: 'pt', format: [W, H], orientation: W > H ? 'l' : 'p' });
  for (const [n, data] of files) { doc.addFileToVFS(`${n}.ttf`, data); doc.addFont(`${n}.ttf`, n, 'normal'); }
  doc.setFont(name); doc.setFontSize(16);
  const fallbackFont = 'ibmplexsansarabic';
  if (isTable(text)) {
    const options = { ...rowsOf(text), startY: M, margin: M, styles: { fontSize: 13 } };
    // the plain table also gets the right font and side, so the difference is only the Arabic itself
    if (ours) autoTable(doc, { ...options, fallbackFont }); else plainTable(doc, { ...options, styles: { ...options.styles, font: name, fontStyle: 'normal', halign: 'right' }, headStyles: { fontStyle: 'normal' } });
    return doc;
  }
  if (ours) { drawText(doc, text, /^\P{L}*[A-Za-z]/u.test(text) ? M : W - M, 48, { maxWidth: W - M * 2, lineHeightFactor: 1.9, fallbackFont }); return doc; }
  doc.setLineHeightFactor(1.9);
  doc.text(text, W - M, 48, { align: 'right', maxWidth: W - M * 2 });
  return doc;
}
async function show(canvas, bytes) {
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;
  const page = await pdf.getPage(1), view = page.getViewport({ scale: Math.min(3, Math.max(2, canvas.clientWidth * devicePixelRatio / W)) });
  const buffer = document.createElement('canvas');
  buffer.width = view.width; buffer.height = view.height;
  await page.render({ canvas: buffer, canvasContext: buffer.getContext('2d'), viewport: view }).promise;
  return { pages: pdf.numPages, paint() { canvas.width = buffer.width; canvas.height = buffer.height; canvas.getContext('2d').drawImage(buffer, 0, 0); } };
}
const missing = { tajawal: true, almarai: true };
function code(text, name) {
  const label = $('font').selectedOptions[0].text.replace(/ /g, ''), q = v => `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  const more = missing[name] && /[\u0679-\u06D3\u06F0-\u06F9]/.test(text), add = n => `doc.addFileToVFS('${n}.ttf', ${n === label ? 'fontBase64' : 'secondFontBase64'});\ndoc.addFont('${n}.ttf', '${n}', 'normal');\n`;
  const start = `const doc = new jsPDF({ unit: 'pt' });\n${add(label)}${more ? add('IBMPlexSansArabic') : ''}doc.setFont('${label}');\n`;
  if (isTable(text)) {
    const { head, body } = rowsOf(text), row = r => `[${r.map(q).join(', ')}]`;
    return `// npm install arabic-pdf jspdf jspdf-autotable\nimport { jsPDF } from 'jspdf';\nimport { autoTable } from 'arabic-pdf/autotable';\n\n${start}\nautoTable(doc, {\n  head: [${head.map(row)}],\n  body: [\n${body.map(r => `    ${row(r)},`).join('\n')}\n  ],\n${more ? "  fallbackFont: 'IBMPlexSansArabic',\n" : ''}});\ndoc.save('file.pdf');`;
  }
  const lines = text.split('\n').filter(Boolean);
  return `// npm install arabic-pdf jspdf\nimport { jsPDF } from 'jspdf';\nimport { drawText } from 'arabic-pdf/jspdf';\n\n${start}\nconst text = [\n${lines.map(l => `  ${q(l)},`).join('\n')}\n].join('\\n');\ndrawText(doc, text, 555, 60, { maxWidth: 515${more ? ", fallbackFont: 'IBMPlexSansArabic'" : ''} });\ndoc.save('file.pdf');`;
}
/** Each quoted string keeps its own direction, so the code around it stays in order. */
function writeCode(source) {
  $('code').replaceChildren(...source.split(/('(?:\\.|[^'\\\n])*')/).map((part, i) => i % 2 ? Object.assign(document.createElement('bdi'), { textContent: part, dir: 'ltr' }) : part));
  for (const e of $('code').querySelectorAll('bdi')) {
    const inner = Object.assign(document.createElement('bdi'), { textContent: e.textContent.slice(1, -1) });
    e.replaceChildren("'", inner, "'");
  }
}
async function draw() {
  const id = ++run, text = $('text').value, name = $('font').value, t = words[lang];
  writeCode(code(text, name));
  try {
    const files = await Promise.all([...new Set([name, 'ibmplexsansarabic'])].map(async n => [n, await font(n)]));
    if (id !== run) return;
    const doc = make(text || ' ', name, files, true);
    const [ours, plain] = await Promise.all([show($('ours'), doc.output('arraybuffer')), show($('plain'), make(text || ' ', name, files, false).output('arraybuffer'))]);
    if (id !== run) return;
    lastPdf = doc; ours.paint(); plain.paint();
    const height = doc.getTextDimensions ? text.split('\n').length : 0;
    $('hint').textContent = !text.trim() ? t.empty : ours.pages > 1 || height > 8 ? t.cut : isTable(text) ? t.tableHint : '';
  } catch (error) { console.error(error); if (id === run) $('hint').textContent = t.failed; }
}
function pick(key) {
  sample = key; $('text').value = samples[key];
  for (const b of $('samples').children) b.setAttribute('aria-pressed', b.dataset.key === key);
  draw();
}
function speak(next) {
  lang = next; const t = words[lang];
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t[e.dataset.t];
  $('article').href = lang === 'ar' ? 'article/' : 'article/en/';
  $('lang').textContent = t.lang; $('lang').lang = lang === 'ar' ? 'en' : 'ar';
  $('samples').replaceChildren(...Object.keys(samples).map(key => Object.assign(document.createElement('button'), { type: 'button', textContent: t.names[key], onclick: () => pick(key) })));
  [...$('samples').children].forEach((b, i) => { b.dataset.key = Object.keys(samples)[i]; b.setAttribute('aria-pressed', b.dataset.key === sample); });
  history.replaceState(null, '', lang === 'en' ? '?en' : location.pathname);
}
let wait;
$('text').addEventListener('input', () => { sample = null; for (const b of $('samples').children) b.setAttribute('aria-pressed', false); clearTimeout(wait); wait = setTimeout(draw, 180); });
$('font').addEventListener('change', draw);
$('lang').addEventListener('click', () => { speak(lang === 'ar' ? 'en' : 'ar'); draw(); });
$('save').addEventListener('click', () => lastPdf?.save('arabic-pdf.pdf'));
$('copy').addEventListener('click', async () => { await navigator.clipboard.writeText($('code').textContent); $('copy').textContent = words[lang].copied; setTimeout(() => { $('copy').textContent = words[lang].copy; }, 1500); });
speak(location.search === '?en' ? 'en' : 'ar');
pick('invoice');

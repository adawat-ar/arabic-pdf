// node examples/invoice.mjs  →  invoice.pdf
import fs from 'node:fs';
import { jsPDF } from 'jspdf';
import { drawText, drawTable } from '../src/jspdf.js';

const doc = new jsPDF({ unit: 'pt', format: 'a5' });
doc.addFileToVFS('Cairo.ttf', fs.readFileSync(new URL('../test/fonts/cairo.ttf', import.meta.url), 'latin1'));
doc.addFont('Cairo.ttf', 'Cairo', 'normal');
doc.setFont('Cairo');

const right = doc.internal.pageSize.getWidth() - 40;
doc.setFontSize(22).setTextColor('#0f5e4d');
drawText(doc, 'فاتورة رقم 1024', right, 62);
doc.setFontSize(11).setTextColor('#333333');
drawText(doc, 'التاريخ: 26/12/2026\nالعميل: شركة النور (ABC Trading)\nللتواصل: billing@example.com أو +966 50 000 0000', right, 88);
const y = drawTable(doc, {
  y: 150,
  columns: [4, 1.2, 2.2],
  align: ['start', 'center', 'end'],
  head: ['الصنف', 'الكمية', 'السعر'],
  rows: [
    ['جهاز ABC-200 (أسود) مع ضمان سنتين وتوصيل داخل المدينة', 2, '1,250.50 ر.س'],
    ['خدمة التركيب', 1, '350.00 ر.س'],
    ['الضريبة 15%', '', '427.65 ر.س'],
    ['الإجمالي', '', '3,278.65 ر.س'],
  ],
});
doc.setFontSize(10).setTextColor('#666666');
drawText(doc, 'يجب سداد المبلغ خلال 30 يوماً من تاريخ الإصدار، وفي حال التأخير تضاف رسوم بنسبة 5% حسب الاتفاقية.', right, y + 28, { maxWidth: right - 40 });
fs.writeFileSync('invoice.pdf', Buffer.from(doc.output('arraybuffer')));

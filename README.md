# arabic-pdf

Correct Arabic, Persian and Urdu text in PDFs made with [jsPDF](https://github.com/parallax/jsPDF), [jspdf-autotable](https://github.com/simonbengtsson/jsPDF-AutoTable) and [PDFKit](https://github.com/foliojs/pdfkit).

**[Try it in your browser](https://adawat-ar.github.io/arabic-pdf/)**

![The same invoice in the same font. Alone, jsPDF drops letters and both libraries put the words in the wrong order. With arabic-pdf every line is right.](docs/before-after.png)

- Words, numbers, English and brackets come out in the right order (the Unicode Bidirectional Algorithm, by [bidi-js](https://github.com/lojjic/bidi-js)).
- Letters join and marks sit in place using the font's own rules, so fonts such as Cairo and Tajawal work.
- Long text wraps, and right-to-left tables start from the right and continue on new pages.
- The text can be searched and copied.

## Install

```sh
npm install arabic-pdf
```

Works with jsPDF 2.5 or later in browsers and Node, and PDFKit 0.15 or later. Node 20.19 or later. You bring a `.ttf` font with Arabic letters, such as [Cairo](https://fonts.google.com/specimen/Cairo).

## jsPDF

```js
import { jsPDF } from 'jspdf';
import { drawText, drawTable } from 'arabic-pdf/jspdf';

const doc = new jsPDF({ unit: 'pt' });
doc.addFileToVFS('Cairo.ttf', cairoBase64);
doc.addFont('Cairo.ttf', 'Cairo', 'normal');
doc.setFont('Cairo');

drawText(doc, 'فاتورة رقم 1024 إلى شركة ABC', 555, 60);
drawText(doc, longText, 555, 90, { maxWidth: 515 });
drawTable(doc, {
  y: 160,
  columns: [4, 1, 2],
  head: ['الصنف', 'الكمية', 'السعر'],
  rows: [['جهاز (أسود)', 2, '1,250.50 ر.س']],
});
doc.save('invoice.pdf');
```

`x` is the edge that `align` names. Arabic aligns right unless you say otherwise, so `x` is the right edge.

## jspdf-autotable

Change the import and keep your options:

```js
import { autoTable } from 'arabic-pdf/autotable';

autoTable(doc, {
  head: [['الصنف', 'الكمية', 'السعر']],
  body: [['جهاز (أسود)', 2, '1,250.50 ر.س']],
});
```

The font is the document's current font. In an Arabic table the first column is on the right and cells align right; `direction: 'ltr'` turns that off. Spans, styles, hooks and `html` tables work as before. In hooks, `data.column` of a cell that spans columns is its last column. Works with jspdf-autotable 3.8 or later.

## PDFKit

```js
import PDFDocument from 'pdfkit';
import { drawText, drawTable } from 'arabic-pdf/pdfkit';

const doc = new PDFDocument({ margin: 40 });
doc.pipe(fs.createWriteStream('invoice.pdf'));
doc.font('Cairo-Regular.ttf').fontSize(14);

drawText(doc, 'فاتورة رقم 1024 إلى شركة ABC');
drawText(doc, longText, 40, 120, { width: 300 });
drawTable(doc, { head: ['الصنف', 'السعر'], rows: [['خدمة', '350 ر.س']] });
doc.end();
```

As in `doc.text`, `x` is the left edge of the box and `y` the top of the first line.

## Options

| Option | For | Meaning |
|---|---|---|
| `align` | text, tables | `start`, `end`, `left`, `right` or `center`. In tables, a list with one value per column |
| `maxWidth` (jsPDF), `width` (PDFKit) | text | Where lines wrap |
| `lineHeightFactor` (jsPDF), `lineGap` (PDFKit) | text | Space between lines |
| `direction` | text, tables | `rtl` or `ltr`. By default the first letter decides |
| `fallbackFont` | text, tables | Font for words the main font can't draw |
| `head`, `rows`, `columns` | tables | Header, rows, and relative column widths |
| `x`, `y`, `width`, `padding`, `border`, `headFill`, `headFont` | tables | Place and look |

`measureText(doc, text, options)` returns `{ width, height, lines }` without drawing. `drawTable` returns the `y` under the table.

## Limits

- Text is not justified.
- jsPDF's `html()` draws its own text, so this package can't fix it.
- `horizontalPageBreak` does not work in right-to-left autotable tables.
- Noto Naskh Arabic, Noto Sans Arabic and Noto Nastaliq Urdu look right but search and copy badly, because they build letters from shapes and separate dots. For searchable files use Cairo, Tajawal, Almarai, IBM Plex Sans Arabic or Vazirmatn. With Amiri some readers split a few words.
- In the browser it adds about 170 kB (gzipped) to the page, mostly the font engine [fontkit](https://github.com/foliojs/fontkit).
- For pdf-lib use [pdf-lib-arabic](https://github.com/ogcalyps/pdf-lib-arabic). It already does this well.

## بالعربي

مكتبة تضبط النص العربي والفارسي والأردو في ملفات PDF اللي تسويها بـ jsPDF و jspdf-autotable و PDFKit: الحروف متصلة، والأرقام والأقواس والكلام الإنجليزي في مكانها، والنص الطويل ينزل على أسطر، والجداول تبدأ من اليمين، والبحث داخل الملف يلقى الكلمات.

## License

MIT. The fonts in `test/fonts` are under the SIL Open Font License and are not in the npm package.

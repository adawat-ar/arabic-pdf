// node demo/build.mjs  →  site/
import fs from 'node:fs';
import { build } from 'esbuild';

const out = 'site';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(`${out}/fonts`, { recursive: true });
await build({ entryPoints: { app: 'demo/app.js', 'pdf.worker': 'node_modules/pdfjs-dist/build/pdf.worker.mjs' }, bundle: true, minify: true, format: 'esm', outdir: out, external: ['canvg', 'html2canvas', 'dompurify'], logLevel: 'error' });
for (const f of ['cairo', 'tajawal', 'almarai', 'ibmplexsansarabic']) fs.copyFileSync(`test/fonts/${f}.ttf`, `${out}/fonts/${f}.ttf`);
for (const f of ['ui.ttf', 'OFL.txt']) fs.copyFileSync(`demo/fonts/${f}`, `${out}/fonts/${f}`);
fs.copyFileSync('demo/index.html', `${out}/index.html`);
fs.mkdirSync(`${out}/article/en`, { recursive: true });
fs.copyFileSync('demo/article.en.html', `${out}/article/en/index.html`);
fs.copyFileSync('demo/article.html', `${out}/article/index.html`);
fs.copyFileSync('demo/before-after.png', `${out}/article/before-after.png`);

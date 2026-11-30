// Gera os ícones PNG a partir dos SVGs usando o Chromium do Playwright.
// Uso: npm run icons (requer playwright instalado no ambiente).
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pub = path.join(root, 'public');

const logo = await readFile(path.join(pub, 'logo.svg'), 'utf8');
// O fundo do logo é o <rect id="fundo" … rx="112"> e o desenho fica em <g id="arte">.
const FUNDO = /<rect id="fundo"[^>]*\/>/;
if (!FUNDO.test(logo) || !logo.includes('<g id="arte">')) throw new Error('logo.svg mudou: ajuste o generate-icons.mjs');
// Sem cantos arredondados (o sistema recorta do jeito dele).
const square = logo.replace(FUNDO, (r) => r.replace(/ rx="[^"]*"/, ''));
// Versão "maskable": fundo ocupando tudo e desenho dentro da zona segura (círculo de 80%).
const maskable = square.replace('<g id="arte">', '<g id="arte" transform="translate(64 64) scale(.75)">');

const targets = [
  { file: 'icon-192.png', svg: logo, size: 192, transparent: true },
  { file: 'icon-512.png', svg: logo, size: 512, transparent: true },
  { file: 'apple-touch-icon.png', svg: square, size: 180, transparent: false },
  { file: 'icon-maskable-512.png', svg: maskable, size: 512, transparent: false },
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${t.svg.replace('<svg ', `<svg width="${t.size}" height="${t.size}" `)}</body></html>`,
  );
  await page.screenshot({ path: path.join(pub, t.file), omitBackground: t.transparent });
  console.log('gerado', t.file);
}
await browser.close();

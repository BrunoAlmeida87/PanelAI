// Gera src/data/emojis.json: a lista de emojis do botão "Pôr emoji", com nomes em português.
// Uso: npm run emojis (requer playwright instalado no ambiente).
//
// Só entram os emojis que a tela e-ink consegue desenhar: o Chromium desenha cada um com a
// fonte preto e branco Noto Emoji (a mesma da tela) e fica só o que sai como um desenho só,
// sem cair na fonte colorida do sistema. Também ficam de fora os emojis novos demais
// (versão > MAX_VERSION), que muitos celulares ainda mostram como um quadradinho.
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const MAX_VERSION = 14;

// Grupos do emojibase → abas do painel (nome curto e o emoji da aba).
const GROUPS = {
  0: { id: 'carinhas', label: 'Carinhas', icon: '😀' },
  1: { id: 'pessoas', label: 'Pessoas', icon: '👋' },
  3: { id: 'natureza', label: 'Natureza', icon: '🐶' },
  4: { id: 'comida', label: 'Comida', icon: '🍎' },
  5: { id: 'lugares', label: 'Lugares e tempo', icon: '🌍' },
  6: { id: 'atividades', label: 'Atividades', icon: '⚽' },
  7: { id: 'objetos', label: 'Objetos', icon: '💡' },
  8: { id: 'simbolos', label: 'Símbolos', icon: '✅' },
  9: { id: 'bandeiras', label: 'Bandeiras', icon: '🏁' },
};

// Primeira aba: os mais úteis para recados e tarefas da casa.
const CASA = `☀️ 🌤️ 🌧️ ⛈️ ❄️ 🌈 ❤️ ⭐ ✨ 🎉 🎂 🎁 ✅ ❗ ⚠️ 📌 📅 ⏰ 🔔 💬 📞 🛒 🍽️ 🍳 🥗 🍎 🥛 🍞 ☕ 🧹 🧺 🧽 🗑️ 🛏️ 🚿 🧼
👶 🍼 🧸 🐶 🐱 🌱 🌻 💊 🏥 🦷 🏫 📚 ✏️ 🎒 🚗 🚌 🏠 🔑 💡 💰 😀 😊 😍 😴 🙏 👍 👏 💪 🥳 😂`.split(/\s+/);

const strip = (s) => s.replace(/️/g, '');
const plain = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const data = JSON.parse(await readFile(path.join(root, 'node_modules/emojibase-data/pt/data.json'), 'utf8'));
const candidates = data.filter((e) => GROUPS[e.group] && e.version <= MAX_VERSION).sort((a, b) => a.order - b.order);

// Servidor só para a página de teste carregar a fonte.
const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/') {
      res.setHeader('content-type', 'text/html');
      return res.end('<!doctype html><link rel="stylesheet" href="/node_modules/@fontsource-variable/noto-emoji/wght.css"><body></body>');
    }
    const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(path.join(root, 'node_modules/@fontsource-variable/noto-emoji'))) throw new Error('fora');
    res.setHeader('content-type', file.endsWith('.css') ? 'text/css' : 'font/woff2');
    res.end(await readFile(file));
  } catch {
    res.statusCode = 404;
    res.end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
const ok = await page.evaluate(async (texts) => {
  await document.fonts.load("100px 'Noto Emoji Variable'", texts.join(''));
  await document.fonts.ready;
  const width = (t) => {
    const s = document.createElement('span');
    s.style.cssText = "font-family:'Noto Emoji Variable';font-size:100px;white-space:nowrap;position:absolute";
    s.textContent = t;
    document.body.append(s);
    const w = s.getBoundingClientRect().width;
    s.remove();
    return w;
  };
  const ref = width('😀');
  return texts.map((t) => Math.abs(width(t) - ref) < 0.5);
}, candidates.map((e) => strip(e.emoji)));
await browser.close();
server.close();

const drawn = candidates.filter((_, i) => ok[i]);
const left = candidates.filter((_, i) => !ok[i]).map((e) => e.emoji);
const item = (e) => {
  const label = e.label;
  const words = new Set(plain(label).split(' '));
  const extra = [...new Set((e.tags ?? []).flatMap((t) => plain(t).split(' ')))].filter((w) => w && !words.has(w)).join(' ');
  return extra ? [e.emoji, label, extra] : [e.emoji, label];
};
const byEmoji = new Map(drawn.map((e) => [strip(e.emoji), e]));
const casa = CASA.map((c) => byEmoji.get(strip(c))).filter(Boolean);
const missing = CASA.filter((c) => !byEmoji.has(strip(c)));
if (missing.length) throw new Error(`Emojis da aba Casa que a tela não desenha: ${missing.join(' ')}`);

const groups = [{ id: 'casa', label: 'Casa', icon: '🏠', items: casa.map(item) }];
for (const [g, info] of Object.entries(GROUPS)) {
  groups.push({ ...info, items: drawn.filter((e) => String(e.group) === g).map(item) });
}
// Um emoji por linha: diferenças pequenas quando a lista muda.
const lines = groups.map(
  (g) => `    { "id": ${JSON.stringify(g.id)}, "label": ${JSON.stringify(g.label)}, "icon": ${JSON.stringify(g.icon)}, "items": [\n${g.items.map((i) => `      ${JSON.stringify(i)}`).join(',\n')}\n    ] }`,
);
const out = `{\n  "fonte": "emojibase-data (pt) ${JSON.parse(await readFile(path.join(root, 'node_modules/emojibase-data/package.json'), 'utf8')).version}, até a versão ${MAX_VERSION} do Unicode Emoji, só o que a Noto Emoji desenha",\n  "groups": [\n${lines.join(',\n')}\n  ]\n}\n`;
await writeFile(path.join(root, 'src/data/emojis.json'), out);
console.log(`${drawn.length} emojis em ${groups.length} abas (${casa.length} na aba Casa); fora: ${left.length} (${left.join(' ')})`);

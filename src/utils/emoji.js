// Emojis nos textos (botão "Pôr emoji"): regras puras, testadas em tests/unit/emoji.test.js.
// A lista vem de src/data/emojis.json (gerada por `npm run emojis`).

import { normalizeText } from './id.js';

/**
 * Na tela e-ink: tira o "pedido de emoji colorido" (U+FE0F) que o teclado do celular põe
 * depois de muitos emojis (❤️, ☀️). Com ele, o navegador desenha com a fonte colorida do
 * sistema, que vira borrão no preto e branco; sem ele, usa a fonte preto e branco Noto Emoji.
 */
export const monoEmoji = (text) => (typeof text === 'string' && text.includes('️') ? text.replace(/️/g, '') : text);

/** Corta o texto em `max` caracteres sem partir um emoji ao meio. */
export function clip(text, max) {
  const t = String(text ?? '');
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  // Metade de um emoji (par de substitutos do UTF-16): sai inteiro.
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/**
 * Põe `text` no lugar do cursor (ou da seleção) de um campo. Devolve o valor novo e onde o
 * cursor fica, ou null se passar do limite do campo.
 */
export function insertText(value, start, end, text, max = Infinity) {
  const v = String(value ?? '');
  const pos = (n, fallback) => (Number.isInteger(n) ? Math.max(0, Math.min(v.length, n)) : fallback);
  const a = pos(start, v.length);
  const b = Math.max(a, pos(end, a));
  const next = v.slice(0, a) + text + v.slice(b);
  if (next.length > max) return null;
  return { value: next, caret: a + text.length };
}

/** Emojis usados por último (o mais novo primeiro, sem repetir). */
export const pushRecent = (list, emoji, max = 24) => [emoji, ...(Array.isArray(list) ? list : []).filter((e) => e !== emoji)].slice(0, max);

/** Prepara a lista do JSON para a busca: { id, label, icon, items: [{ e, label, hay }] }. */
export function prepareEmojis(json) {
  return (json?.groups ?? []).map((g) => ({
    id: g.id,
    label: g.label,
    icon: g.icon,
    items: g.items.map(([e, label, extra]) => ({ e, label, hay: normalizeText(extra ? `${label} ${extra}` : label), name: normalizeText(label) })),
  }));
}

/**
 * Busca em português, sem acento: todas as palavras precisam aparecer. Primeiro os que têm a
 * palavra no nome, depois os que só têm nas palavras-chave. A aba "Casa" repete emojis das
 * outras e fica de fora.
 */
export function searchEmojis(groups, query, limit = 120) {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const seen = new Set();
  const inName = [];
  const inTags = [];
  for (const g of groups) {
    if (g.id === 'casa') continue;
    for (const it of g.items) {
      if (seen.has(it.e) || !words.every((w) => it.hay.includes(w))) continue;
      seen.add(it.e);
      (words.every((w) => it.name.includes(w)) ? inName : inTags).push(it);
    }
  }
  return [...inName, ...inTags].slice(0, limit);
}

/** Emojis recentes guardados no aparelho, com o nome de cada um (os que não existem mais saem). */
export function recentItems(groups, recent) {
  const byEmoji = new Map();
  for (const g of groups) for (const it of g.items) if (!byEmoji.has(it.e)) byEmoji.set(it.e, it);
  return (Array.isArray(recent) ? recent : []).map((e) => byEmoji.get(e)).filter(Boolean);
}

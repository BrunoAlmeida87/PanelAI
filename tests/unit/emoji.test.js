import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { clip, insertText, monoEmoji, prepareEmojis, pushRecent, recentItems, searchEmojis } from '../../src/utils/emoji.js';
import { newNote, noteName } from '../../src/models/notes.js';

const json = JSON.parse(readFileSync(new URL('../../src/data/emojis.json', import.meta.url), 'utf8'));
const groups = prepareEmojis(json);

describe('emojis: pôr no texto', () => {
  it('entra no lugar do cursor (ou da seleção) e o cursor fica depois dele', () => {
    expect(insertText('Bom dia', 3, 3, ' ☀️', 50)).toEqual({ value: 'Bom ☀️ dia', caret: 6 });
    expect(insertText('Bom dia', 4, 7, '🎉', 50)).toEqual({ value: 'Bom 🎉', caret: 6 });
    // Sem cursor conhecido: no fim.
    expect(insertText('Oi', undefined, undefined, '👋')).toEqual({ value: 'Oi👋', caret: 4 });
    expect(insertText(null, 5, 9, '🍎')).toEqual({ value: '🍎', caret: 2 });
  });

  it('não passa do limite do campo', () => {
    expect(insertText('abcd', 4, 4, '😀', 5)).toBeNull();
    expect(insertText('abc', 3, 3, '😀', 5)).toEqual({ value: 'abc😀', caret: 5 });
    // Trocando uma seleção, conta o que sai.
    expect(insertText('abcde', 0, 2, '😀', 5)).toEqual({ value: '😀cde', caret: 2 });
  });

  it('corta textos sem partir um emoji ao meio', () => {
    expect(clip('ab😀', 3)).toBe('ab');
    expect(clip('ab😀', 4)).toBe('ab😀');
    expect(clip('abc', 2)).toBe('ab');
    const n = newNote({ title: `${'a'.repeat(39)}😀` }, {}, new Date(), 'r');
    expect(n.title).toBe('a'.repeat(39));
    expect(noteName({ text: `${'b'.repeat(38)}🎂🎂🎂` })).toBe(`${'b'.repeat(38)}…`);
  });

  it('na tela e-ink, sai o pedido de cor (U+FE0F), o resto fica igual', () => {
    expect(monoEmoji('Bom dia ☀️ ❤️!')).toBe('Bom dia ☀ ❤!');
    expect(monoEmoji('sem emoji')).toBe('sem emoji');
    expect(monoEmoji('👨‍👩‍👧')).toBe('👨‍👩‍👧');
    expect(monoEmoji(undefined)).toBeUndefined();
  });

  it('recentes: o último primeiro, sem repetir, até 24', () => {
    expect(pushRecent(['🍎', '☀️'], '☀️')).toEqual(['☀️', '🍎']);
    expect(pushRecent(null, '🍎')).toEqual(['🍎']);
    const many = Array.from({ length: 30 }, (_, i) => String(i));
    expect(pushRecent(many, 'x')).toHaveLength(24);
    expect(recentItems(groups, ['🎂', 'não é emoji']).map((i) => i.e)).toEqual(['🎂']);
  });
});

describe('emojis: lista e busca', () => {
  it('lista com abas, nomes em português e sem repetir dentro da aba', () => {
    expect(groups[0].id).toBe('casa');
    expect(groups.map((g) => g.id)).toEqual(['casa', 'carinhas', 'pessoas', 'natureza', 'comida', 'lugares', 'atividades', 'objetos', 'simbolos', 'bandeiras']);
    for (const g of groups) {
      expect(g.items.length, g.id).toBeGreaterThan(10);
      expect(new Set(g.items.map((i) => i.e)).size, g.id).toBe(g.items.length);
    }
    const all = groups.flatMap((g) => g.items);
    expect(all.find((i) => i.e === '🎂').label).toBe('bolo de aniversário');
    // O que a tela não desenha fica de fora (ver scripts/emojis.mjs).
    expect(all.some((i) => i.e === '👪')).toBe(false);
  });

  it('busca sem acento, por nome ou palavra-chave, nome primeiro', () => {
    const bolo = searchEmojis(groups, 'bolo');
    expect(bolo.map((i) => i.e)).toContain('🎂');
    expect(bolo[0].name).toContain('bolo');
    expect(searchEmojis(groups, 'CORACAO').length).toBeGreaterThan(5);
    expect(searchEmojis(groups, 'coração vermelho').map((i) => i.e)).toContain('❤️');
    expect(searchEmojis(groups, 'chuva').map((i) => i.e)).toContain('🌧️');
    expect(searchEmojis(groups, '   ')).toEqual([]);
    expect(searchEmojis(groups, 'zzzz-nada')).toEqual([]);
    // A aba "Casa" repete emojis das outras: não aparecem duas vezes.
    const sol = searchEmojis(groups, 'sol').map((i) => i.e);
    expect(new Set(sol).size).toBe(sol.length);
  });
});

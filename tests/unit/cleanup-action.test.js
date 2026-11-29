import { describe, expect, it } from 'vitest';
import { getState, setState, setWriter } from '../../src/storage/store.js';
import { clearOldData } from '../../src/storage/actions.js';
import { emptyWeek } from '../../src/services/demand.js';

describe('botão "Apagar receitas e estoque antigo"', () => {
  it('converte as refeições de receita e apaga só os dados antigos', async () => {
    const written = [];
    setWriter(async (ops) => {
      written.push(...ops);
    });
    const week = emptyWeek('2026-11-23');
    week.meals['2026-11-23'].almoco = [
      { id: 'e1', kind: 'recipe', recipeId: 'r1', servings: 2 },
      { id: 'e2', kind: 'text', text: 'Sopa' },
    ];
    const item = { id: 'item_1', name: 'Detergente', group: 'limpeza', inStock: true, toBuy: false, boughtAt: null };
    setState({
      weeks: { '2026-11-23': week },
      recipes: { r1: { id: 'r1', name: 'Strogonoff', protein: 'frango', composition: ['proteina'] } },
      marmitas: {},
      ingredients: { sal: { id: 'sal', name: 'Sal' } },
      pantry: { sal: { ingredientId: 'sal', qty: 1 } },
      movements: [{ id: 'm1' }],
      purchases: [],
      items: { [item.id]: item },
      events: { ev: { id: 'ev', title: 'Pediatra', date: '2026-12-03' } },
    });
    await clearOldData();
    const s = getState();
    expect(s.weeks['2026-11-23'].meals['2026-11-23'].almoco).toEqual([
      { id: 'e1', kind: 'text', text: 'Strogonoff', composition: ['proteina'], protein: 'frango' },
      { id: 'e2', kind: 'text', text: 'Sopa' },
    ]);
    expect([s.recipes, s.ingredients, s.pantry, s.movements]).toEqual([{}, {}, {}, []]);
    // O que é novo ou de outras abas não muda.
    expect(s.items[item.id]).toEqual(item);
    expect(s.events.ev.title).toBe('Pediatra');
    // Gravou a semana convertida e limpou só as coleções antigas.
    expect(written.filter((o) => o.type === 'clear').map((o) => o.store).sort()).toEqual(['ingredients', 'marmitas', 'movements', 'pantry', 'purchases', 'recipes']);
    expect(written.find((o) => o.store === 'weeks')?.value.id).toBe('2026-11-23');
    expect(written.some((o) => ['items', 'events', 'tasks', 'children'].includes(o.store))).toBe(false);
  });
});

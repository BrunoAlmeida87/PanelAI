import { describe, expect, it } from 'vitest';
import { entryToText, hasOldData, weeksWithoutRecipes } from '../../src/services/cleanup.js';

const recipes = { r1: { id: 'r1', name: 'Strogonoff de frango', protein: 'frango', composition: ['proteina', 'carboidrato'] } };
const marmitas = { m1: { id: 'm1', recipeId: 'r1' } };

describe('limpeza dos dados antigos', () => {
  it('refeição de receita vira escrita à mão com o nome e as categorias', () => {
    expect(entryToText({ id: 'e1', kind: 'recipe', recipeId: 'r1', servings: 4, done: true, note: 'sem pimenta' }, recipes)).toEqual({
      id: 'e1',
      kind: 'text',
      text: 'Strogonoff de frango',
      composition: ['proteina', 'carboidrato'],
      protein: 'frango',
      note: 'sem pimenta',
    });
    expect(entryToText({ id: 'e2', kind: 'marmita', marmitaId: 'm1' }, recipes, marmitas)).toMatchObject({ kind: 'text', text: 'Strogonoff de frango (marmita)' });
    expect(entryToText({ id: 'e3', kind: 'recipe', recipeId: 'sumiu' }, recipes)).toEqual({ id: 'e3', kind: 'text', text: 'Receita' });
    const out = { id: 'e4', kind: 'out', text: 'Pizza' };
    expect(entryToText(out, recipes)).toBe(out);
  });

  it('só devolve as semanas que mudam', () => {
    const weeks = {
      a: { id: 'a', meals: { '2026-11-23': { almoco: [{ id: 'e1', kind: 'recipe', recipeId: 'r1' }], jantar: [] } } },
      b: { id: 'b', meals: { '2026-11-30': { almoco: [{ id: 'e2', kind: 'text', text: 'Sopa' }] } } },
    };
    const changed = weeksWithoutRecipes(weeks, recipes);
    expect(Object.keys(changed)).toEqual(['a']);
    expect(changed.a.meals['2026-11-23'].almoco[0]).toMatchObject({ kind: 'text', text: 'Strogonoff de frango' });
    expect(changed.a.meals['2026-11-23'].jantar).toEqual([]);
  });

  it('sabe se ainda há dados antigos', () => {
    expect(hasOldData({ recipes: {}, marmitas: {}, ingredients: {}, pantry: {}, movements: [] })).toBe(false);
    expect(hasOldData({ recipes: recipes })).toBe(true);
    expect(hasOldData({ movements: [{}] })).toBe(true);
  });
});

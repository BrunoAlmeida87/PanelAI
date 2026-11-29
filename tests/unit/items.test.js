import { describe, expect, it } from 'vitest';
import {
  ITEM_GROUPS,
  addToBuy,
  addToStock,
  clearBought,
  emptyStock,
  findItemByName,
  markBought,
  normalizeItem,
  removeFrom,
  runOut,
  shoppingBoard,
  shoppingText,
  stockBoard,
  toBuyCount,
  unmarkBought,
} from '../../src/models/items.js';

const actor = { name: 'Bruno' };
const NOW = new Date(2026, 10, 28, 10);
const map = (...list) => Object.fromEntries(list.map((i) => [i.id, i]));

describe('itens da casa (estoque e compras)', () => {
  it('grupos: comida, limpeza e higiene', () => {
    expect(ITEM_GROUPS.map((g) => g.label)).toEqual(['Proteínas', 'Carboidratos', 'Leguminosas', 'Legumes e verduras', 'Frutas', 'Massas', 'Limpeza', 'Higiene', 'Outros']);
    expect(normalizeItem({ name: '  Sabão  em pó ', group: 'xyz' })).toMatchObject({ name: 'Sabão em pó', group: 'outros', inStock: false, toBuy: false, boughtAt: null });
  });

  it('pôr no estoque: cria, reaproveita o nome (sem acento/maiúscula) e ignora vazio', () => {
    const r = addToStock({}, { name: 'Feijão', group: 'leguminosa' }, actor, NOW);
    expect(r).toMatchObject({ created: true, already: false, item: { name: 'Feijão', group: 'leguminosa', inStock: true, toBuy: false } });
    const items = map(r.item);
    expect(addToStock(items, { name: 'feijao', group: 'outros' }, actor, NOW)).toMatchObject({ already: true });
    expect(findItemByName(items, 'FEIJÃO').id).toBe(r.item.id);
    expect(addToStock(items, { name: '   ' }, actor, NOW)).toBeNull();
  });

  it('acabou → lista de compras; comprei → volta ao estoque (riscado até limpar)', () => {
    const { item } = addToStock({}, { name: 'Detergente', group: 'limpeza' }, actor, NOW);
    const out = runOut(item, actor, NOW);
    expect(out).toMatchObject({ inStock: false, toBuy: true });
    expect(stockBoard(map(out)).find((g) => g.id === 'limpeza').items).toEqual([]);
    expect(shoppingBoard(map(out))[0]).toMatchObject({ id: 'limpeza', items: [{ name: 'Detergente', toBuy: true }] });
    const bought = markBought(out, actor, NOW);
    expect(bought).toMatchObject({ inStock: true, toBuy: false, boughtAt: NOW.toISOString() });
    expect(stockBoard(map(bought)).find((g) => g.id === 'limpeza').items).toHaveLength(1);
    expect(shoppingBoard(map(bought))[0].items[0]).toMatchObject({ toBuy: false });
    expect(unmarkBought(bought, actor, NOW)).toMatchObject({ inStock: false, toBuy: true, boughtAt: null });
    const cleared = clearBought(map(bought), actor, NOW);
    expect(cleared).toHaveLength(1);
    expect(shoppingBoard(map(cleared[0]))).toEqual([]);
  });

  it('escrever na lista um item que já existe reaproveita; tirar de tudo apaga', () => {
    const { item } = addToStock({}, { name: 'Arroz', group: 'carboidrato' }, actor, NOW);
    const r = addToBuy(map(item), { name: 'arroz' }, actor, NOW);
    expect(r).toMatchObject({ created: false, item: { id: item.id, toBuy: true, inStock: true, group: 'carboidrato' } });
    expect(removeFrom(r.item, 'buy', actor, NOW)).toMatchObject({ toBuy: false, inStock: true });
    expect(removeFrom(item, 'stock', actor, NOW)).toBeNull();
    expect(addToBuy({}, { name: 'Papel higiênico', group: 'higiene' }, actor, NOW).item).toMatchObject({ toBuy: true, inStock: false });
  });

  it('zerar estoque: apaga o que só estava no estoque e mantém a lista de compras', () => {
    const a = addToStock({}, { name: 'Ovos', group: 'proteina' }, actor, NOW).item;
    const b = { ...addToStock({}, { name: 'Leite', group: 'outros' }, actor, NOW).item, toBuy: true };
    const c = addToBuy({}, { name: 'Sabonete', group: 'higiene' }, actor, NOW).item;
    // Comprado e ainda riscado na lista: sai do estoque, mas continua riscado na lista.
    const d = markBought(addToBuy({}, { name: 'Pão', group: 'outros' }, actor, NOW).item, actor, NOW);
    const r = emptyStock(map(a, b, c, d), actor, NOW);
    expect(r.remove).toEqual([a.id]);
    expect(r.update).toHaveLength(2);
    expect(r.update[0]).toMatchObject({ id: b.id, inStock: false, toBuy: true });
    expect(r.update[1]).toMatchObject({ id: d.id, inStock: false, boughtAt: NOW.toISOString() });
    const after = map(b, c, ...r.update);
    expect(shoppingBoard(after).flatMap((g) => g.items.map((i) => i.name)).sort()).toEqual(['Leite', 'Pão', 'Sabonete']);
  });

  it('ordem, contagem e texto para o WhatsApp', () => {
    const x = addToBuy({}, { name: 'Tomate', group: 'vegetal' }, actor, NOW).item;
    const y = addToBuy({}, { name: 'Alface', group: 'vegetal' }, actor, NOW).item;
    const z = markBought(addToBuy({}, { name: 'Cebola', group: 'vegetal' }, actor, NOW).item, actor, NOW);
    const items = map(x, y, z);
    expect(shoppingBoard(items)[0].items.map((i) => i.name)).toEqual(['Alface', 'Tomate', 'Cebola']);
    expect(toBuyCount(items)).toBe(2);
    expect(shoppingText(items)).toBe('*Lista de compras*\n\n*Legumes e verduras*\n☐ Alface\n☐ Tomate');
  });
});

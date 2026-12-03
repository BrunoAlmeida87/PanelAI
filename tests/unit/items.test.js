import { describe, expect, it } from 'vitest';
import {
  ITEM_GROUPS,
  addItemGroup,
  addToBuy,
  addToStock,
  clearBought,
  emptyStock,
  findItemByName,
  itemGroups,
  markBought,
  normalizeItem,
  removeFrom,
  removeItemGroup,
  renameItemGroup,
  restoreItemGroup,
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

  it('grupos criados pela casa: ficam antes de Outros e valem no estoque e nas compras', () => {
    const r = addItemGroup([], '  Pet   shop ');
    expect(r.group).toMatchObject({ label: 'Pet shop' });
    expect(r.group.id).toMatch(/^c-[a-z0-9]+$/);
    const groups = itemGroups(r.list);
    expect(groups.map((g) => g.label).slice(-3)).toEqual(['Higiene', 'Pet shop', 'Outros']);
    expect(groups.find((g) => g.id === r.group.id).custom).toBe(true);
    // Nome vazio ou repetido (sem ligar para acento/maiúscula, também os fixos) não cria.
    expect(addItemGroup(r.list, '   ').error).toBeTruthy();
    expect(addItemGroup(r.list, 'PET SHOP').error).toMatch('Pet shop');
    expect(addItemGroup(r.list, 'higiene').error).toMatch('Higiene');
    // Cor diferente para cada grupo novo.
    const r2 = addItemGroup(r.list, 'Bebidas');
    expect(r2.group.color).not.toBe(r.group.color);

    const racao = { id: 'a', name: 'Ração', group: r.group.id, inStock: true, toBuy: false, boughtAt: null };
    const areia = { id: 'b', name: 'Areia', group: r.group.id, inStock: false, toBuy: true, boughtAt: null };
    const items = map(racao, areia);
    expect(stockBoard(items, groups).find((g) => g.id === r.group.id).items.map((i) => i.name)).toEqual(['Ração']);
    expect(shoppingText(items, groups)).toBe('*Lista de compras*\n\n*Pet shop*\n☐ Areia');
    // Sem o grupo (apagado em outro aparelho), o item aparece em Outros.
    expect(normalizeItem(racao, itemGroups([])).group).toBe('outros');
  });

  it('mudar o nome e apagar um grupo da casa (itens vão para Outros)', () => {
    const { list, group } = addItemGroup([], 'Bebê');
    const other = addItemGroup(list, 'Bebidas');
    expect(renameItemGroup(other.list, group.id, 'Bebidas').error).toBeTruthy();
    expect(renameItemGroup(other.list, group.id, 'bebê').list[0].label).toBe('bebê');
    expect(renameItemGroup(other.list, group.id, 'Fraldas').list.map((c) => c.label)).toEqual(['Fraldas', 'Bebidas']);

    const items = map({ id: 'f', name: 'Fralda', group: group.id, inStock: true }, { id: 's', name: 'Sabão', group: 'limpeza', inStock: true });
    const r = removeItemGroup(other.list, items, group.id, actor, NOW);
    expect(r.list.map((c) => c.label)).toEqual(['Bebidas']);
    expect(r.moved).toHaveLength(1);
    expect(r.moved[0]).toMatchObject({ id: 'f', group: 'outros', updatedBy: 'Bruno' });
  });

  it('apagar grupo leva junto os ingredientes antigos da categoria (backup continua válido)', () => {
    const { list, group } = addItemGroup([], 'Pet');
    const ingredients = { racao: { id: 'racao', name: 'Ração', category: group.id }, arroz: { id: 'arroz', name: 'Arroz', category: 'graos' } };
    const r = removeItemGroup(list, {}, group.id, actor, NOW, ingredients);
    expect(r.movedIngredients).toEqual([{ id: 'racao', name: 'Ração', category: 'outros' }]);
  });

  it('desfazer o apagar devolve só o grupo apagado, no mesmo lugar, sem perder os criados depois', () => {
    const a = addItemGroup([], 'Pet');
    const b = addItemGroup(a.list, 'Bebidas');
    const r = removeItemGroup(b.list, {}, a.group.id, actor, NOW);
    const later = addItemGroup(r.list, 'Bebê').list;
    expect(restoreItemGroup(later, r.removed).map((c) => c.label)).toEqual(['Pet', 'Bebidas', 'Bebê']);
    // Já voltou (ou outro grupo pegou o mesmo nome): não repete.
    expect(restoreItemGroup(restoreItemGroup(later, r.removed), r.removed)).toHaveLength(3);
    expect(restoreItemGroup(addItemGroup(r.list, 'pet').list, r.removed).map((c) => c.label)).toEqual(['Bebidas', 'pet']);
  });
});

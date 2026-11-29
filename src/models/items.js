// Itens da casa: o que tem em casa (Estoque) e o que falta comprar (Compras), sem
// quantidades nem unidades — só o nome, num grupo. Um item só, que anda entre os dois:
//   - "Acabou" no estoque → sai do estoque e entra na lista de compras;
//   - "Comprei" na lista → volta para o estoque (e fica riscado na lista até "Limpar comprados").
// Funções puras, testadas em tests/unit/items.test.js; ações em src/storage/itemActions.js.
//
// Formato guardado (coleção `items`):
//   { id, name, group, inStock: bool, toBuy: bool, boughtAt: ISO | null,
//     createdAt, updatedAt, updatedBy }
// Item que não está nem no estoque nem na lista (nem riscado como comprado) é apagado.

import { normalizeText, uid } from '../utils/id.js';

/** Grupos do estoque e da lista de compras, na ordem em que aparecem. */
export const ITEM_GROUPS = [
  { id: 'proteina', label: 'Proteínas', color: '#C98B80' },
  { id: 'carboidrato', label: 'Carboidratos', color: '#D9B76E' },
  { id: 'leguminosa', label: 'Leguminosas', color: '#B59A6A' },
  // Mesmo id da composição das refeições ("Legumes e verduras").
  { id: 'vegetal', label: 'Legumes e verduras', color: '#7FA27A' },
  { id: 'fruta', label: 'Frutas', color: '#E09A62' },
  { id: 'massa', label: 'Massas', color: '#9C8CB5' },
  { id: 'limpeza', label: 'Limpeza', color: '#7FAFA6' },
  { id: 'higiene', label: 'Higiene', color: '#B9A0B8' },
  { id: 'outros', label: 'Outros', color: '#A3A6A2' },
];
export const ITEM_GROUP_IDS = ITEM_GROUPS.map((g) => g.id);
export const itemGroupLabel = (id) => ITEM_GROUPS.find((g) => g.id === id)?.label ?? 'Outros';
export const MAX_NAME = 60;

/** Nome limpo (espaços sobrando somem); vazio = null. */
export function cleanItemName(name) {
  const t = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  return t || null;
}

/** Registro num formato seguro. */
export function normalizeItem(i) {
  return {
    ...i,
    name: cleanItemName(i?.name) ?? 'Item',
    group: ITEM_GROUP_IDS.includes(i?.group) ? i.group : 'outros',
    inStock: !!i?.inStock,
    toBuy: !!i?.toBuy,
    boughtAt: typeof i?.boughtAt === 'string' && i.boughtAt ? i.boughtAt : null,
  };
}

/** Item com o mesmo nome (sem ligar para acento e maiúscula). */
export function findItemByName(items, name) {
  const key = normalizeText(cleanItemName(name) ?? '');
  if (!key) return null;
  return Object.values(items ?? {}).find((i) => normalizeText(i.name) === key) ?? null;
}

const stamp = (item, actor, now) => ({ ...item, updatedAt: now.toISOString(), updatedBy: actor?.name ?? '' });

function newItem(name, group, actor, now) {
  return stamp({ id: uid('item'), name, group: ITEM_GROUP_IDS.includes(group) ? group : 'outros', inStock: false, toBuy: false, boughtAt: null, createdAt: now.toISOString() }, actor, now);
}

/**
 * Coloca um item no estoque (cria se não existe; o nome repetido reaproveita o item).
 * Devolve { item, created, already } ou null se o nome está vazio.
 */
export function addToStock(items, { name, group }, actor, now = new Date()) {
  const clean = cleanItemName(name);
  if (!clean) return null;
  const found = findItemByName(items, clean);
  if (found?.inStock) return { item: found, created: false, already: true };
  const base = found ?? newItem(clean, group, actor, now);
  // Escrito no estoque: deixa de estar "para comprar".
  return { item: stamp({ ...base, inStock: true, toBuy: false }, actor, now), created: !found, already: false };
}

/** Coloca um item na lista de compras. Devolve { item, created, already } ou null. */
export function addToBuy(items, { name, group }, actor, now = new Date()) {
  const clean = cleanItemName(name);
  if (!clean) return null;
  const found = findItemByName(items, clean);
  if (found?.toBuy) return { item: found, created: false, already: true };
  const base = found ?? newItem(clean, group, actor, now);
  return { item: stamp({ ...base, toBuy: true, boughtAt: null }, actor, now), created: !found, already: false };
}

/** "Acabou": sai do estoque e vai para a lista de compras. */
export const runOut = (item, actor, now = new Date()) => stamp({ ...item, inStock: false, toBuy: true, boughtAt: null }, actor, now);

/** "Comprei": sai da lista (fica riscado até limpar) e volta para o estoque. */
export const markBought = (item, actor, now = new Date()) => stamp({ ...item, toBuy: false, inStock: true, boughtAt: now.toISOString() }, actor, now);

/** Desmarcar "comprei" (toque por engano): volta a faltar e sai do estoque. */
export const unmarkBought = (item, actor, now = new Date()) => stamp({ ...item, toBuy: true, inStock: false, boughtAt: null }, actor, now);

/**
 * Tira o item do estoque (x) ou da lista (x). Devolve o item atualizado ou null se ele
 * não está em mais nenhum lugar (deve ser apagado).
 */
export function removeFrom(item, where, actor, now = new Date()) {
  const next = where === 'stock' ? { ...item, inStock: false } : { ...item, toBuy: false, boughtAt: null };
  return next.inStock || next.toBuy || next.boughtAt ? stamp(next, actor, now) : null;
}

/** "Limpar comprados": tira os riscados da lista (eles continuam no estoque). */
export function clearBought(items, actor, now = new Date()) {
  return Object.values(items ?? {})
    .filter((i) => i.boughtAt)
    .map((i) => stamp({ ...i, boughtAt: null }, actor, now));
}

/** "Zerar estoque": nada no estoque. Devolve { update: itens alterados, remove: ids para apagar }. */
export function emptyStock(items, actor, now = new Date()) {
  const update = [];
  const remove = [];
  for (const i of Object.values(items ?? {})) {
    if (!i.inStock) continue;
    // Na lista (a comprar ou riscado como comprado): sai só do estoque; a lista não muda.
    if (i.toBuy || i.boughtAt) update.push(stamp({ ...i, inStock: false }, actor, now));
    else remove.push(i.id);
  }
  return { update, remove };
}

const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR');

/** Estoque agrupado: [{ ...grupo, items }] na ordem de ITEM_GROUPS (grupos vazios também). */
export function stockBoard(items) {
  const list = Object.values(items ?? {}).map(normalizeItem).filter((i) => i.inStock);
  return ITEM_GROUPS.map((g) => ({ ...g, items: list.filter((i) => i.group === g.id).sort(byName) }));
}

/**
 * Lista de compras agrupada: [{ ...grupo, items }] só com os grupos que têm algo.
 * Em cada grupo, o que falta comprar primeiro; os comprados (riscados) no fim.
 */
export function shoppingBoard(items) {
  const list = Object.values(items ?? {}).map(normalizeItem).filter((i) => i.toBuy || i.boughtAt);
  return ITEM_GROUPS.map((g) => {
    const mine = list.filter((i) => i.group === g.id);
    return { ...g, items: [...mine.filter((i) => i.toBuy).sort(byName), ...mine.filter((i) => !i.toBuy).sort(byName)] };
  }).filter((g) => g.items.length);
}

/** Quantos itens faltam comprar. */
export const toBuyCount = (items) => Object.values(items ?? {}).filter((i) => i.toBuy).length;

/** Texto da lista de compras para mandar no WhatsApp ou copiar. */
export function shoppingText(items) {
  const lines = ['*Lista de compras*'];
  for (const g of shoppingBoard(items)) {
    const missing = g.items.filter((i) => i.toBuy);
    if (!missing.length) continue;
    lines.push('', `*${g.label}*`, ...missing.map((i) => `☐ ${i.name}`));
  }
  return lines.join('\n');
}

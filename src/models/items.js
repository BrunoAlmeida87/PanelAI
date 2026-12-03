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
import { CUSTOM_CATEGORY_COLORS, currentCustomCategories, sanitizeCustomCategories } from './constants.js';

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

// ---------- Grupos criados pela casa ----------
// Ficam em settings.customCategories ([{ id: 'c-…', label, color }]), o mesmo lugar das
// categorias do antigo Mercado do mês: vão para a nuvem e para o backup, e uma categoria
// criada lá volta a aparecer aqui. O store avisa constants.js quando as configurações mudam;
// as funções abaixo usam essa lista quando ninguém passa outra (os testes passam).
export const MAX_GROUP_NAME = 30;

/**
 * Todos os grupos, na ordem da tela: os fixos, os criados pela casa (na ordem em que foram
 * criados) e "Outros" sempre no fim. Os criados têm `custom: true`.
 */
export function itemGroups(custom = currentCustomCategories()) {
  const extra = sanitizeCustomCategories(custom).filter((c) => !ITEM_GROUP_IDS.includes(c.id));
  return [...ITEM_GROUPS.slice(0, -1), ...extra, ITEM_GROUPS[ITEM_GROUPS.length - 1]];
}
export const itemGroupLabel = (id, groups = itemGroups()) => groups.find((g) => g.id === id)?.label ?? 'Outros';
const groupIds = (groups) => groups.map((g) => g.id);

/** Grupo com o mesmo nome (sem ligar para acento e maiúscula), entre todos. */
export function findGroupByName(name, groups = itemGroups()) {
  const key = normalizeText(String(name ?? '').replace(/\s+/g, ' ').trim());
  return key ? (groups.find((g) => normalizeText(g.label) === key) ?? null) : null;
}

/**
 * Cria um grupo. Devolve { list: nova lista de grupos da casa, group } ou { error }.
 * `custom` = settings.customCategories como está.
 */
export function addItemGroup(custom, name) {
  const label = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_GROUP_NAME);
  if (!label) return { error: 'Escreva o nome do grupo.' };
  const same = findGroupByName(label, itemGroups(custom));
  if (same) return { error: `Já existe o grupo ${same.label}.` };
  const list = sanitizeCustomCategories(custom);
  const used = new Set(list.map((c) => c.color));
  const color = CUSTOM_CATEGORY_COLORS.find((c) => !used.has(c)) ?? CUSTOM_CATEGORY_COLORS[list.length % CUSTOM_CATEGORY_COLORS.length];
  // Formato que sanitizeCustomCategories aceita: "c-" + letras minúsculas e números.
  const group = { id: `c-${uid('g').slice(2).toLowerCase().replace(/[^a-z0-9]/g, '')}`.slice(0, 42), label, color };
  return { list: [...list.map(({ id, label: l, color: c }) => ({ id, label: l, color: c })), group], group };
}

/** Muda o nome de um grupo da casa. Devolve { list } ou { error }. */
export function renameItemGroup(custom, id, name) {
  const label = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_GROUP_NAME);
  if (!label) return { error: 'Escreva o nome do grupo.' };
  const same = findGroupByName(label, itemGroups(custom));
  if (same && same.id !== id) return { error: `Já existe o grupo ${same.label}.` };
  const list = sanitizeCustomCategories(custom).map(({ id: i, label: l, color }) => ({ id: i, label: i === id ? label : l, color }));
  return { list };
}

/**
 * Apaga um grupo da casa. Os itens dele vão para "Outros"; os ingredientes antigos (do
 * Mercado do mês) que usavam a mesma categoria também, senão o backup deixaria de ser aceito
 * (validateBackup recusa ingrediente com categoria que não existe).
 * Devolve { list, removed: { group, index } | null, moved: itens alterados, movedIngredients }.
 */
export function removeItemGroup(custom, items, id, actor, now = new Date(), ingredients = {}) {
  const all = sanitizeCustomCategories(custom).map(({ id: i, label, color }) => ({ id: i, label, color }));
  const index = all.findIndex((c) => c.id === id);
  const list = all.filter((c) => c.id !== id);
  const moved = Object.values(items ?? {})
    .filter((i) => i.group === id)
    .map((i) => stamp({ ...i, group: 'outros' }, actor, now));
  const movedIngredients = Object.values(ingredients ?? {})
    .filter((i) => i?.category === id)
    .map((i) => ({ ...i, category: 'outros' }));
  return { list, removed: index === -1 ? null : { group: all[index], index }, moved, movedIngredients };
}

/**
 * "Desfazer" o apagar: devolve só o grupo apagado à lista atual (no mesmo lugar), sem
 * desfazer grupos criados ou renomeados depois (aqui ou em outro aparelho).
 */
export function restoreItemGroup(custom, removed) {
  const list = sanitizeCustomCategories(custom).map(({ id, label, color }) => ({ id, label, color }));
  if (!removed?.group || list.some((c) => c.id === removed.group.id)) return list;
  // Se outro grupo ganhou o mesmo nome nesse meio tempo, não volta (ficaria repetido).
  if (findGroupByName(removed.group.label, itemGroups(list))) return list;
  const at = Math.min(Math.max(removed.index ?? list.length, 0), list.length);
  return [...list.slice(0, at), removed.group, ...list.slice(at)];
}

export const MAX_NAME = 60;

/** Nome limpo (espaços sobrando somem); vazio = null. */
export function cleanItemName(name) {
  const t = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  return t || null;
}

/** Registro num formato seguro. */
export function normalizeItem(i, groups = itemGroups()) {
  return {
    ...i,
    name: cleanItemName(i?.name) ?? 'Item',
    group: groupIds(groups).includes(i?.group) ? i.group : 'outros',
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
  return stamp({ id: uid('item'), name, group: groupIds(itemGroups()).includes(group) ? group : 'outros', inStock: false, toBuy: false, boughtAt: null, createdAt: now.toISOString() }, actor, now);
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

/** Estoque agrupado: [{ ...grupo, items }] na ordem de itemGroups() (grupos vazios também). */
export function stockBoard(items, groups = itemGroups()) {
  const list = Object.values(items ?? {}).map((i) => normalizeItem(i, groups)).filter((i) => i.inStock);
  return groups.map((g) => ({ ...g, items: list.filter((i) => i.group === g.id).sort(byName) }));
}

/**
 * Lista de compras agrupada: [{ ...grupo, items }] só com os grupos que têm algo.
 * Em cada grupo, o que falta comprar primeiro; os comprados (riscados) no fim.
 */
export function shoppingBoard(items, groups = itemGroups()) {
  const list = Object.values(items ?? {}).map((i) => normalizeItem(i, groups)).filter((i) => i.toBuy || i.boughtAt);
  return groups.map((g) => {
    const mine = list.filter((i) => i.group === g.id);
    return { ...g, items: [...mine.filter((i) => i.toBuy).sort(byName), ...mine.filter((i) => !i.toBuy).sort(byName)] };
  }).filter((g) => g.items.length);
}

/** Quantos itens faltam comprar. */
export const toBuyCount = (items) => Object.values(items ?? {}).filter((i) => i.toBuy).length;

/** Texto da lista de compras para mandar no WhatsApp ou copiar. */
export function shoppingText(items, groups = itemGroups()) {
  const lines = ['*Lista de compras*'];
  for (const g of shoppingBoard(items, groups)) {
    const missing = g.items.filter((i) => i.toBuy);
    if (!missing.length) continue;
    lines.push('', `*${g.label}*`, ...missing.map((i) => `☐ ${i.name}`));
  }
  return lines.join('\n');
}

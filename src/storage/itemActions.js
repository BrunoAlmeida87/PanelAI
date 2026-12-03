// Ações dos itens da casa (Estoque e Compras). Regras em src/models/items.js.

import { getState, persist, setState } from './store.js';
import { currentActor } from './actor.js';
import { updateSettings } from './actions.js';
import { saveLayout } from './displayActions.js';
import {
  addItemGroup,
  addToBuy,
  addToStock,
  clearBought,
  emptyStock,
  markBought,
  removeFrom,
  removeItemGroup,
  renameItemGroup,
  restoreItemGroup,
  runOut,
  unmarkBought,
} from '../models/items.js';

function save(list = [], removeIds = []) {
  if (!list.length && !removeIds.length) return;
  setState((s) => {
    const items = { ...s.items };
    for (const i of list) items[i.id] = i;
    for (const id of removeIds) delete items[id];
    return { items };
  });
  persist([...list.map((i) => ({ store: 'items', type: 'put', value: i })), ...removeIds.map((id) => ({ store: 'items', type: 'delete', key: id }))]);
}

const update = (id, fn) => {
  const item = getState().items[id];
  if (!item) return null;
  const next = fn(item, currentActor());
  save([next]);
  return next;
};

/** Escreve no estoque. Devolve { item, created, already } ou null. */
export function stockAdd(name, group) {
  const r = addToStock(getState().items, { name, group }, currentActor());
  if (r && !r.already) save([r.item]);
  return r;
}

/** Escreve na lista de compras. Devolve { item, created, already } ou null. */
export function buyAdd(name, group) {
  const r = addToBuy(getState().items, { name, group }, currentActor());
  if (r && !r.already) save([r.item]);
  return r;
}

/** "Acabou": do estoque para a lista de compras. */
export const itemRanOut = (id) => update(id, runOut);

/** "Comprei" (ou desfazer, com done = false). */
export const itemBought = (id, done = true) => update(id, done ? markBought : unmarkBought);

/** Tira do estoque ('stock') ou da lista ('buy'); apaga se não ficou em lugar nenhum. Devolve o item antes. */
export function itemRemove(id, where) {
  const item = getState().items[id];
  if (!item) return null;
  const next = removeFrom(item, where, currentActor());
  if (next) save([next]);
  else save([], [id]);
  return item;
}

/** Volta um item como estava ("Desfazer"). */
export function itemRestore(item) {
  if (item?.id) save([item]);
}

/** Muda o nome ou o grupo de um item. */
export function itemEdit(id, patch) {
  return update(id, (i, actor) => ({ ...i, ...patch, updatedAt: new Date().toISOString(), updatedBy: actor.name ?? '' }));
}

/** "Limpar comprados" da lista. Devolve quantos. */
export function clearBoughtItems() {
  const list = clearBought(getState().items, currentActor());
  save(list);
  return list.length;
}

/** "Zerar estoque". Devolve os itens como estavam (para "Desfazer"). */
export function emptyStockItems() {
  const before = Object.values(getState().items).filter((i) => i.inStock);
  const { update: list, remove } = emptyStock(getState().items, currentActor());
  save(list, remove);
  return before;
}

/** Desfaz o "Zerar estoque". */
export function restoreItems(list) {
  save(list ?? []);
}

// ---------- Grupos criados pela casa (settings.customCategories) ----------

const customGroups = () => getState().settings?.customCategories ?? [];

/**
 * Cria um grupo no estoque. Devolve { group } ou { error }.
 * Cards "Estoque" do display que escolhem grupos passam a mostrar o novo também
 * (senão ele ficaria escondido na tela sem a pessoa saber).
 */
export function groupAdd(name) {
  const r = addItemGroup(customGroups(), name);
  if (r.error) return r;
  updateSettings({ customCategories: r.list });
  for (const layout of Object.values(getState().displayLayouts ?? {})) {
    let changed = false;
    const cards = (layout.cards ?? []).map((c) => {
      const groups = c.options?.groups;
      if (c.type !== 'stock' || !Array.isArray(groups) || !groups.length || groups.includes(r.group.id)) return c;
      changed = true;
      return { ...c, options: { ...c.options, groups: [...groups, r.group.id] } };
    });
    if (changed) saveLayout({ ...layout, cards });
  }
  return { group: r.group };
}

/** Muda o nome de um grupo criado pela casa. Devolve {} ou { error }. */
export function groupRename(id, name) {
  const r = renameItemGroup(customGroups(), id, name);
  if (r.error) return r;
  updateSettings({ customCategories: r.list });
  return {};
}

/** Apaga um grupo criado pela casa; os itens dele vão para "Outros". Devolve o "Desfazer". */
export function groupRemove(id) {
  const st = getState();
  const { list, removed, moved, movedIngredients } = removeItemGroup(customGroups(), st.items, id, currentActor(), new Date(), st.ingredients);
  const itemsBefore = moved.map((i) => st.items[i.id]);
  const ingredientsBefore = movedIngredients.map((i) => st.ingredients[i.id]);
  updateSettings({ customCategories: list });
  save(moved);
  saveIngredients(movedIngredients);
  return () => {
    updateSettings({ customCategories: restoreItemGroup(customGroups(), removed) });
    // Só volta quem continua em "Outros" (não desfaz uma mudança feita depois).
    const now = getState();
    save(itemsBefore.filter((i) => now.items[i.id]?.group === 'outros'));
    saveIngredients(ingredientsBefore.filter((i) => now.ingredients?.[i.id]?.category === 'outros'));
  };
}

/** Ingredientes antigos (Mercado do mês) com a categoria trocada. */
function saveIngredients(list) {
  if (!list.length) return;
  setState((s) => {
    const ingredients = { ...s.ingredients };
    for (const i of list) ingredients[i.id] = i;
    return { ingredients };
  });
  persist(list.map((i) => ({ store: 'ingredients', type: 'put', value: i })));
}

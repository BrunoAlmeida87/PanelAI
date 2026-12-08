// Ações do usuário: alteram o estado e gravam no IndexedDB.

import { getState, setState, persist, seedOps, applyFullData } from './store.js';
import { weeksWithoutRecipes } from '../services/cleanup.js';
import { emptyWeek } from '../services/demand.js';
import {
  addEntry,
  copyWeekMeals,
  clearMeals,
  duplicateEntry,
  moveEntry,
  newEntry,
  removeEntry,
  updateEntry,
  findEntry,
} from '../services/planning.js';
import { buildBackup } from '../services/backup.js';
import { hiddenItem, mealTagFields, mealTextKey, mergeMealTexts, rememberedItem } from '../services/mealTexts.js';
import { DEFAULT_SETTINGS } from '../models/constants.js';
import { todayISO } from '../utils/dates.js';

// ---------- Semanas ----------

function getWeek(weekId) {
  return getState().weeks[weekId] ?? emptyWeek(weekId);
}

function saveWeek(week) {
  const w = { ...week, updatedAt: new Date().toISOString() };
  setState((s) => ({ weeks: { ...s.weeks, [w.id]: w } }));
  persist([{ store: 'weeks', type: 'put', value: w }]);
  return w;
}

// ---------- Comidas escritas à mão (histórico de sugestões) ----------

function saveMealTexts(next) {
  setState({ mealTexts: next });
  persist([{ store: 'meta', type: 'put', value: { key: 'mealTexts', value: next } }]);
}

/**
 * Guarda no histórico as comidas escritas à mão (para sugerir da próxima vez).
 * Cada item: texto, ou { text, composition?, protein? } (categorias opcionais;
 * sem essas chaves, as categorias já guardadas ficam). `count: false` não soma uso.
 */
function rememberMealTexts(items, { date = todayISO(), count = true } = {}) {
  const s = getState();
  if (s.cloud?.readOnly) return;
  let next = s.mealTexts ?? {};
  let changed = false;
  for (const it of items) {
    const text = typeof it === 'string' ? it : it?.text;
    const tags = typeof it === 'object' && it && ('composition' in it || 'protein' in it) ? it : undefined;
    const k = mealTextKey(text);
    const item = k && rememberedItem(next[k], text, date, tags, { count });
    if (!item) continue;
    next = { ...next, [k]: item };
    changed = true;
  }
  if (changed) saveMealTexts(next);
}

/** Lixeira: tira a comida das sugestões (o que já está no cardápio não muda). */
export function forgetMealText(text) {
  const s = getState();
  const k = mealTextKey(text);
  if (!k) return null;
  const before = s.mealTexts?.[k];
  saveMealTexts({ ...(s.mealTexts ?? {}), [k]: hiddenItem(before, text) });
  return before ?? null;
}

/** Desfaz a lixeira. */
export function restoreMealText(text, before) {
  const s = getState();
  const k = mealTextKey(text);
  const next = { ...(s.mealTexts ?? {}) };
  if (before) next[k] = before;
  else delete next[k];
  saveMealTexts(next);
}

/** Adiciona uma mesma refeição em vários destinos (dia/refeição). */
export function addMeals(weekId, targets, data) {
  let w = getWeek(weekId);
  for (const t of targets) w = addEntry(w, t.date, t.slot, newEntry(data));
  if (data.kind === 'text') rememberMealTexts([data]);
  return saveWeek(w);
}

export function updateMeal(weekId, date, slot, entryId, patch) {
  const w = getWeek(weekId);
  const entry = findEntry(w, entryId)?.entry;
  if (entry?.kind === 'text') {
    if (typeof patch.text === 'string') rememberMealTexts([{ ...mealTagFields(entry), composition: entry.composition ?? [], protein: entry.protein ?? null, text: patch.text }]);
    else if ('composition' in patch || 'protein' in patch) rememberMealTexts([{ text: entry.text, ...patch }], { count: false });
  }
  return saveWeek(updateEntry(w, date, slot, entryId, patch));
}

/** Categorias (opcionais) de uma comida escrita à mão: valem para o equilíbrio da semana. */
export function setMealTags(weekId, date, slot, entryId, tags) {
  const t = mealTagFields(tags);
  return updateMeal(weekId, date, slot, entryId, { composition: t.composition ?? [], protein: t.protein ?? null });
}

/** Remove e devolve a semana anterior para permitir "Desfazer". */
export function removeMeal(weekId, date, slot, entryId) {
  const before = getWeek(weekId);
  saveWeek(removeEntry(before, date, slot, entryId));
  return before;
}

export function restoreWeek(week) {
  return saveWeek(week);
}

export function moveMeal(weekId, entryId, toDate, toSlot) {
  return saveWeek(moveEntry(getWeek(weekId), entryId, toDate, toSlot));
}

export function duplicateMeal(weekId, entryId, targets) {
  return saveWeek(duplicateEntry(getWeek(weekId), entryId, targets));
}

/**
 * Copia uma refeição para outro dia/refeição da mesma semana (arrastar e soltar).
 * Devolve a semana de antes (para "Desfazer"), ou null se não copiou nada.
 */
export function copyMealTo(weekId, entryId, toDate, toSlot) {
  const before = getWeek(weekId);
  const found = findEntry(before, entryId);
  if (!found || (found.date === toDate && found.slot === toSlot)) return null;
  if (found.entry.kind === 'text') rememberMealTexts([found.entry]);
  saveWeek(duplicateEntry(before, entryId, [{ date: toDate, slot: toSlot }]));
  return before;
}

/** Substitui uma refeição por outra(s), na mesma posição. */
export function replaceMeal(weekId, date, slot, entryId, newDataList) {
  let w = getWeek(weekId);
  const list = w.meals[date]?.[slot] ?? [];
  const idx = list.findIndex((e) => e.id === entryId);
  const fresh = newDataList.map((d) => newEntry(d));
  rememberMealTexts(newDataList.filter((d) => d.kind === 'text'));
  const next = idx === -1 ? [...list, ...fresh] : [...list.slice(0, idx), ...fresh, ...list.slice(idx + 1)];
  w = { ...w, meals: { ...w.meals, [date]: { ...w.meals[date], [slot]: next } } };
  return saveWeek(w);
}

export function clearWeekMeals(weekId, onlyDate = null) {
  const before = getWeek(weekId);
  saveWeek(clearMeals(before, onlyDate));
  return before;
}

export function copyFromWeek(sourceId, targetId, merge = false) {
  const s = getState();
  const source = s.weeks[sourceId];
  if (!source) throw new Error('Semana de origem sem refeições.');
  const before = getWeek(targetId);
  const result = copyWeekMeals({ source, sourceId, target: before, targetId, marmitasById: s.marmitas, merge });
  saveWeek(result);
  return before;
}

export function setWeekFavorite(weekId, favorite, name = '') {
  return saveWeek({ ...getWeek(weekId), favorite, favoriteName: favorite ? name : '' });
}

// ---------- Configurações e dados ----------

export function updateSettings(patch) {
  const settings = { ...getState().settings, ...patch };
  setState({ settings });
  persist([{ store: 'meta', type: 'put', value: { key: 'settings', value: settings } }]);
}

export function exportData() {
  return buildBackup(getState());
}

/** Dados reais que ficam ao começar do zero: Montessori, comidas escritas, calendário, imagens e recados do display. */
const montessoriData = (s = getState()) => ({ children: s.children, montessoriLogs: s.montessoriLogs, mealTexts: s.mealTexts, events: s.events, photos: s.photos, notes: s.notes });

export async function importData(data) {
  const s = getState();
  const full = {
    ...data,
    // Backup de versão anterior (sem a aba Montessori): mantém o que já existe.
    children: data.children ?? s.children,
    montessoriLogs: data.montessoriLogs ?? s.montessoriLogs,
    // Calendário (compromissos e aniversários): backup antigo sem ele mantém o que já existe.
    events: data.events ?? s.events,
    // Estoque e compras: backup antigo sem eles mantém os atuais.
    items: data.items ?? s.items,
    // Imagens do display: backup antigo sem elas mantém as atuais.
    photos: data.photos ?? s.photos,
    // Recados: backup antigo sem eles mantém os atuais.
    notes: data.notes ?? s.notes,
    // Comidas escritas: junta as do backup com as que já existem.
    mealTexts: data.mealTexts ? mergeMealTexts(s.mealTexts, data.mealTexts) : s.mealTexts,
    settings: { ...DEFAULT_SETTINGS, ...data.settings },
  };
  // A chave do GitHub não vem de backups: continua a que já estava.
  await persist(seedOps({ ...full, githubToken: s.githubToken, calendars: s.calendars }));
  applyFullData(full);
}

/** Apaga cardápios, estoque, tarefas e histórico, mantendo receitas, catálogo, tarefas salvas, layouts e a aba Montessori. */
export async function startFresh() {
  const s = getState();
  const data = {
    ingredients: s.ingredients,
    recipes: s.recipes,
    pantry: {},
    weeks: {},
    marmitas: {},
    movements: [],
    purchases: [],
    tasks: {},
    taskTemplates: s.taskTemplates,
    displayLayouts: s.displayLayouts,
    ...montessoriData(s),
    settings: s.settings,
  };
  await persist(seedOps({ ...data, githubToken: s.githubToken, calendars: s.calendars }));
  applyFullData(data);
}

/**
 * Apaga as receitas, as marmitas, o catálogo de produtos e o estoque antigo (com quantidades) e o
 * histórico de compras. Antes, as refeições do cardápio que usavam receita viram escritas à mão.
 * Os itens da casa (Estoque e Compras novos), tarefas, calendário e Montessori ficam.
 */
export async function clearOldData() {
  const s = getState();
  const weeks = weeksWithoutRecipes(s.weeks, s.recipes, s.marmitas);
  const ops = [
    ...Object.values(weeks).map((w) => ({ store: 'weeks', type: 'put', value: w })),
    ...['recipes', 'marmitas', 'ingredients', 'pantry', 'movements', 'purchases'].map((store) => ({ store, type: 'clear' })),
  ];
  setState((st) => ({ weeks: { ...st.weeks, ...weeks }, recipes: {}, marmitas: {}, ingredients: {}, pantry: {}, movements: [], purchases: [] }));
  await persist(ops);
  return Object.keys(weeks).length;
}

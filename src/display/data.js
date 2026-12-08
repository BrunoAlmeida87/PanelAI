// Dados do sistema prontos para os cards do display (a partir do estado do app).

import { MEAL_SLOTS } from '../models/constants.js';
import { formatQty } from '../models/units.js';
import { emptyWeek } from '../services/demand.js';
import { prepTasks } from '../services/indicators.js';
import { isBelowMin } from '../services/pantry.js';
import { entryLabel } from '../services/share.js';
import { missingRecurring, overdueTasks, tasksOn, weekSummary } from '../models/tasks.js';
import { addDays, todayISO, weekDates, weekStartOf } from '../utils/dates.js';
import { montessoriToday } from '../data/montessoriLibrary.js';
import { calendarItems } from '../models/calendar.js';
import { shoppingBoard, stockBoard } from '../models/items.js';

/**
 * Tarefas da semana atual e da próxima, incluindo as tarefas fixas que ainda
 * não foram criadas. O display mostra a tarefa fixa de hoje mesmo que ninguém
 * tenha aberto o app hoje (e sem gravar nada: a conta da tela é só leitura).
 * Os ids são os mesmos que o app usa ao criar, então nada aparece em dobro.
 */
function displayTasks(s, today, weekId, now) {
  const stored = Object.values(s.tasks ?? {});
  const planned = missingRecurring({
    templates: Object.values(s.taskTemplates ?? {}),
    dates: [...weekDates(weekId), ...weekDates(addDays(weekId, 7))],
    tasksById: s.tasks ?? {},
    today,
    actor: { name: 'Tarefa fixa' },
    now,
  });
  return planned.length ? [...stored, ...planned] : stored;
}

/**
 * Uma tarefa feita ainda aparece na tela (marcada ✓)?
 * `doneFor`: 'day' = só no dia da tarefa; número de horas (texto ou número) = até
 * esse tempo depois de ticada (`doneAt`). Tarefa antiga sem `doneAt` segue a regra do dia.
 */
export function doneStillVisible(task, now, doneFor = '24') {
  if (task.status !== 'done') return true;
  if (doneFor === 'day' || !task.doneAt) return true;
  const hours = Number(doneFor);
  if (!Number.isFinite(hours) || hours <= 0) return true;
  const at = new Date(task.doneAt).getTime();
  if (!Number.isFinite(at)) return true;
  return now.getTime() - at < hours * 3600e3;
}

/**
 * Compras: item marcado como comprado ainda aparece na tela (✓)?
 * `checkedFor`: horas ('24', '6'…), 'always' (enquanto estiver na lista) ou 'never'.
 * Item marcado antes de existir a hora da compra (`checkedAt`) segue aparecendo.
 */
export function checkedStillVisible(item, now, checkedFor = '24') {
  if (!item.checked) return true;
  if (checkedFor === 'never') return false;
  if (checkedFor === 'always') return true;
  return doneStillVisible({ status: 'done', doneAt: item.checkedAt }, now, checkedFor);
}

/** Opção de comprados de um card antigo: "Mostrar já comprados" ligado = sempre; senão 24 h. */
export const shoppingCheckedFor = (o) => o.checkedFor ?? (o.showChecked ? 'always' : '24');

/**
 * Partes do estado que os cards leem. A tela só recalcula os dados quando uma delas muda
 * (useDisplayData, em DisplayPage.jsx). Card novo que lê outra parte do estado: inclua aqui
 * (o teste "lê só as partes do estado listadas" avisa se faltar).
 */
export const DISPLAY_STATE_KEYS = [
  'weeks',
  'tasks',
  'taskTemplates',
  'recipes',
  'marmitas',
  'pantry',
  'ingredients',
  'settings',
  'children',
  'montessoriLogs',
  'events',
  'externalEvents',
  'items',
  'photos',
  'notes',
];

/**
 * @param now       instante "da tela" (dia de hoje, horas do clima…). Perto de um horário
 *                  agendado, a imagem é feita para ele (ex.: 00:00, para já mostrar o dia novo).
 * @param updatedAt quando a imagem foi realmente gerada ("Atualizado às" do card de data).
 */
export function buildDisplayData(s, now = new Date(), updatedAt = now) {
  const today = todayISO(now);
  const tomorrow = addDays(today, 1);
  const weekId = weekStartOf(today);
  const weekOf = (date) => s.weeks[weekStartOf(date)] ?? emptyWeek(weekStartOf(date));
  const tasks = displayTasks(s, today, weekId, now);
  const ctx = { recipesById: s.recipes, marmitasById: s.marmitas };

  const meals = (date) =>
    MEAL_SLOTS.map((slot) => ({
      slot: slot.id,
      label: slot.label,
      short: slot.short,
      entries: (weekOf(date).meals?.[date]?.[slot.id] ?? []).map((e) => ({
        text: entryLabel(e, ctx),
        servings: e.servings,
        done: !!e.done,
      })),
    }));

  /**
   * Lista de compras (aba Compras): o que falta e os comprados ainda riscados (com a hora da
   * compra, para o ✓ sumir da tela depois do tempo escolhido no card).
   */
  const getShopping = () =>
    shoppingBoard(s.items).flatMap((g) =>
      g.items.map((i) => ({ name: i.name, qty: '', checked: !i.toBuy, checkedAt: i.toBuy ? null : i.boughtAt, category: g.id })),
    );

  /** Estoque (aba Estoque): grupos com itens, na ordem dos grupos; `groups` vazio = todos. */
  const stock = (groups = []) =>
    stockBoard(s.items)
      .filter((g) => g.items.length && (!groups?.length || groups.includes(g.id)))
      .map((g) => ({ id: g.id, label: g.label, items: g.items.map((i) => i.name) }));

  const pantryLow = () =>
    Object.values(s.pantry)
      .filter((p) => isBelowMin(p) || ((Number(p.min) || 0) > 0 && (Number(p.qty) || 0) <= 0))
      .map((p) => ({ name: s.ingredients[p.ingredientId]?.name ?? p.ingredientId, qty: formatQty(Number(p.qty) || 0, p.unit), min: formatQty(Number(p.min) || 0, p.unit) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const marmitas = () =>
    Object.values(s.marmitas)
      .filter((m) => ['planejada', 'preparada', 'armazenada'].includes(m.status))
      .map((m) => ({ name: s.recipes[m.recipeId]?.name ?? 'Marmita', portions: m.portions, status: m.status, storage: m.storage, prepDate: m.prepDate }))
      .sort((a, b) => a.prepDate.localeCompare(b.prepDate));

  const prep = (date) => {
    const wid = weekStartOf(date);
    return prepTasks({ weekId: wid, week: weekOf(date), recipesById: s.recipes, marmitas: Object.values(s.marmitas) }).filter((t) => t.date === date && !t.done);
  };

  const summary = () => {
    const dates = weekDates(weekId);
    const t = weekSummary(tasks, dates);
    const week = weekOf(today);
    let planned = 0;
    for (const d of dates) for (const slot of ['almoco', 'jantar']) if ((week.meals?.[d]?.[slot] ?? []).length) planned++;
    const shop = getShopping();
    return { tasksDone: t.done, tasksTotal: t.total, pending: t.pending, planned, plannedTotal: 14, toBuy: shop.filter((i) => !i.checked).length };
  };

  // Atividades Montessori do dia: calculadas sem gravar (a conta da tela só lê).
  let montessori = null;
  const getMontessori = () => (montessori ??= montessoriToday(s, today));

  return {
    now,
    updatedAt,
    today,
    tomorrow,
    weekId,
    dayOf: (key) => (key === 'tomorrow' ? tomorrow : today),
    meals,
    tasksOn: (date) => tasksOn(tasks, date).filter((t) => t.status !== 'postponed'),
    overdue: () => overdueTasks(tasks, today),
    /** Feitas dentro da janela `doneFor` (horas), de qualquer data — ex.: atrasada de ontem ticada hoje. */
    recentlyDone: (doneFor) =>
      doneFor === 'day'
        ? []
        : tasks
            .filter((t) => !t.deleted && t.status === 'done' && t.doneAt && doneStillVisible(t, now, doneFor))
            .sort((a, b) => (a.doneAt < b.doneAt ? -1 : 1)),
    doneVisible: (t, doneFor) => doneStillVisible(t, now, doneFor),
    pending: () => {
      const list = tasks.filter((t) => !t.deleted && t.status === 'pending');
      const late = overdueTasks(tasks, today).filter((t) => t.status !== 'pending');
      return [...list, ...late].sort((a, b) => a.date.localeCompare(b.date));
    },
    shopping: getShopping,
    /** Item comprado ainda aparece (✓) na tela? Ver checkedStillVisible. */
    boughtVisible: (item, checkedFor) => checkedStillVisible(item, now, checkedFor),
    shoppingFromMenu: s.settings?.shoppingFromMenu !== false,
    stock,
    pantryLow,
    marmitas,
    prep,
    summary,
    montessori: getMontessori,
    /** Imagem enviada em Display → Imagens (card "Imagem"); null se não existe mais. */
    photo: (id) => (id ? (s.photos?.[id] ?? null) : null),
    // Recado do card "Recado" (aba Tarefas → Recados).
    note: (id) => (id ? (s.notes?.[id] ?? null) : null),
    /**
     * Calendário entre `from` e `to` ('AAAA-MM-DD'): { dia: itens } com compromissos, aniversários,
     * tarefas da casa (com as fixas ainda não criadas) e eventos das agendas do Google
     * (s.externalEvents: só na tela gerada pelo GitHub). `include` liga/desliga cada tipo.
     */
    calendar: (from, to, include) =>
      calendarItems({ events: s.events, tasks: s.tasks, templates: s.taskTemplates, external: s.externalEvents ?? [], from, to, today, now, include }),
  };
}

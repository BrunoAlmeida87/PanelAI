// Semana do cardápio: semana vazia e lista das refeições de uma semana.
// (O cálculo de ingredientes das receitas saiu na limpeza da 1.9.)

import { MEAL_SLOT_IDS } from '../models/constants.js';
import { weekDates } from '../utils/dates.js';

export function emptyWeek(weekId) {
  const meals = {};
  for (const d of weekDates(weekId)) {
    meals[d] = {};
    for (const s of MEAL_SLOT_IDS) meals[d][s] = [];
  }
  return {
    id: weekId,
    meals,
    favorite: false,
    favoriteName: '',
    shopping: { checked: {}, overrides: {}, missing: {}, extras: [] },
    tasksDone: {},
    manualTasks: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/** Lista todas as entradas da semana com data e refeição. */
export function weekEntries(week) {
  const out = [];
  if (!week?.meals) return out;
  for (const date of Object.keys(week.meals).sort()) {
    for (const slot of MEAL_SLOT_IDS) {
      for (const entry of week.meals[date]?.[slot] ?? []) out.push({ date, slot, entry });
    }
  }
  return out;
}

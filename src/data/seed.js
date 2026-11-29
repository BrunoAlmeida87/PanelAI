// Dados de demonstração coerentes, criados no primeiro acesso
// (ou ao restaurar a demonstração nas configurações).

import { DEFAULT_SETTINGS } from '../models/constants.js';
import { addToBuy, addToStock } from '../models/items.js';
import { emptyWeek } from '../services/demand.js';
import { addEntry, newEntry } from '../services/planning.js';
import { addDays, todayISO, weekStartOf } from '../utils/dates.js';
import { newTask, newTemplate } from '../models/tasks.js';

export function buildSeed(now = new Date()) {
  const weekId = weekStartOf(todayISO(now));
  const d = (n) => addDays(weekId, n);

  // Cardápio escrito à mão (desde a 1.9 não há receitas), com as categorias do equilíbrio.
  let w = emptyWeek(weekId);
  const add = (day, slot, data) => {
    w = addEntry(w, d(day), slot, newEntry(data));
  };
  const t = (text, composition = [], protein = null) => ({ kind: 'text', text, composition, protein });

  add(0, 'lanche_manha', t('Iogurte com banana e aveia', ['fruta']));
  add(0, 'almoco', t('Arroz, feijão e frango grelhado', ['proteina', 'carboidrato', 'leguminosa'], 'frango'));
  add(0, 'jantar', t('Omelete de queijo e tomate', ['proteina', 'vegetal'], 'ovos'));
  add(1, 'almoco', t('Strogonoff de frango com arroz', ['proteina', 'carboidrato'], 'frango'));
  add(1, 'jantar', t('Sanduíche natural', ['proteina', 'vegetal'], 'frango'));
  add(2, 'almoco', t('Carne de panela com legumes', ['proteina', 'vegetal', 'carboidrato'], 'bovina'));
  add(2, 'jantar', t('Yakisoba de carne', ['proteina', 'vegetal', 'massa'], 'bovina'));
  add(3, 'almoco', t('Carne de panela com legumes', ['proteina', 'vegetal', 'carboidrato'], 'bovina'));
  add(3, 'jantar', { kind: 'out', text: 'Pizza com os amigos' });
  add(4, 'almoco', t('Peixe assado com batatas e salada', ['proteina', 'carboidrato', 'vegetal'], 'peixe'));
  add(5, 'almoco', t('Macarrão à bolonhesa', ['proteina', 'massa'], 'bovina'));
  add(6, 'almoco', { kind: 'out', text: 'Almoço de família' });

  // Estoque e lista de compras de exemplo.
  const itemActor = { name: 'PanelAI' };
  let items = {};
  const stock = (name, group) => {
    const r = addToStock(items, { name, group }, itemActor, now);
    items = { ...items, [r.item.id]: r.item };
  };
  const buy = (name, group) => {
    const r = addToBuy(items, { name, group }, itemActor, now);
    items = { ...items, [r.item.id]: r.item };
  };
  for (const [name, group] of [
    ['Frango', 'proteina'],
    ['Ovos', 'proteina'],
    ['Arroz', 'carboidrato'],
    ['Batata', 'carboidrato'],
    ['Feijão', 'leguminosa'],
    ['Tomate', 'vegetal'],
    ['Cenoura', 'vegetal'],
    ['Banana', 'fruta'],
    ['Macarrão espaguete', 'massa'],
    ['Detergente', 'limpeza'],
    ['Sabão em pó', 'limpeza'],
    ['Papel higiênico', 'higiene'],
    ['Creme dental', 'higiene'],
  ])
    stock(name, group);
  for (const [name, group] of [
    ['Leite', 'outros'],
    ['Alface', 'vegetal'],
    ['Esponja', 'limpeza'],
  ])
    buy(name, group);

  // Tarefas da casa (exemplos): fixas se repetem sozinhas; avulsas só nesta semana.
  const actor = { name: 'PanelAI' };
  const fixed = [
    newTemplate({ title: 'Tirar o lixo', category: 'limpeza', repeat: { kind: 'weekly', weekdays: [1, 3, 5] }, startDate: weekId }, actor, now),
    newTemplate({ title: 'Regar as plantas', category: 'casa', repeat: { kind: 'weekly', weekdays: [6] }, startDate: weekId }, actor, now),
    newTemplate({ title: 'Pagar conta de luz', category: 'contas', repeat: { kind: 'monthly', dayOfMonth: 10 }, startDate: weekId }, actor, now),
    newTemplate({ title: 'Trocar roupa de cama', category: 'roupas' }, actor, now),
  ];
  const taskTemplates = Object.fromEntries(fixed.map((t) => [t.id, t]));
  const oneOff = [
    newTask({ title: 'Levar roupas na lavanderia', date: d(1), category: 'roupas', templateId: null }, actor, now),
    newTask({ title: 'Trocar roupa de cama', date: d(5), category: 'roupas', templateId: fixed[3].id }, actor, now),
    newTask({ title: 'Organizar a despensa', date: d(2), category: 'cozinha', notes: 'Conferir validades.' }, actor, now),
  ];
  const tasks = Object.fromEntries(oneOff.map((t) => [t.id, t]));

  return {
    ingredients: {},
    recipes: {},
    pantry: {},
    weeks: { [weekId]: w },
    marmitas: {},
    items,
    movements: [],
    purchases: [],
    tasks,
    taskTemplates,
    displayLayouts: {},
    settings: { ...DEFAULT_SETTINGS },
  };
}

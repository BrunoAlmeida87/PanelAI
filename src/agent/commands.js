// Comandos do assistente (scripts/agente.mjs). Cada um usa as MESMAS ações dos botões
// do app (src/storage/*Actions.js), então os dados ficam exatamente no formato que o app
// grava. Quem chama já montou o estado da casa no store e captura as gravações (persist).
//
// Cada comando recebe um objeto (JSON) com nomes em português e devolve
// { text, changed, screen } — screen: 'now' = pedir "atualizar a tela agora".
// Lista e exemplos: docs/ASSISTENTE.md (ou `node scripts/agente.mjs ajuda`).

import { getState, persist } from '../storage/store.js';
import { addMeals, clearWeekMeals, removeMeal } from '../storage/actions.js';
import {
  addTaskComment,
  createTasks,
  deleteTask,
  ensureRecurring,
  moveTaskToDate,
  postpone,
  setTaskDone,
  setTaskPending,
  resolveTaskPending,
  updateTask,
} from '../storage/taskActions.js';
import { buyAdd, clearBoughtItems, itemBought, itemRanOut, itemRemove, stockAdd } from '../storage/itemActions.js';
import { createNote, deleteNote, setNoteItem, updateNote } from '../storage/noteActions.js';
import { deleteEvent, saveEvent } from '../storage/calendarActions.js';
import { saveLayout } from '../storage/displayActions.js';
import { screenLayout } from '../storage/cardPlacement.js';
import { cardType, changeCardType, newCard } from '../display/model.js';
import { emptyWeek } from '../services/demand.js';
import { knownMealTags } from '../services/mealTexts.js';
import { MEAL_SLOTS, MEAL_SLOT_IDS, slotLabel } from '../models/constants.js';
import { TASK_CATEGORIES } from '../models/tasks.js';
import { findGroupByName, findItemByName, itemGroupLabel, itemGroups } from '../models/items.js';
import { addNoteItem, noteList, noteName } from '../models/notes.js';
import { eventOccurrences } from '../models/calendar.js';
import { addDays, formatDayMonth, todayISO, weekDates, weekStartOf, weekdayName } from '../utils/dates.js';
import { normalizeText } from '../utils/id.js';
import { foodItems, parseDay, parseTime, slotFrom } from './agent.js';

export class CommandError extends Error {}

const fail = (msg) => {
  throw new CommandError(msg);
};
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const same = (a, b) => normalizeText(a) === normalizeText(b);

function day(v, label = 'data') {
  const d = parseDay(v ?? 'hoje', todayISO());
  if (!d) fail(`Não entendi a ${label} "${v}". Use "hoje", "amanhã", "quinta", "17/12" ou "2026-12-17".`);
  return d;
}

const dayTitle = (d) => `${weekdayName(d)}, ${formatDayMonth(d)}`;

// ---------- Cardápio ----------

const weekOf = (date) => getState().weeks[weekStartOf(date)] ?? emptyWeek(weekStartOf(date));

function mealsText(date) {
  const meals = weekOf(date).meals?.[date] ?? {};
  const lines = MEAL_SLOTS.map((s) => {
    const entries = meals[s.id] ?? [];
    const txt = entries.map((e) => (e.kind === 'out' ? `fora de casa${e.text ? ` (${e.text})` : ''}` : (e.text ?? e.name ?? e.recipeName ?? '?'))).join(' / ');
    return `  ${s.label}: ${txt || '—'}`;
  });
  return `${dayTitle(date)}\n${lines.join('\n')}`;
}

function verCardapio(a) {
  if (a.semana) {
    const monday = weekStartOf(day(a.semana === true ? 'hoje' : a.semana));
    return { text: weekDates(monday).map(mealsText).join('\n\n') };
  }
  return { text: mealsText(day(a.data)) };
}

/**
 * { data, refeicoes: { "café": ["bolinho", "mamão"], "almoço": ["arroz", "feijão"], "jantar": "almoço" },
 *   modo: "substituir" (padrão) | "acrescentar", fora: false, observacao }
 * Uma refeição com o nome de outra ("jantar": "almoço") copia o que foi escrito nela.
 */
function cardapio(a) {
  const date = day(a.data);
  const weekId = weekStartOf(date);
  const plan = a.refeicoes ?? (a.refeicao ? { [a.refeicao]: a.comidas } : null);
  if (!plan || typeof plan !== 'object' || !Object.keys(plan).length) fail('Diga as refeições: { "refeicoes": { "almoço": "arroz + feijão" } }.');
  const mode = a.modo ?? 'substituir';
  if (!['substituir', 'acrescentar'].includes(mode)) fail('modo: "substituir" ou "acrescentar".');

  const texts = {};
  for (const [k, v] of Object.entries(plan)) {
    const slot = slotFrom(k);
    if (!slot) fail(`Refeição "${k}" não existe. Use: café, almoço, lanche, jantar.`);
    texts[slot] = v;
  }
  // "jantar": "almoço" (ou "igual ao almoço") copia o texto de outra refeição deste pedido.
  for (const [slot, v] of Object.entries(texts)) {
    const ref = typeof v === 'string' ? slotFrom(v.replace(/^(igual|mesmo|mesma)( a| ao| à| que| do| da)?( o| a)?\s+/i, '')) : null;
    if (ref && ref !== slot && texts[ref] != null && slotFrom(String(texts[ref])) == null) texts[slot] = texts[ref];
  }

  const done = [];
  for (const slot of MEAL_SLOT_IDS) {
    if (!(slot in texts)) continue;
    const foods = foodItems(texts[slot]);
    if (!foods.length && !a.fora) fail(`Escreva o que vai ter no ${slotLabel(slot).toLowerCase()}.`);
    if (mode === 'substituir') for (const e of weekOf(date).meals?.[date]?.[slot] ?? []) removeMeal(weekId, date, slot, e.id);
    const note = String(a.observacao ?? '').trim();
    // Fora de casa é um item só (o texto diz onde); escrita = um item por comida, cada um com as suas categorias.
    if (a.fora) addMeals(weekId, [{ date, slot }], { kind: 'out', text: foods.join(' + '), note });
    else {
      foods.forEach((text, i) => {
        const s = getState();
        const tags = knownMealTags({ stored: s.mealTexts, weeks: s.weeks, text });
        addMeals(weekId, [{ date, slot }], { kind: 'text', text, note: i === 0 ? note : '', composition: tags?.composition ?? [], protein: tags?.protein ?? null });
      });
    }
    done.push(slotLabel(slot));
  }
  return { text: `Cardápio gravado (${done.join(', ')}):\n${mealsText(date)}`, changed: true };
}

/** { data, refeicao? } — sem refeição, limpa o dia inteiro. */
function cardapioLimpar(a) {
  const date = day(a.data);
  const weekId = weekStartOf(date);
  if (!a.refeicao) clearWeekMeals(weekId, date);
  else {
    const slot = slotFrom(a.refeicao) ?? fail(`Refeição "${a.refeicao}" não existe.`);
    for (const e of weekOf(date).meals?.[date]?.[slot] ?? []) removeMeal(weekId, date, slot, e.id);
  }
  return { text: `Apagado.\n${mealsText(date)}`, changed: true };
}

// ---------- Tarefas ----------

const STATUS = { todo: 'a fazer', done: 'feita', pending: 'com pendência', postponed: 'adiada' };

function tasksOn(date) {
  ensureRecurring([date]); // tarefas fixas do dia que ainda não existiam (como o app faz ao abrir)
  return Object.values(getState().tasks)
    .filter((t) => t.date === date && !t.deleted)
    .sort((x, y) => x.title.localeCompare(y.title));
}

function verTarefas(a) {
  const dates = a.semana ? weekDates(weekStartOf(day(a.semana === true ? 'hoje' : a.semana))) : [day(a.data)];
  const out = dates.map((d) => {
    const ts = tasksOn(d);
    const lines = ts.map((t) => `  [${t.status === 'done' ? 'x' : ' '}] ${t.title}${t.assignee ? ` (${t.assignee})` : ''} — ${STATUS[t.status] ?? t.status} · id ${t.id}`);
    return `${dayTitle(d)}\n${lines.join('\n') || '  (nenhuma)'}`;
  });
  return { text: out.join('\n\n') };
}

/** Acha a tarefa pelo id ou pelo título (no dia dado; hoje se não disser). */
function findTask(a) {
  if (a.id) return getState().tasks[a.id] ?? fail(`Tarefa ${a.id} não encontrada.`);
  if (!a.titulo) fail('Diga a tarefa: "id" ou "titulo" (e "data").');
  const date = day(a.data);
  const found = tasksOn(date).filter((t) => same(t.title, a.titulo) && t.status !== 'postponed');
  if (!found.length) fail(`Não achei a tarefa "${a.titulo}" em ${dayTitle(date)}.`);
  if (found.length > 1) fail(`Há ${found.length} tarefas "${a.titulo}" nesse dia: use o "id" (veja com ver-tarefas).`);
  return found[0];
}

function category(v) {
  if (v == null || v === '') return undefined;
  const c = TASK_CATEGORIES.find((x) => same(x.id, v) || same(x.label, v));
  if (!c) fail(`Categoria "${v}" não existe. Use: ${TASK_CATEGORIES.map((x) => x.label).join(', ')}.`);
  return c.id;
}

/** { titulo, data | datas[], categoria, responsavel, observacoes } */
function tarefa(a) {
  const title = String(a.titulo ?? '').trim();
  if (!title) fail('Diga o título da tarefa.');
  const dates = [...new Set((a.datas ? list(a.datas) : [a.data ?? 'hoje']).map((d) => day(d)))];
  const tasks = createTasks({ title, dates, category: category(a.categoria) ?? 'casa', assignee: a.responsavel ?? '', notes: a.observacoes ?? '' });
  return { text: `Tarefa criada: ${title} — ${dates.map(dayTitle).join('; ')} (id ${tasks.map((t) => t.id).join(', ')})`, changed: true };
}

function tarefaFeita(a) {
  const t = findTask(a);
  const done = a.feita !== false;
  setTaskDone(t.id, done);
  return { text: `${t.title}: ${done ? 'feita' : 'a fazer de novo'}.`, changed: true };
}

function tarefaAdiar(a) {
  const t = findTask(a);
  const to = day(a.para, 'nova data');
  postpone(t.id, to, String(a.motivo ?? '').trim());
  return { text: `${t.title}: adiada para ${dayTitle(to)}.`, changed: true };
}

function tarefaMudarDia(a) {
  const t = findTask(a);
  const to = day(a.para, 'nova data');
  if (!moveTaskToDate(t.id, to)) fail('Essa tarefa não pode mudar de dia (já está nesse dia ou foi adiada).');
  return { text: `${t.title}: agora em ${dayTitle(to)}.`, changed: true };
}

function tarefaEditar(a) {
  const t = findTask(a);
  const patch = {};
  if (a.novo_titulo) patch.title = a.novo_titulo;
  if (a.categoria) patch.category = category(a.categoria);
  if (a.responsavel != null) patch.assignee = a.responsavel;
  if (a.observacoes != null) patch.notes = a.observacoes;
  if (!Object.keys(patch).length) fail('Nada para mudar: use novo_titulo, categoria, responsavel ou observacoes.');
  updateTask(t.id, patch);
  return { text: `${t.title}: alterada.`, changed: true };
}

function tarefaPendencia(a) {
  const t = findTask(a);
  if (a.resolvida) resolveTaskPending(t.id);
  else setTaskPending(t.id, String(a.texto ?? '').trim() || fail('Escreva a pendência em "texto".'));
  return { text: `${t.title}: ${a.resolvida ? 'pendência resolvida' : 'com pendência'}.`, changed: true };
}

function tarefaComentar(a) {
  const t = findTask(a);
  addTaskComment(t.id, String(a.texto ?? '').trim() || fail('Escreva o comentário em "texto".'));
  return { text: `${t.title}: comentário anotado.`, changed: true };
}

function tarefaApagar(a) {
  const t = findTask(a);
  deleteTask(t.id);
  return { text: `${t.title}: apagada.`, changed: true };
}

// ---------- Compras e estoque ----------

function group(v) {
  if (v == null || v === '') return undefined;
  const g = itemGroups().find((x) => same(x.id, v)) ?? findGroupByName(v);
  if (!g) fail(`Grupo "${v}" não existe. Use: ${itemGroups().map((x) => x.label).join(', ')}. (Grupo novo só pelo app.)`);
  return g.id;
}

function board(filter, label) {
  const items = Object.values(getState().items).filter(filter);
  const out = itemGroups()
    .map((g) => {
      const names = items.filter((i) => (itemGroups().some((x) => x.id === i.group) ? i.group : 'outros') === g.id).map((i) => (i.boughtAt && !i.toBuy ? `~${i.name}~ (comprado)` : i.name));
      return names.length ? `  ${g.label}: ${names.sort((x, y) => x.localeCompare(y)).join(', ')}` : null;
    })
    .filter(Boolean);
  return { text: `${label}\n${out.join('\n') || '  (vazio)'}` };
}

const verCompras = () => board((i) => i.toBuy || i.boughtAt, 'Lista de compras');
const verEstoque = () => board((i) => i.inStock, 'Estoque');

function names(a) {
  const l = list(a.itens ?? a.item).map((x) => String(x ?? '').trim()).filter(Boolean);
  if (!l.length) fail('Diga os itens: { "itens": ["arroz", "leite"] }.');
  return l;
}

function addItems(a, fn, where) {
  const g = group(a.grupo);
  const res = names(a).map((n) => {
    const r = fn(n, g);
    if (!r) return `${n}: nome inválido`;
    return `${r.item.name}${r.already ? ' (já estava)' : ''} — ${itemGroupLabel(r.item.group)}`;
  });
  return { text: `${where}:\n  ${res.join('\n  ')}`, changed: true };
}

const comprar = (a) => addItems(a, buyAdd, 'Na lista de compras');
const estoque = (a) => addItems(a, stockAdd, 'No estoque');

function eachItem(a, fn, verb) {
  const res = names(a).map((n) => {
    const it = findItemByName(getState().items, n);
    if (!it) return `${n}: não encontrei`;
    fn(it);
    return `${it.name}: ${verb}`;
  });
  return { text: res.join('\n'), changed: true };
}

const comprei = (a) => eachItem(a, (it) => itemBought(it.id, a.desfazer !== true), a.desfazer ? 'volta a faltar' : 'comprado (voltou ao estoque)');
const acabou = (a) => eachItem(a, (it) => itemRanOut(it.id), 'acabou (foi para a lista de compras)');

function tirar(a) {
  const where = same(a.de ?? '', 'estoque') ? 'stock' : same(a.de ?? '', 'compras') || same(a.de ?? '', 'lista') ? 'buy' : fail('Diga de onde tirar: "de": "estoque" ou "compras".');
  return eachItem(a, (it) => itemRemove(it.id, where), where === 'stock' ? 'fora do estoque' : 'fora da lista');
}

function limparComprados() {
  const n = clearBoughtItems();
  return { text: `${n} item(ns) comprado(s) tirado(s) da lista.`, changed: n > 0 };
}

// ---------- Recados ----------

function verRecados() {
  const notes = noteList(getState().notes);
  if (!notes.length) return { text: 'Nenhum recado.' };
  return {
    text: notes
      .map((n) => {
        const body = n.format === 'items' ? n.items.map((i) => `    [${i.done ? 'x' : ' '}] ${i.text}`).join('\n') : `    ${n.text.replace(/\n/g, '\n    ')}`;
        return `  ${noteName(n)} · id ${n.id}\n${n.format === 'items' && n.text ? `    ${n.text}\n` : ''}${body}`;
      })
      .join('\n'),
  };
}

function findNote(a) {
  if (a.id) return getState().notes[a.id] ?? fail(`Recado ${a.id} não encontrado.`);
  const found = noteList(getState().notes).filter((n) => same(noteName(n), a.titulo ?? ''));
  if (found.length !== 1) fail(found.length ? 'Há mais de um recado com esse título: use o "id".' : `Não achei o recado "${a.titulo}".`);
  return found[0];
}

/** { titulo, texto?, itens?[] } cria; com "id" (ou titulo de um que existe e "editar": true) altera. */
function recado(a) {
  const items = a.itens != null ? list(a.itens).map(String) : null;
  const build = (note) => {
    let n = { ...note, items: items ? [] : note.items };
    if (items) for (const t of items) n = addNoteItem(n, t);
    return n;
  };
  const patch = {};
  if (a.titulo != null) patch.title = a.titulo;
  if (a.texto != null) patch.text = a.texto;
  if (items) patch.format = 'items';
  else if (a.texto != null && a.id == null && !a.editar) patch.format = 'text';
  if (a.id || a.editar) {
    const n = findNote(a);
    const next = build({ ...n, ...patch, title: a.novo_titulo ?? patch.title ?? n.title });
    updateNote(n.id, { title: next.title, text: next.text, format: next.format, items: next.items });
    return { text: `Recado alterado: ${noteName(next)} (id ${n.id})`, changed: true };
  }
  const created = createNote(build({ title: patch.title ?? '', text: patch.text ?? '', format: patch.format ?? 'text', items: [] }));
  return { text: `Recado criado: ${noteName(getState().notes[created.id])} (id ${created.id}). Para aparecer na tela, ele precisa estar num card "Recado" (pelo app).`, changed: true };
}

function recadoItem(a) {
  const n = findNote(a);
  const it = n.items.find((i) => i.id === a.item_id) ?? n.items.find((i) => same(i.text, a.item ?? ''));
  if (!it) fail(`Item "${a.item ?? a.item_id}" não está no recado.`);
  setNoteItem(n.id, it.id, a.feito !== false);
  return { text: `${it.text}: ${a.feito !== false ? 'marcado' : 'desmarcado'}.`, changed: true };
}

function recadoApagar(a) {
  const n = findNote(a);
  deleteNote(n.id);
  return { text: `Recado apagado: ${noteName(n)}.`, changed: true };
}

// ---------- Display (só o layout que está na tela; só troca o que um card mostra) ----------

const cardLabel = (c) => {
  const t = cardType(c.type)?.label ?? c.type;
  if (c.type === 'note') {
    const n = getState().notes[c.options?.noteId];
    return `${t}${n ? ` "${noteName(n)}"` : ''}`;
  }
  return c.title ? `${t} "${c.title}"` : t;
};

function displayLayout() {
  return screenLayout() ?? fail('Não há layout no display: crie um pelo app.');
}

/** Card do layout do display: pelo id, ou pelo nome do tipo/título ("cardápio" acha "Cardápio do dia"). */
function findCard(layout, v) {
  if (!v) fail('Diga qual card: { "card": "cardápio" } (veja os cards com ver-display).');
  const byId = layout.cards.find((c) => c.id === v);
  if (byId) return byId;
  const q = normalizeText(v);
  const found = layout.cards.filter((c) => normalizeText(cardLabel(c)).includes(q) || normalizeText(c.title ?? '').includes(q));
  if (found.length !== 1) fail(found.length ? `Há ${found.length} cards com "${v}": use o "id" (ver-display).` : `Não achei o card "${v}" no display (ver-display mostra os cards).`);
  return found[0];
}

function verDisplay() {
  const layout = displayLayout();
  const lines = [...layout.cards]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((c) => `  ${cardLabel(c)}${c.before ? ` (no lugar de: ${cardLabel(c.before)})` : ''} · coluna ${c.x + 1}, linha ${c.y + 1}, ${c.w}×${c.h} · id ${c.id}`);
  const g = layout.grid ?? {};
  return { text: `Display: layout "${layout.name}" (grade de ${g.cols ?? '?'} colunas × ${g.rows ?? '?'} linhas)\n${lines.join('\n') || '  (sem cards)'}` };
}

/**
 * { recado: "título" | id, card: "cardápio" | id } — o card passa a mostrar o recado, no mesmo lugar e
 * tamanho. O card de antes fica guardado nele (card.before) para "display-voltar" devolver igualzinho.
 */
function displayRecado(a) {
  const note = findNote(a.recado_id ? { id: a.recado_id } : { titulo: a.recado ?? a.titulo });
  const layout = displayLayout();
  const card = findCard(layout, a.card);
  if (card.type === 'note' && card.options?.noteId === note.id) return { text: `O card já mostra "${noteName(note)}".` };
  replaceCard(layout, card, 'note', { noteId: note.id });
  return { text: `Display: "${cardLabel(card.before ?? card)}" agora mostra o recado "${noteName(note)}" (mesmo lugar e tamanho). Para voltar: display-voltar { "card": "${card.id}" }.`, changed: true };
}

/** Troca o card por outro tipo (mesmo lugar, tamanho e aparência), guardando o de antes em card.before. */
function replaceCard(layout, card, type, options) {
  const fresh = changeCardType(card, type);
  const next = { ...fresh, options: { ...fresh.options, ...options }, before: card.before ?? card };
  saveLayout({ ...layout, cards: layout.cards.map((c) => (c.id === card.id ? next : c)) });
  return next;
}

/** Nomes em português das opções do card de contagem regressiva. */
function countdownOptions(a) {
  const o = {};
  if (a.data != null) {
    let d = day(a.data);
    // "01/01" sem o ano já passou neste ano: é o do ano que vem.
    if (/^\d{1,2}\/\d{1,2}$/.test(String(a.data).trim()) && d < todayISO()) d = `${Number(d.slice(0, 4)) + 1}${d.slice(4)}`;
    o.target = d;
  }
  if (a.texto != null) o.text = String(a.texto).trim().slice(0, 60);
  if (a.no_dia != null) o.todayText = String(a.no_dia).trim().slice(0, 60);
  if (a.todo_ano != null) o.yearly = !!a.todo_ano;
  if (a.horas != null) o.lastDayHours = !!a.horas;
  return o;
}

/**
 * { card, data: "01/01/2027", texto: "para 2027", no_dia: "Feliz 2027! 🎆", todo_ano: false } — o card passa a ser
 * uma contagem regressiva no mesmo lugar (o de antes fica guardado; display-voltar devolve). Num card que já é
 * contagem, só muda as opções dadas.
 */
function displayContagem(a) {
  const layout = displayLayout();
  const card = findCard(layout, a.card);
  const opts = countdownOptions(a);
  if (card.type === 'countdown') {
    const updated = { ...card, options: { ...card.options, ...opts } };
    if (a.sozinho && !card.aloneFrom) {
      // Tela só com a contagem (pedido do dono, 31/12/2026: "deixe somente o card regressivo"): os outros cards
      // ficam guardados nela (aloneFrom) e display-voltar devolve tudo como estava.
      const g = layout.grid ?? {};
      const others = layout.cards.filter((c) => c.id !== card.id);
      const alone = { ...updated, x: 0, y: 0, w: g.cols ?? card.w, h: g.rows ?? card.h, aloneFrom: { x: card.x, y: card.y, w: card.w, h: card.h, cards: others } };
      saveLayout({ ...layout, cards: [alone] });
      return { text: `Display: a tela ficou só com a contagem regressiva (${others.length} card(s) guardados). Para voltar: display-voltar { "card": "${card.id}" }.`, changed: true };
    }
    saveLayout({ ...layout, cards: layout.cards.map((c) => (c.id === card.id ? updated : c)) });
    return { text: `Display: contagem regressiva alterada (id ${card.id}).`, changed: true };
  }
  if (!opts.target) fail('Diga a data: { "data": "01/01/2027" }.');
  if (a.embaixo != null) return splitCard(layout, card, Number(a.embaixo), opts);
  replaceCard(layout, card, 'countdown', opts);
  return { text: `Display: "${cardLabel(card.before ?? card)}" agora é uma contagem regressiva até ${formatDayMonth(opts.target)} (mesmo lugar e tamanho). Para voltar: display-voltar { "card": "${card.id}" }.`, changed: true };
}

/**
 * Abre espaço: o card diminui de baixo para cima `rows` linhas e a contagem entra no espaço que sobrou,
 * com a mesma largura. O tamanho de antes fica guardado na contagem (splitFrom); display-voltar tira a
 * contagem e devolve o tamanho.
 */
function splitCard(layout, card, rows, opts) {
  if (!Number.isInteger(rows) || rows < 1 || rows >= card.h) fail(`"embaixo": de 1 a ${card.h - 1} linhas (o card "${cardLabel(card)}" tem ${card.h}).`);
  const cd = newCard('countdown', { x: card.x, y: card.y + card.h - rows, w: card.w, h: rows });
  const added = { ...cd, border: card.border ?? cd.border, options: { ...cd.options, ...opts }, splitFrom: { id: card.id, y: card.y, h: card.h } };
  const cards = layout.cards.map((c) => (c.id === card.id ? { ...c, h: c.h - rows } : c));
  saveLayout({ ...layout, cards: [...cards, added] });
  return {
    text: `Display: "${cardLabel(card)}" ficou com ${card.h - rows} linhas e a contagem regressiva até ${formatDayMonth(opts.target)} entrou embaixo (${rows} linhas). Para voltar: display-voltar { "card": "${added.id}" }.`,
    changed: true,
  };
}

/** { card } — devolve o card que estava antes de display-recado (com todas as opções dele). */
function displayVoltar(a) {
  const layout = displayLayout();
  const card = findCard(layout, a.card);
  if (card.aloneFrom) {
    // Contagem sozinha na tela: os outros cards voltam e ela volta ao lugar e tamanho de antes.
    const { cards: others, ...geo } = card.aloneFrom;
    const { aloneFrom: _drop, ...rest } = card;
    saveLayout({ ...layout, cards: [...others, { ...rest, ...geo }] });
    return { text: `Display: voltaram ${others.length} card(s); a contagem voltou ao lugar de antes.`, changed: true };
  }
  if (card.splitFrom) {
    // Contagem que abriu espaço num card: sai, e o card volta ao tamanho de antes.
    const { id, y, h } = card.splitFrom;
    const cards = layout.cards.filter((c) => c.id !== card.id).map((c) => (c.id === id ? { ...c, y, h } : c));
    saveLayout({ ...layout, cards });
    const owner = cards.find((c) => c.id === id);
    return { text: `Display: tirei "${cardLabel(card)}"${owner ? ` e "${cardLabel(owner)}" voltou ao tamanho de antes` : ''}.`, changed: true };
  }
  if (!card.before) fail(`O card "${cardLabel(card)}" não foi trocado pelo assistente: não há o que voltar (pelo app: editor do Display → "Trocar por").`);
  const { before } = card;
  const back = { ...before, id: card.id, x: card.x, y: card.y, w: card.w, h: card.h };
  saveLayout({ ...layout, cards: layout.cards.map((c) => (c.id === card.id ? back : c)) });
  return { text: `Display: voltou "${cardLabel(back)}" no lugar de "${cardLabel(card)}".`, changed: true };
}

// ---------- Calendário ----------

function verCalendario(a) {
  const from = day(a.de ?? 'hoje', 'data de início');
  const to = a.ate ? day(a.ate, 'data de fim') : addDays(from, 30);
  const occ = eventOccurrences(Object.values(getState().events), from, to);
  occ.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
  const lines = occ.map((o) => `  ${formatDayMonth(o.date)}${o.time ? ` ${o.time}` : ''} — ${o.title}${o.kind === 'birthday' ? ` (aniversário${o.age ? `, ${o.age} anos` : ''})` : ''} · id ${o.id}`);
  return { text: `Calendário de ${formatDayMonth(from)} a ${formatDayMonth(to)}\n${lines.join('\n') || '  (nada)'}` };
}

/** { titulo, data, hora?, ate?, tipo: "compromisso" | "aniversário", sem_ano?, observacoes?, id? } */
function compromisso(a) {
  const kind = same(a.tipo ?? '', 'aniversario') ? 'birthday' : 'event';
  const time = a.hora ? (parseTime(a.hora) ?? fail(`Hora "${a.hora}" inválida.`)) : '';
  const input = {
    ...(a.id ? { id: a.id } : {}),
    kind,
    title: a.titulo,
    date: day(a.data),
    time: kind === 'event' ? time : '',
    endDate: a.ate ? day(a.ate, 'data de fim') : '',
    noYear: !!a.sem_ano,
    notes: a.observacoes ?? '',
  };
  if (a.id && !getState().events[a.id]) fail(`Compromisso ${a.id} não encontrado.`);
  const r = saveEvent(input);
  if (!r.ok) fail(r.message);
  return { text: `${a.id ? 'Alterado' : 'Anotado'}: ${r.event.title} — ${dayTitle(r.event.date)}${r.event.time ? ` às ${r.event.time}` : ''} (id ${r.event.id})`, changed: true };
}

function compromissoApagar(a) {
  const e = deleteEvent(a.id) ?? fail(`Compromisso ${a.id} não encontrado.`);
  return { text: `Apagado: ${e.title}.`, changed: true };
}

// ---------- Tela ----------

/** "Atualizar a tela agora": o pedido fica em meta/agentScreen (o assistente não grava as configurações). */
function atualizarTela() {
  persist([{ store: 'meta', type: 'put', value: { key: 'agentScreen', value: { requestedAt: Date.now() } } }]);
  return { text: 'Pedido de atualização da tela gravado.', changed: true, screen: 'now' };
}

export const COMMANDS = {
  'ver-cardapio': { run: verCardapio, help: '{ "data": "hoje" } ou { "semana": true }' },
  cardapio: { run: cardapio, help: '{ "data": "hoje", "refeicoes": { "café": "...", "almoço": ["...", "..."], "lanche": "...", "jantar": "almoço" }, "modo": "substituir" | "acrescentar", "fora": false }' },
  'cardapio-limpar': { run: cardapioLimpar, help: '{ "data": "hoje", "refeicao": "jantar" } (sem refeicao = o dia todo)' },
  'ver-tarefas': { run: verTarefas, help: '{ "data": "hoje" } ou { "semana": true }' },
  tarefa: { run: tarefa, help: '{ "titulo": "...", "data": "amanhã" | "datas": [...], "categoria": "Limpeza", "responsavel": "...", "observacoes": "..." }' },
  'tarefa-feita': { run: tarefaFeita, help: '{ "titulo": "..." | "id": "...", "data": "hoje", "feita": true }' },
  'tarefa-adiar': { run: tarefaAdiar, help: '{ "titulo" | "id", "data", "para": "amanhã", "motivo": "..." }' },
  'tarefa-mudar-dia': { run: tarefaMudarDia, help: '{ "titulo" | "id", "data", "para": "sexta" }' },
  'tarefa-editar': { run: tarefaEditar, help: '{ "titulo" | "id", "data", "novo_titulo", "categoria", "responsavel", "observacoes" }' },
  'tarefa-pendencia': { run: tarefaPendencia, help: '{ "titulo" | "id", "data", "texto": "..." } ou { ..., "resolvida": true }' },
  'tarefa-comentar': { run: tarefaComentar, help: '{ "titulo" | "id", "data", "texto": "..." }' },
  'tarefa-apagar': { run: tarefaApagar, help: '{ "titulo" | "id", "data" }' },
  'ver-compras': { run: verCompras, help: '{}' },
  'ver-estoque': { run: verEstoque, help: '{}' },
  comprar: { run: comprar, help: '{ "itens": ["leite", "pão"], "grupo": "Outros" }' },
  estoque: { run: estoque, help: '{ "itens": ["arroz"], "grupo": "Carboidratos" }' },
  comprei: { run: comprei, help: '{ "itens": ["leite"] } (com "desfazer": true volta a faltar)' },
  acabou: { run: acabou, help: '{ "itens": ["arroz"] }' },
  tirar: { run: tirar, help: '{ "itens": ["arroz"], "de": "estoque" | "compras" }' },
  'limpar-comprados': { run: limparComprados, help: '{}' },
  'ver-recados': { run: verRecados, help: '{}' },
  recado: { run: recado, help: '{ "titulo": "...", "texto": "..." } ou { "titulo": "...", "itens": ["...", "..."] }; alterar: { "id" | "titulo", "editar": true, ... }' },
  'recado-item': { run: recadoItem, help: '{ "id" | "titulo", "item": "texto do item", "feito": true }' },
  'recado-apagar': { run: recadoApagar, help: '{ "id" | "titulo" }' },
  'ver-calendario': { run: verCalendario, help: '{ "de": "hoje", "ate": "31/12" }' },
  compromisso: { run: compromisso, help: '{ "titulo": "...", "data": "20/12", "hora": "15h", "ate": "22/12", "tipo": "compromisso" | "aniversário", "observacoes": "..." } (com "id" altera)' },
  'compromisso-apagar': { run: compromissoApagar, help: '{ "id": "..." }' },
  'ver-display': { run: verDisplay, help: '{} (os cards do layout que está na tela)' },
  'display-recado': { run: displayRecado, help: '{ "recado": "título", "card": "cardápio" | id } (o card mostra o recado; o de antes fica guardado)' },
  'display-contagem': { run: displayContagem, help: '{ "card": "imagem" | id, "data": "01/01/2027", "texto": "para 2027", "no_dia": "Feliz 2027!", "todo_ano": false } (o card vira contagem regressiva; o de antes fica guardado). Com "embaixo": 4, o card diminui 4 linhas e a contagem entra embaixo' },
  'display-voltar': { run: displayVoltar, help: '{ "card": "id" } (desfaz o display-recado)' },
  'atualizar-tela': { run: atualizarTela, help: '{}' },
};

/** Roda um comando. Erros de uso viram CommandError (mensagem para a pessoa). */
export function runCommand(name, args = {}) {
  const cmd = COMMANDS[name];
  if (!cmd) throw new CommandError(`Comando "${name}" não existe. Veja: ajuda.`);
  if (args == null || typeof args !== 'object' || Array.isArray(args)) throw new CommandError('Os dados do comando precisam ser um objeto JSON: { ... }.');
  return cmd.run(args);
}

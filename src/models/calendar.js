// Calendário da casa: compromissos e aniversários (coleção `events`) e o que aparece em
// cada dia do mês (compromissos, aniversários, tarefas da casa e agendas do Google).
// Funções puras, usadas pela aba Calendário (Tarefas), pelo card "Calendário do mês"
// do display e pelos testes (tests/unit/calendar.test.js).
//
// Formato guardado (coleção `events`):
//   { id, kind: 'event' | 'birthday', title, date: 'AAAA-MM-DD',
//     time: 'HH:MM' | '' (compromisso com horário), endDate: 'AAAA-MM-DD' | '' (vários dias),
//     noYear: bool (aniversário sem ano de nascimento: não mostra a idade),
//     notes, createdAt, createdBy, updatedAt, updatedBy }
// Aniversário repete todo ano no mesmo dia (29/02 cai em 28/02 nos anos comuns).

import { uid } from '../utils/id.js';
import { addDays, isValidISODate, parseISODate } from '../utils/dates.js';
import { missingRecurring } from './tasks.js';

export const EVENT_KINDS = [
  { id: 'event', label: 'Compromisso' },
  { id: 'birthday', label: 'Aniversário' },
];
export const MAX_TITLE = 80;
export const MAX_NOTES = 300;
/** Um compromisso pode durar no máximo isso (dias), para não encher o calendário por engano. */
export const MAX_SPAN_DAYS = 62;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const clean = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const cleanNotes = (v) => String(v ?? '').trim().slice(0, MAX_NOTES);

/** Confere o que a pessoa preencheu. Devolve a mensagem do primeiro problema ou null. */
export function validateEventInput({ kind = 'event', title, date, time = '', endDate = '' }) {
  if (!clean(title, MAX_TITLE)) return kind === 'birthday' ? 'Escreva de quem é o aniversário.' : 'Escreva o compromisso.';
  if (!isValidISODate(date)) return 'Escolha a data.';
  if (kind === 'event') {
    if (time && !TIME_RE.test(time)) return 'Horário inválido.';
    if (endDate) {
      if (!isValidISODate(endDate)) return 'Data de fim inválida.';
      if (endDate < date) return 'A data de fim é antes do começo.';
      if (daysBetween(date, endDate) > MAX_SPAN_DAYS) return `No máximo ${MAX_SPAN_DAYS} dias seguidos.`;
    }
  }
  return null;
}

const daysBetween = (a, b) => Math.round((parseISODate(b) - parseISODate(a)) / 86_400_000);

/** Registro num formato seguro (dados antigos ou incompletos não quebram o calendário). */
export function normalizeEvent(e) {
  const kind = e?.kind === 'birthday' ? 'birthday' : 'event';
  const date = isValidISODate(e?.date) ? e.date : null;
  const endDate = kind === 'event' && isValidISODate(e?.endDate) && date && e.endDate > date ? e.endDate : '';
  return {
    ...e,
    kind,
    title: clean(e?.title, MAX_TITLE),
    date,
    time: kind === 'event' && TIME_RE.test(e?.time ?? '') ? e.time : '',
    endDate,
    noYear: kind === 'birthday' && !!e?.noYear,
    notes: cleanNotes(e?.notes),
  };
}

export function newEvent(input, actor, now = new Date()) {
  const at = now.toISOString();
  return {
    ...normalizeEvent({ ...input }),
    id: uid('evt'),
    createdAt: at,
    createdBy: actor?.name ?? '',
    updatedAt: at,
    updatedBy: actor?.name ?? '',
  };
}

export function editEvent(event, patch, actor, now = new Date()) {
  return { ...normalizeEvent({ ...event, ...patch }), id: event.id, createdAt: event.createdAt, createdBy: event.createdBy, updatedAt: now.toISOString(), updatedBy: actor?.name ?? '' };
}

/** Data do aniversário naquele ano (29/02 vira 28/02 em ano comum). */
export function birthdayIn(date, year) {
  const [, m, d] = date.split('-').map(Number);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const day = m === 2 && d === 29 && !leap ? 28 : d;
  return `${String(year).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Ocorrências dos compromissos e aniversários entre `from` e `to` (inclusive, 'AAAA-MM-DD').
 * Compromisso de vários dias aparece em cada dia (com `part`: 'first' | 'middle' | 'last').
 * Devolve [{ key, kind: 'event'|'birthday', id, date, time, title, age, part }].
 */
export function eventOccurrences(events, from, to) {
  const out = [];
  for (const raw of Object.values(events ?? {})) {
    if (raw?.deleted) continue;
    const e = normalizeEvent(raw);
    if (!e.date || !e.title) continue;
    if (e.kind === 'birthday') {
      const birthYear = Number(e.date.slice(0, 4));
      for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
        const date = birthdayIn(e.date, y);
        if (date < from || date > to || date < e.date) continue;
        const age = e.noYear ? null : y - birthYear;
        out.push({ key: `${e.id}@${date}`, kind: 'birthday', id: e.id, date, time: '', title: e.title, age: age > 0 ? age : null, part: null });
      }
      continue;
    }
    const last = e.endDate || e.date;
    if (last < from || e.date > to) continue;
    for (let d = e.date > from ? e.date : from; d <= last && d <= to; d = addDays(d, 1)) {
      const part = !e.endDate ? null : d === e.date ? 'first' : d === last ? 'last' : 'middle';
      out.push({ key: `${e.id}@${d}`, kind: 'event', id: e.id, date: d, time: d === e.date ? e.time : '', title: e.title, age: null, part });
    }
  }
  return out;
}

/** Tarefas da casa entre `from` e `to`, incluindo as fixas ainda não criadas (sem gravar). */
export function taskOccurrences({ tasks, templates, from, to, today, now = new Date() }) {
  const dates = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  const stored = Object.values(tasks ?? {});
  const planned = missingRecurring({ templates: Object.values(templates ?? {}), dates, tasksById: tasks ?? {}, today, actor: { name: 'Tarefa fixa' }, now });
  return [...stored, ...planned]
    .filter((t) => !t.deleted && t.status !== 'postponed' && t.date >= from && t.date <= to)
    .map((t) => ({ key: `task:${t.id}`, kind: 'task', id: t.id, date: t.date, time: '', title: t.title, done: t.status === 'done', age: null, part: null }));
}

/**
 * Eventos vindos de fora (agendas do Google, já lidas por src/display/ical.js) entre `from` e `to`.
 * Cada um: { title, date, time, endDate, calendar }.
 */
export function externalOccurrences(list, from, to) {
  const out = [];
  for (const [i, e] of (list ?? []).entries()) {
    if (!e?.title || !isValidISODate(e.date)) continue;
    const last = isValidISODate(e.endDate) && e.endDate > e.date ? e.endDate : e.date;
    if (last < from || e.date > to) continue;
    for (let d = e.date > from ? e.date : from; d <= last && d <= to; d = addDays(d, 1)) {
      const part = last === e.date ? null : d === e.date ? 'first' : d === last ? 'last' : 'middle';
      out.push({ key: `g${i}@${d}`, kind: 'google', id: null, date: d, time: d === e.date ? (e.time ?? '') : '', title: clean(e.title, MAX_TITLE), calendar: e.calendar ?? '', age: null, part });
    }
  }
  return out;
}

const KIND_ORDER = { birthday: 0, event: 1, google: 1, task: 2 };

/** Ordem dentro do dia: aniversários, compromissos do dia todo, com horário (por hora), tarefas. */
export function compareItems(a, b) {
  const ka = KIND_ORDER[a.kind] ?? 3;
  const kb = KIND_ORDER[b.kind] ?? 3;
  if (ka !== kb) return ka - kb;
  if (!!a.time !== !!b.time) return a.time ? 1 : -1;
  if (a.time !== b.time) return a.time < b.time ? -1 : 1;
  return a.title.localeCompare(b.title, 'pt-BR');
}

/**
 * Tudo o que aparece no calendário entre `from` e `to`, agrupado por dia:
 * { 'AAAA-MM-DD': [itens em ordem] }. `include` liga/desliga cada tipo.
 */
export function calendarItems({ events, tasks, templates, external, from, to, today, now, include = {} }) {
  const inc = { events: true, birthdays: true, tasks: true, google: true, ...include };
  const all = [];
  if (inc.events || inc.birthdays) {
    for (const o of eventOccurrences(events, from, to)) if (o.kind === 'birthday' ? inc.birthdays : inc.events) all.push(o);
  }
  if (inc.tasks) all.push(...taskOccurrences({ tasks, templates, from, to, today, now }));
  if (inc.google) all.push(...externalOccurrences(external, from, to));
  const byDay = {};
  for (const item of all) (byDay[item.date] ??= []).push(item);
  for (const list of Object.values(byDay)) list.sort(compareItems);
  return byDay;
}

export const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** 'AAAA-MM' do mês de uma data. */
export const monthOf = (iso) => iso.slice(0, 7);

/** Mês seguinte (+1) ou anterior (-1): '2026-12' → '2027-01'. */
export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** "Novembro de 2026". */
export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} de ${y}`;
}

/**
 * Grade do mês em semanas completas (7 dias), começando no domingo (weekStart 0) ou na
 * segunda (1). Devolve { weeks: [[{ date, inMonth }]], from, to }.
 */
export function monthGrid(month, weekStart = 0) {
  const first = `${month}-01`;
  const start = parseISODate(first);
  const offset = (start.getDay() - weekStart + 7) % 7;
  const gridStart = addDays(first, -offset);
  const next = `${shiftMonth(month, 1)}-01`;
  const weeks = [];
  let d = gridStart;
  while (d < next || weeks.length === 0) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      week.push({ date: d, inMonth: d.startsWith(month) });
      d = addDays(d, 1);
    }
    weeks.push(week);
  }
  return { weeks, from: gridStart, to: addDays(d, -1) };
}

/** Texto curto de um item para listas: "15:00 Pediatra", "Aniversário: Vó (80)". */
export function itemText(item) {
  if (item.kind === 'birthday') return `Aniversário: ${item.title}${item.age ? ` (${item.age})` : ''}`;
  return `${item.time ? `${item.time} ` : ''}${item.title}`;
}


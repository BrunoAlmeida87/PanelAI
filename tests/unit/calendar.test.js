import { describe, expect, it } from 'vitest';
import {
  birthdayIn,
  calendarItems,
  editEvent,
  eventOccurrences,
  externalOccurrences,
  itemText,
  monthGrid,
  monthLabel,
  newEvent,
  normalizeEvent,
  shiftMonth,
  taskOccurrences,
  validateEventInput,
} from '../../src/models/calendar.js';
import { newTask, newTemplate } from '../../src/models/tasks.js';

const actor = { name: 'Bruno' };
const NOW = new Date(2026, 10, 28, 10);

describe('calendário: compromissos e aniversários', () => {
  it('valida o que foi preenchido', () => {
    expect(validateEventInput({ title: 'Pediatra', date: '2026-12-03', time: '15:00' })).toBeNull();
    expect(validateEventInput({ title: ' ', date: '2026-12-03' })).toMatch(/compromisso/);
    expect(validateEventInput({ kind: 'birthday', title: '', date: '1950-05-10' })).toMatch(/aniversário/);
    expect(validateEventInput({ title: 'X', date: '2026-02-30' })).toMatch(/data/);
    expect(validateEventInput({ title: 'X', date: '2026-12-03', time: '25:00' })).toMatch(/Horário/);
    expect(validateEventInput({ title: 'Viagem', date: '2026-12-10', endDate: '2026-12-05' })).toMatch(/antes/);
    expect(validateEventInput({ title: 'Viagem', date: '2026-01-01', endDate: '2026-06-01' })).toMatch(/No máximo/);
  });

  it('cria e edita sem perder quem criou', () => {
    const e = newEvent({ title: '  Pediatra   da Ana ', date: '2026-12-03', time: '15:00', notes: 'levar cartão' }, actor, NOW);
    expect(e).toMatchObject({ kind: 'event', title: 'Pediatra da Ana', date: '2026-12-03', time: '15:00', endDate: '', createdBy: 'Bruno' });
    expect(e.id).toMatch(/^evt_/);
    const later = new Date(2026, 10, 29);
    const e2 = editEvent(e, { time: '' }, { name: 'Ana' }, later);
    expect(e2).toMatchObject({ id: e.id, createdBy: 'Bruno', updatedBy: 'Ana', time: '' });
    // Aniversário não tem horário nem data de fim.
    expect(normalizeEvent({ kind: 'birthday', title: 'Vó', date: '1946-12-07', time: '10:00', endDate: '1946-12-09' })).toMatchObject({ time: '', endDate: '' });
  });

  it('aniversário repete todo ano, com a idade (29/02 cai em 28/02 em ano comum)', () => {
    const events = {
      a: { id: 'a', kind: 'birthday', title: 'Vó', date: '1946-12-07' },
      b: { id: 'b', kind: 'birthday', title: 'Tio', date: '1980-02-29' },
      c: { id: 'c', kind: 'birthday', title: 'Prima', date: '1990-12-20', noYear: true },
    };
    expect(eventOccurrences(events, '2026-12-01', '2026-12-31').map((o) => [o.title, o.date, o.age])).toEqual([
      ['Vó', '2026-12-07', 80],
      ['Prima', '2026-12-20', null],
    ]);
    expect(eventOccurrences(events, '2027-02-01', '2027-02-28').map((o) => o.date)).toEqual(['2027-02-28']);
    expect(eventOccurrences(events, '2028-02-01', '2028-02-29').map((o) => o.date)).toEqual(['2028-02-29']);
    expect(birthdayIn('2000-02-29', 2100)).toBe('2100-02-28');
    // Grade que pega dois anos (dezembro → janeiro).
    expect(eventOccurrences({ a: events.a }, '2026-12-28', '2027-01-03')).toEqual([]);
  });

  it('compromisso de vários dias aparece em cada dia; apagado não aparece', () => {
    const events = {
      v: { id: 'v', kind: 'event', title: 'Viagem', date: '2026-11-29', endDate: '2026-12-02', time: '08:00' },
      x: { id: 'x', kind: 'event', title: 'Apagado', date: '2026-12-01', deleted: true },
    };
    const occ = eventOccurrences(events, '2026-12-01', '2026-12-31');
    expect(occ.map((o) => [o.date, o.part, o.time])).toEqual([
      ['2026-12-01', 'middle', ''],
      ['2026-12-02', 'last', ''],
    ]);
    expect(eventOccurrences(events, '2026-11-29', '2026-11-29')[0]).toMatchObject({ part: 'first', time: '08:00' });
  });

  it('tarefas da casa, inclusive as fixas que ainda não foram criadas', () => {
    const tpl = newTemplate({ title: 'Regar as plantas', repeat: { kind: 'weekly', weekdays: [3] }, startDate: '2026-11-01' }, actor, NOW);
    const done = { ...newTask({ title: 'Lavar o carro', date: '2026-12-01' }, actor, NOW), status: 'done' };
    const occ = taskOccurrences({ tasks: { [done.id]: done }, templates: { [tpl.id]: tpl }, from: '2026-12-01', to: '2026-12-10', today: '2026-11-28', now: NOW });
    expect(occ.map((o) => [o.date, o.title, o.done])).toEqual([
      ['2026-12-01', 'Lavar o carro', true],
      ['2026-12-02', 'Regar as plantas', false],
      ['2026-12-09', 'Regar as plantas', false],
    ]);
  });

  it('eventos do Google e a ordem dentro do dia', () => {
    const ext = [
      { title: 'Reunião', date: '2026-12-03', time: '09:30', calendar: 'Trabalho' },
      { title: 'Férias', date: '2026-12-02', endDate: '2026-12-04', time: '' },
      { title: '', date: '2026-12-03' },
    ];
    expect(externalOccurrences(ext, '2026-12-03', '2026-12-03').map((o) => o.title)).toEqual(['Reunião', 'Férias']);
    const events = {
      e: { id: 'e', kind: 'event', title: 'Pediatra', date: '2026-12-03', time: '15:00' },
      d: { id: 'd', kind: 'event', title: 'Feriado escolar', date: '2026-12-03' },
      b: { id: 'b', kind: 'birthday', title: 'Ana', date: '2020-12-03' },
    };
    const task = newTask({ title: 'Pagar a luz', date: '2026-12-03' }, actor, NOW);
    const byDay = calendarItems({ events, tasks: { [task.id]: task }, templates: {}, external: ext, from: '2026-12-01', to: '2026-12-31', today: '2026-11-28', now: NOW });
    expect(byDay['2026-12-03'].map(itemText)).toEqual(['Aniversário: Ana (6)', 'Feriado escolar', 'Férias', '09:30 Reunião', '15:00 Pediatra', 'Pagar a luz']);
    // Desligando tipos.
    const only = calendarItems({ events, tasks: { [task.id]: task }, external: ext, from: '2026-12-03', to: '2026-12-03', today: '2026-11-28', now: NOW, include: { tasks: false, google: false, birthdays: false } });
    expect(only['2026-12-03'].map((i) => i.title)).toEqual(['Feriado escolar', 'Pediatra']);
  });

  it('grade do mês em semanas completas', () => {
    const g = monthGrid('2026-11');
    // Novembro de 2026 começa num domingo: 5 semanas, de 01/11 a 05/12.
    expect(g.weeks).toHaveLength(5);
    expect(g.from).toBe('2026-11-01');
    expect(g.to).toBe('2026-12-05');
    expect(g.weeks[4].map((d) => d.inMonth)).toEqual([true, true, false, false, false, false, false]);
    // Começando na segunda: a primeira semana pega o fim de outubro.
    const m = monthGrid('2026-11', 1);
    expect(m.from).toBe('2026-10-26');
    expect(m.weeks).toHaveLength(6);
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(monthLabel('2026-03')).toBe('Março de 2026');
  });
});

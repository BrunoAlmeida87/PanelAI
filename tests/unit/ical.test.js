import { describe, expect, it } from 'vitest';
import { cleanCalendarUrl, expandRule, maskCalendarUrl, normalizeCalendarList, parseICal, toHouseTime, validateCalendarInput } from '../../src/display/ical.js';

const SP = 'America/Sao_Paulo';
const GOOGLE = 'https://calendar.google.com/calendar/ical/abc%40gmail.com/private-0123456789abcdef/basic.ics';

const ics = (...events) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Google Inc//Google Calendar 70.9054//EN', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');

describe('agendas do Google (iCal)', () => {
  it('aceita só o endereço secreto no formato iCal', () => {
    expect(validateCalendarInput({ name: 'Bruno', url: GOOGLE })).toBeNull();
    expect(validateCalendarInput({ name: 'Bruno', url: 'webcal://p01-caldav.icloud.com/published/2/abc.ics' })).toBeNull();
    expect(validateCalendarInput({ name: '', url: GOOGLE })).toMatch(/nome/);
    expect(validateCalendarInput({ name: 'X', url: 'calendar.google.com' })).toMatch(/https/);
    expect(validateCalendarInput({ name: 'X', url: 'http://exemplo.com/a.ics' })).toMatch(/https/);
    expect(validateCalendarInput({ name: 'X', url: 'https://calendar.google.com/calendar/u/0?cid=abc' })).toMatch(/Endereço secreto/);
    expect(cleanCalendarUrl(' webcal://x.com/a.ics ')).toBe('https://x.com/a.ics');
    expect(maskCalendarUrl(GOOGLE)).toBe('calendar.google.com/…');
    expect(normalizeCalendarList([{ id: 'a', name: 'Bruno', url: GOOGLE }, { id: 'b', name: 'Ruim', url: 'ftp://x' }, null])).toEqual([
      { id: 'a', name: 'Bruno', url: GOOGLE, addedBy: '' },
    ]);
  });

  it('converte horários para o relógio da casa', () => {
    expect(toHouseTime('20261203T180000Z', {}, SP)).toEqual({ date: '2026-12-03', time: '15:00', allDay: false });
    expect(toHouseTime('20261203T100000', { TZID: 'America/New_York' }, SP)).toEqual({ date: '2026-12-03', time: '12:00', allDay: false });
    expect(toHouseTime('20261203T100000', { TZID: SP }, SP)).toEqual({ date: '2026-12-03', time: '10:00', allDay: false });
    expect(toHouseTime('20261203', { VALUE: 'DATE' }, SP)).toEqual({ date: '2026-12-03', time: '', allDay: true });
    // UTC de madrugada ainda é o dia anterior em São Paulo.
    expect(toHouseTime('20261204T020000Z', {}, SP).date).toBe('2026-12-03');
    expect(toHouseTime('lixo', {}, SP)).toBeNull();
  });

  it('lê eventos simples, de dia inteiro, de vários dias, cancelados e com texto escapado', () => {
    const text = ics(
      ['UID:1', 'DTSTART;TZID=America/Sao_Paulo:20261203T150000', 'DTEND;TZID=America/Sao_Paulo:20261203T160000', 'SUMMARY:Pediatra\\, Ana'],
      ['UID:2', 'DTSTART;VALUE=DATE:20261210', 'DTEND;VALUE=DATE:20261213', 'SUMMARY:Viagem à praia'],
      ['UID:3', 'DTSTART:20261205T120000Z', 'SUMMARY:Cancelado', 'STATUS:CANCELLED'],
      ['UID:4', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261225', 'SUMMARY:Véspera de', '  Natal', 'BEGIN:VALARM', 'SUMMARY:Alarme', 'END:VALARM'],
      ['UID:5', 'DTSTART:20270115T120000Z', 'SUMMARY:Fora do mês'],
    );
    expect(parseICal(text, { timeZone: SP, from: '2026-12-01', to: '2026-12-31', calendar: 'Bruno' })).toEqual([
      { title: 'Pediatra, Ana', date: '2026-12-03', time: '15:00', endDate: '', calendar: 'Bruno' },
      { title: 'Viagem à praia', date: '2026-12-10', time: '', endDate: '2026-12-12', calendar: 'Bruno' },
      { title: 'Véspera de Natal', date: '2026-12-24', time: '', endDate: '', calendar: 'Bruno' },
    ]);
  });

  it('expande repetições (semanal, mensal, anual) com exceções e ocorrência alterada', () => {
    const text = ics(
      ['UID:natacao', 'DTSTART;TZID=America/Sao_Paulo:20261102T180000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'EXDATE;TZID=America/Sao_Paulo:20261209T180000', 'SUMMARY:Natação'],
      ['UID:natacao', 'RECURRENCE-ID;TZID=America/Sao_Paulo:20261207T180000', 'DTSTART;TZID=America/Sao_Paulo:20261208T190000', 'SUMMARY:Natação (troca)'],
      ['UID:condominio', 'DTSTART;VALUE=DATE:20260110', 'RRULE:FREQ=MONTHLY', 'SUMMARY:Pagar condomínio'],
      ['UID:aniv', 'DTSTART;VALUE=DATE:19461207', 'RRULE:FREQ=YEARLY', 'SUMMARY:Aniversário da Vó'],
      ['UID:reuniao', 'DTSTART;TZID=America/Sao_Paulo:20261201T090000', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=2', 'SUMMARY:Reunião de pais'],
      ['UID:fim', 'DTSTART:20261101T120000Z', 'RRULE:FREQ=DAILY;UNTIL=20261202T120000Z', 'SUMMARY:Remédio'],
    );
    const got = parseICal(text, { timeZone: SP, from: '2026-12-01', to: '2026-12-14' }).map((e) => `${e.date} ${e.time || '--:--'} ${e.title}`);
    expect(got).toEqual([
      '2026-12-01 09:00 Remédio',
      '2026-12-02 09:00 Remédio',
      '2026-12-02 18:00 Natação',
      '2026-12-07 --:-- Aniversário da Vó',
      '2026-12-08 19:00 Natação (troca)',
      '2026-12-10 --:-- Pagar condomínio',
      '2026-12-14 18:00 Natação',
    ]);
    // A reunião (última sexta, 2 vezes): 25/12 e 29/01.
    const reuniao = parseICal(text, { timeZone: SP, from: '2026-12-01', to: '2027-03-31' }).filter((e) => e.title === 'Reunião de pais');
    expect(reuniao.map((e) => e.date)).toEqual(['2026-12-25', '2027-01-29']);
  });

  it('repetições: intervalo, 29/02 e dia 31', () => {
    expect(expandRule({ FREQ: 'WEEKLY', INTERVAL: '2' }, '2026-12-01', '2026-12-31')).toEqual(['2026-12-01', '2026-12-15', '2026-12-29']);
    expect(expandRule({ FREQ: 'YEARLY' }, '2024-02-29', '2029-12-31')).toEqual(['2024-02-29', '2028-02-29']);
    expect(expandRule({ FREQ: 'MONTHLY' }, '2026-01-31', '2026-05-31')).toEqual(['2026-01-31', '2026-03-31', '2026-05-31']);
    expect(expandRule({ FREQ: 'DAILY', COUNT: '3' }, '2026-12-01', '2026-12-31')).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
  });

  it('arquivo estranho não quebra', () => {
    expect(parseICal('', { timeZone: SP, from: '2026-12-01', to: '2026-12-31' })).toEqual([]);
    expect(parseICal('BEGIN:VEVENT\nSUMMARY:sem data\nEND:VEVENT', { timeZone: SP, from: '2026-12-01', to: '2026-12-31' })).toEqual([]);
    const sem = parseICal(ics(['DTSTART;VALUE=DATE:20261203']), { timeZone: SP, from: '2026-12-01', to: '2026-12-31' });
    expect(sem[0].title).toBe('Ocupado');
  });
});

describe('agendas do Google: repetições antigas e horário de verão', () => {
  it('evento diário desde 2010 continua aparecendo hoje (o limite vale só para a janela pedida)', () => {
    const text = ics(['UID:velho', 'DTSTART;TZID=America/Sao_Paulo:20100101T080000', 'RRULE:FREQ=DAILY', 'SUMMARY:Remédio diário']);
    const got = parseICal(text, { timeZone: SP, from: '2026-12-01', to: '2026-12-31' });
    expect(got).toHaveLength(31);
    expect(got[0]).toMatchObject({ date: '2026-12-01', time: '08:00' });
    // COUNT continua contando desde o começo: 10 vezes a partir de 2010 não chegam a 2026.
    const count = ics(['UID:c', 'DTSTART;VALUE=DATE:20100101', 'RRULE:FREQ=DAILY;COUNT=10', 'SUMMARY:Dez dias']);
    expect(parseICal(count, { timeZone: SP, from: '2026-12-01', to: '2026-12-31' })).toEqual([]);
  });

  it('cada ocorrência é convertida no seu dia (horário de verão de Nova York)', () => {
    // 9h em Nova York: 10h em São Paulo com horário de verão lá (26/10), 11h depois que acaba (02/11).
    const text = ics(['UID:ny', 'DTSTART;TZID=America/New_York:20261026T090000', 'RRULE:FREQ=WEEKLY;COUNT=2', 'SUMMARY:Reunião NY']);
    expect(parseICal(text, { timeZone: SP, from: '2026-10-01', to: '2026-11-30' }).map((e) => `${e.date} ${e.time}`)).toEqual([
      '2026-10-26 10:00',
      '2026-11-02 11:00',
    ]);
  });

  it('noite em outro fuso pode cair no dia seguinte na casa', () => {
    const text = ics(['UID:t', 'DTSTART;TZID=America/Los_Angeles:20261203T210000', 'RRULE:FREQ=WEEKLY;COUNT=2', 'SUMMARY:Jogo']);
    expect(parseICal(text, { timeZone: SP, from: '2026-12-01', to: '2026-12-31' }).map((e) => `${e.date} ${e.time}`)).toEqual([
      '2026-12-04 02:00',
      '2026-12-11 02:00',
    ]);
  });
});

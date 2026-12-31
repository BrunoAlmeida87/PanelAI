import { describe, expect, it } from 'vitest';
import { countdownExtraTimes, countdownView } from '../../src/display/countdown.js';
import { buildDeviceConfig, nextUpdateTimes } from '../../src/display/schedule.js';

describe('contagem regressiva', () => {
  it('conta os dias até a data (Ano Novo)', () => {
    expect(countdownView({ today: '2026-12-29', target: '2027-01-01' })).toEqual({ state: 'future', days: 3, date: '2027-01-01' });
    expect(countdownView({ today: '2026-12-31', target: '2027-01-01' })).toMatchObject({ state: 'future', days: 1 });
    expect(countdownView({ today: '2027-01-01', target: '2027-01-01' })).toMatchObject({ state: 'today', days: 0 });
    expect(countdownView({ today: '2027-01-03', target: '2027-01-01' })).toMatchObject({ state: 'past', days: 2 });
  });

  it('atravessa a mudança de horário sem errar o número', () => {
    expect(countdownView({ today: '2026-10-01', target: '2026-11-15' }).days).toBe(45);
    expect(countdownView({ today: '2026-02-10', target: '2026-03-10' }).days).toBe(28);
  });

  it('todo ano: conta para o próximo quando a data deste ano já passou', () => {
    expect(countdownView({ today: '2026-12-29', target: '2020-03-05', yearly: true })).toEqual({ state: 'future', days: 66, date: '2027-03-05' });
    expect(countdownView({ today: '2027-03-05', target: '2020-03-05', yearly: true })).toMatchObject({ state: 'today' });
    expect(countdownView({ today: '2026-03-01', target: '2020-03-05', yearly: true })).toMatchObject({ state: 'future', days: 4, date: '2026-03-05' });
  });

  it('todo ano: 29/02 vira 28/02 em ano não bissexto', () => {
    expect(countdownView({ today: '2027-02-01', target: '2024-02-29', yearly: true }).date).toBe('2027-02-28');
    expect(countdownView({ today: '2028-02-01', target: '2024-02-29', yearly: true }).date).toBe('2028-02-29');
  });

  it('sem data ou com data errada: pede a data', () => {
    for (const target of ['', null, undefined, '2027-13-40', 'amanhã']) expect(countdownView({ today: '2026-12-29', target }).state).toBe('none');
  });
});

describe('véspera com horas e minutos (31/12/2026)', () => {
  const card = { id: 'c1', type: 'countdown', options: { target: '2027-01-01', lastDayHours: true } };

  it('na véspera mostra horas e minutos até a meia-noite', () => {
    const v = countdownView({ today: '2026-12-31', target: '2027-01-01', now: new Date(2026, 11, 31, 13, 30), hours: true });
    expect(v).toMatchObject({ state: 'hours', hours: 10, minutes: 30 });
    expect(countdownView({ today: '2026-12-31', target: '2027-01-01', now: new Date(2026, 11, 31, 23, 30), hours: true })).toMatchObject({ hours: 0, minutes: 30 });
  });

  it('sem a opção, ou antes da véspera, continua contando dias', () => {
    expect(countdownView({ today: '2026-12-31', target: '2027-01-01', now: new Date(2026, 11, 31, 13, 30) }).state).toBe('future');
    expect(countdownView({ today: '2026-12-30', target: '2027-01-01', now: new Date(2026, 11, 30, 13, 30), hours: true }).state).toBe('future');
  });

  it('horários extras de 10 em 10 minutos só na véspera, até a meia-noite', () => {
    const times = countdownExtraTimes([card], new Date(2026, 11, 31, 13, 16).getTime());
    expect(times[0]).toBe(new Date(2026, 11, 31, 13, 20).getTime());
    expect(times[1] - times[0]).toBe(10 * 60_000);
    expect(times.at(-1)).toBe(new Date(2027, 0, 1, 0, 0).getTime());
    expect(times).toHaveLength(65 + 31 - 4); // de 10 em 10, mais de minuto em minuto de 23:30 a 00:00 (4 coincidem)
    expect(times.filter((t) => t >= new Date(2026, 11, 31, 23, 30).getTime())).toHaveLength(31);
    expect(times).toContain(new Date(2026, 11, 31, 23, 59).getTime());
    expect(times).not.toContain(new Date(2026, 11, 31, 23, 29).getTime());
    expect(countdownExtraTimes([card], new Date(2026, 11, 30, 20, 0).getTime())).toEqual([]);
    expect(countdownExtraTimes([card], new Date(2027, 0, 1, 0, 10).getTime())).toEqual([]);
    expect(countdownExtraTimes([{ ...card, options: { target: '2027-01-01' } }], new Date(2026, 11, 31, 13, 16).getTime())).toEqual([]);
  });

  it('a agenda da tela soma os horários extras', () => {
    const from = new Date(2026, 11, 31, 13, 16).getTime();
    const extraTimes = countdownExtraTimes([card], from);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const next = nextUpdateTimes({ times: ['06:00'], timeZone: tz, extraTimes }, from);
    expect(next).toEqual(extraTimes.slice(0, 24));
    const late = new Date(2026, 11, 31, 23, 35).getTime();
    const tail = nextUpdateTimes({ times: ['06:00'], timeZone: tz, extraTimes: countdownExtraTimes([card], late) }, late);
    expect(tail[0]).toBe(new Date(2026, 11, 31, 23, 36).getTime());
    expect(tail).toHaveLength(24);
    expect(tail[23]).toBe(new Date(2026, 11, 31, 23, 59).getTime());
    expect(buildDeviceConfig({ device: { times: ['06:00'], timeZone: tz, extraTimes }, nowMs: from, width: 800, height: 480 }).proximas[0]).toBe(Math.floor(extraTimes[0] / 1000));
  });
});

import { describe, expect, it } from 'vitest';
import { countdownView } from '../../src/display/countdown.js';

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

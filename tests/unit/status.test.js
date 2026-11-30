import { describe, expect, it } from 'vitest';
import { BATTERY_ALERT, LOW_BATTERY, STALE_HOURS, batteryAlert, compareVersions, normalizeScreenStatus, screenStatusSummary } from '../../src/display/status.js';

const NOW = Date.UTC(2026, 10, 28, 15);
const H = 3_600_000;

describe('situação da tela e-ink', () => {
  it('lê o documento gravado pelo aparelho', () => {
    expect(normalizeScreenStatus({ bateria: 87, volts: 3.912, versao: '1.8.0', falhas: 0, em: NOW })).toEqual({
      battery: 87,
      volts: 3.91,
      version: '1.8.0',
      failures: 0,
      seenAt: NOW,
    });
    // Sem leitura de bateria (-1) ou dados estranhos: nada quebra.
    expect(normalizeScreenStatus({ bateria: -1, volts: 'x', versao: 5, falhas: -3, em: null })).toEqual({
      battery: null,
      volts: null,
      version: null,
      failures: 0,
      seenAt: null,
    });
    expect(normalizeScreenStatus(null)).toBeNull();
  });

  it('avisa bateria fraca e tela sumida', () => {
    const v = { versao: '1.8.0' };
    expect(screenStatusSummary({ ...v, bateria: 64, em: NOW - H }, NOW).level).toBe('ok');
    expect(screenStatusSummary({ ...v, bateria: LOW_BATTERY - 1, em: NOW - H }, NOW).level).toBe('low');
    expect(screenStatusSummary({ ...v, bateria: LOW_BATTERY, em: NOW - H }, NOW).level).toBe('ok');
    expect(screenStatusSummary({ ...v, bateria: 90, em: NOW - (STALE_HOURS + 1) * H }, NOW).level).toBe('stale');
    // Sumida vale mais que bateria fraca (a última leitura pode estar velha).
    expect(screenStatusSummary({ ...v, bateria: 5, em: NOW - 20 * H }, NOW).level).toBe('stale');
    // Registro criado pelo app (sem versão): a tela ainda não deu notícia.
    expect(screenStatusSummary({ bateria: -1, volts: 0, versao: '', falhas: 0, em: NOW }, NOW).level).toBe('none');
    expect(screenStatusSummary(null, NOW)).toMatchObject({ level: 'none', battery: null });
    expect(screenStatusSummary({ versao: '1.8.0' }, NOW)).toMatchObject({ level: 'none', version: '1.8.0' });
  });

  it('compara versões do programa', () => {
    expect(compareVersions('1.8.0', '1.8.0')).toBe(0);
    expect(compareVersions('1.8.0', '1.10.0')).toBe(-1);
    expect(compareVersions('1.9.1', '1.9.0')).toBe(1);
    expect(compareVersions('1.7.0+b5cc39d', '1.8.0')).toBe(-1);
    expect(compareVersions(null, '1.0.0')).toBe(-1);
  });
});

describe('aviso de bateria baixa (janela na frente de tudo)', () => {
  const doc = (bateria, em = NOW - H) => ({ bateria, volts: 3.5, versao: '1.8.1', falhas: 0, em });

  it(`avisa abaixo de ${BATTERY_ALERT}%`, () => {
    expect(batteryAlert(doc(14), NOW)).toEqual({ battery: 14, seenAt: NOW - H, stale: false });
    expect(batteryAlert(doc(BATTERY_ALERT), NOW)).toBeNull();
    expect(batteryAlert(doc(80), NOW)).toBeNull();
  });

  it('não avisa sem notícia da tela nem sem leitura da bateria', () => {
    expect(batteryAlert(null, NOW)).toBeNull();
    expect(batteryAlert({ bateria: 5, versao: '', em: NOW }, NOW)).toBeNull(); // registro criado pelo app
    expect(batteryAlert(doc(-1), NOW)).toBeNull();
  });

  it('depois de "Entendi", só volta em 24 horas', () => {
    expect(batteryAlert(doc(10), NOW, NOW - 23 * H)).toBeNull();
    expect(batteryAlert(doc(10), NOW, NOW - 25 * H)).toMatchObject({ battery: 10 });
  });

  it('sem notícia há muito tempo, avisa que pode ter descarregado', () => {
    expect(batteryAlert(doc(8, NOW - (STALE_HOURS + 1) * H), NOW)).toMatchObject({ battery: 8, stale: true });
  });
});

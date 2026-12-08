import { describe, expect, it } from 'vitest';
import {
  CHECK_OPTIONS,
  DEFAULT_DISPLAY_DEVICE,
  MAX_TIMES,
  PUBLISH_CODE_LENGTH,
  BUTTON_OPTIONS,
  SCREEN_KEYS,
  buttonImageFile,
  keyLayoutField,
  buildDeviceConfig,
  checkWindows,
  describeUpdate,
  formatTimes,
  inCheckWindow,
  isValidPublishCode,
  newPublishCode,
  nextUpdateTimes,
  normalizeDisplayDevice,
  reportEndpoint,
  normalizeTime,
  normalizeTimes,
  PREPARE_LEAD_MS,
  nextPrepareTime,
  publishUrl,
  renderMoment,
  slotImageFile,
  zonedDateISO,
  zonedParts,
  zonedTimeToMs,
} from '../../src/display/schedule.js';

const SP = 'America/Sao_Paulo'; // UTC−3, sem horário de verão
const NY = 'America/New_York'; // com horário de verão
// 24/11/2026 10:00 em São Paulo = 13:00 UTC
const NOW = Date.UTC(2026, 10, 24, 13, 0);
const iso = (ms) => new Date(ms).toISOString();

describe('agenda da tela: validação', () => {
  it('normaliza horários', () => {
    expect(normalizeTime('6:00')).toBe('06:00');
    expect(normalizeTime(' 18:30 ')).toBe('18:30');
    expect(normalizeTime('24:00')).toBeNull();
    expect(normalizeTime('12:60')).toBeNull();
    expect(normalizeTime('meio-dia')).toBeNull();
    expect(normalizeTimes(['18:00', '6:00', '06:00', 'x', null])).toEqual(['06:00', '18:00']);
    const many = Array.from({ length: 12 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
    expect(normalizeTimes(many)).toHaveLength(MAX_TIMES);
  });

  it('dados antigos ou inválidos viram o padrão, sem perder o que é válido', () => {
    const padrao = { checkMinutes: 10, autoGenerate: true, requestedAt: 0, key1LayoutId: null, key2LayoutId: null, buttonMinutes: 10, showBattery: true };
    expect(normalizeDisplayDevice(undefined)).toEqual({ times: ['06:00'], timeZone: SP, code: null, ...padrao });
    expect(normalizeDisplayDevice({ times: [], timeZone: 'Lua/Base', code: 'curto' })).toEqual({ times: [], timeZone: SP, code: null, ...padrao });
    const code = 'A'.repeat(PUBLISH_CODE_LENGTH);
    expect(normalizeDisplayDevice({ times: ['7:15'], timeZone: NY, code })).toEqual({ times: ['07:15'], timeZone: NY, code, ...padrao });
  });

  it('conferência de pedidos, geração automática e último pedido', () => {
    expect(normalizeDisplayDevice({ checkMinutes: 15, autoGenerate: false, requestedAt: 1764000000123.7 })).toMatchObject({
      checkMinutes: 15,
      autoGenerate: false,
      requestedAt: 1764000000123,
    });
    expect(normalizeDisplayDevice({ checkMinutes: 0 }).checkMinutes).toBe(0);
    // Valores fora das opções voltam ao padrão.
    expect(normalizeDisplayDevice({ checkMinutes: 7, autoGenerate: 'sim', requestedAt: -5, showBattery: 'não' })).toMatchObject({ checkMinutes: 10, autoGenerate: true, requestedAt: 0, showBattery: true });
    expect(normalizeDisplayDevice({ showBattery: false }).showBattery).toBe(false);
    expect(CHECK_OPTIONS).toContain(normalizeDisplayDevice({}).checkMinutes);
    expect(slotImageFile(1764136800)).toBe('tela-1764136800.png');
  });

  it('tela do botão: layout e tempo (dados estranhos viram "sem tela do botão")', () => {
    expect(normalizeDisplayDevice({ key1LayoutId: 'display_abc123', key2LayoutId: 'display_cal', buttonMinutes: 15 })).toMatchObject({
      key1LayoutId: 'display_abc123',
      key2LayoutId: 'display_cal',
      buttonMinutes: 15,
    });
    expect(normalizeDisplayDevice({ key1LayoutId: '../x', buttonMinutes: 7 })).toMatchObject({ key1LayoutId: null, buttonMinutes: 10 });
    expect(normalizeDisplayDevice({ key2LayoutId: 42 }).key2LayoutId).toBeNull();
    for (const m of BUTTON_OPTIONS) expect(normalizeDisplayDevice({ buttonMinutes: m }).buttonMinutes).toBe(m);
    expect(SCREEN_KEYS.map(buttonImageFile)).toEqual(['tela-botao1.png', 'tela-botao2.png']);
    expect(keyLayoutField(2)).toBe('key2LayoutId');
  });

  it('endereço para a tela mandar a bateria (Firestore, sem login)', () => {
    const code = 'A'.repeat(PUBLISH_CODE_LENGTH);
    expect(reportEndpoint({ projectId: 'house-management-2c5a9', householdId: 'casa_1', code })).toEqual({
      url: 'https://firestore.googleapis.com/v1/projects/house-management-2c5a9/databases/(default)/documents:commit',
      doc: `projects/house-management-2c5a9/databases/(default)/documents/households/casa_1/telaStatus/${code}`,
    });
    expect(reportEndpoint({ projectId: 'demo-panelai', householdId: 'c', code, emulatorHost: '127.0.0.1' }).url).toBe(
      'http://127.0.0.1:8080/v1/projects/demo-panelai/databases/(default)/documents:commit',
    );
    expect(reportEndpoint({ projectId: 'p', householdId: '', code })).toBeNull();
    expect(reportEndpoint({ projectId: 'p', householdId: 'a/b', code })).toBeNull();
    expect(reportEndpoint({ projectId: 'p', householdId: 'c', code: 'curto' })).toBeNull();
    expect(reportEndpoint({ projectId: '', householdId: 'c', code })).toBeNull();
  });

  it('o padrão é congelado (não muda por engano)', () => {
    expect(Object.isFrozen(DEFAULT_DISPLAY_DEVICE)).toBe(true);
    expect(Object.isFrozen(DEFAULT_DISPLAY_DEVICE.times)).toBe(true);
    const d = normalizeDisplayDevice(undefined);
    d.times.push('07:00');
    expect(DEFAULT_DISPLAY_DEVICE.times).toEqual(['06:00']);
  });

  it('gera códigos secretos longos, só com letras e números, sem viés', () => {
    const a = newPublishCode();
    const b = newPublishCode();
    expect(a).toHaveLength(PUBLISH_CODE_LENGTH);
    expect(isValidPublishCode(a)).toBe(true);
    expect(a).not.toBe(b);
    // Bytes ≥ 248 são descartados; os demais viram letra/número.
    let call = 0;
    const fake = (n) => (call++ === 0 ? new Uint8Array(n).fill(250) : new Uint8Array(n).fill(0));
    expect(newPublishCode(fake)).toBe('A'.repeat(PUBLISH_CODE_LENGTH));
  });

  it('monta o endereço da imagem a partir do site', () => {
    expect(publishUrl('https://exemplo.github.io/PanelAI/', 'abc')).toBe('https://exemplo.github.io/PanelAI/tela/abc');
    expect(publishUrl('https://exemplo.github.io/PanelAI', 'abc')).toBe('https://exemplo.github.io/PanelAI/tela/abc');
    expect(publishUrl('https://exemplo.github.io/PanelAI/#/ajustes', 'abc')).toBe('https://exemplo.github.io/PanelAI/tela/abc');
  });
});

describe('agenda da tela: fusos', () => {
  it('converte o relógio local do fuso em instante e volta', () => {
    const ms = zonedTimeToMs({ year: 2026, month: 11, day: 24, hour: 6, minute: 0 }, SP);
    expect(iso(ms)).toBe('2026-11-24T09:00:00.000Z');
    expect(zonedParts(ms, SP)).toMatchObject({ year: 2026, month: 11, day: 24, hour: 6, minute: 0 });
    expect(zonedDateISO(Date.UTC(2026, 10, 25, 2, 0), SP)).toBe('2026-11-24'); // 23:00 do dia 24 em SP
  });

  it('acerta o horário de verão (Nova York)', () => {
    // Antes (EDT, UTC−4) e depois (EST, UTC−5) da virada de 1/11/2026.
    expect(iso(zonedTimeToMs({ year: 2026, month: 10, day: 31, hour: 6, minute: 0 }, NY))).toBe('2026-10-31T10:00:00.000Z');
    expect(iso(zonedTimeToMs({ year: 2026, month: 11, day: 2, hour: 6, minute: 0 }, NY))).toBe('2026-11-02T11:00:00.000Z');
    // 02:30 não existe no dia em que o relógio pula (8/3/2026): cai depois do pulo.
    const gap = zonedTimeToMs({ year: 2026, month: 3, day: 8, hour: 2, minute: 30 }, NY);
    expect(zonedParts(gap, NY).hour).toBe(3);
  });
});

describe('agenda da tela: próximas atualizações', () => {
  const device = { times: ['06:00', '18:00'], timeZone: SP };

  it('lista as próximas em ordem, a partir de agora', () => {
    const next = nextUpdateTimes(device, NOW, { limit: 4 }).map(iso);
    expect(next).toEqual(['2026-11-24T21:00:00.000Z', '2026-11-25T09:00:00.000Z', '2026-11-25T21:00:00.000Z', '2026-11-26T09:00:00.000Z']);
  });

  it('um horário exatamente agora já passou', () => {
    const at18 = Date.UTC(2026, 10, 24, 21, 0);
    expect(iso(nextUpdateTimes(device, at18, { limit: 1 })[0])).toBe('2026-11-25T09:00:00.000Z');
  });

  it('sem horários, não há próximas', () => {
    expect(nextUpdateTimes({ times: [] }, NOW)).toEqual([]);
  });

  it('cobre vários dias (o aparelho tem reserva se ficar sem internet)', () => {
    const list = nextUpdateTimes({ times: ['06:00'], timeZone: SP }, NOW);
    expect(list.length).toBeGreaterThanOrEqual(7);
    for (let i = 1; i < list.length; i++) expect(list[i] - list[i - 1]).toBe(86_400_000);
  });

  it('perto de um horário, a imagem é gerada "para" ele (meia-noite mostra o dia novo)', () => {
    const midnight = { times: ['00:00'], timeZone: SP };
    const at2340 = Date.UTC(2026, 10, 25, 2, 40); // 23:40 do dia 24 em SP
    const moment = renderMoment(midnight, at2340);
    expect(zonedDateISO(moment, SP)).toBe('2026-11-25');
    // Longe do próximo horário: vale o relógio de agora.
    expect(renderMoment(midnight, NOW)).toBe(NOW);
    expect(renderMoment({ times: [] }, NOW)).toBe(NOW);
  });

  it('o despertador do GitHub refaz a imagem 10 minutos antes de cada horário', () => {
    const at = (h, m = 0, s = 0) => Date.UTC(2026, 10, 24, h + 3, m, s); // hora de SP no dia 24
    // 10:00 → próxima às 18:00: gerar às 17:50.
    expect(nextPrepareTime(device, NOW)).toBe(at(17, 50));
    expect(PREPARE_LEAD_MS).toBe(10 * 60_000);
    // A geração das 17:50 terminou às 17:52: a de 18:00 já está pronta, a próxima é antes das 06:00.
    expect(iso(nextPrepareTime(device, at(17, 52)))).toBe('2026-11-25T08:50:00.000Z');
    // Faltando pouco para o "antes" (menos de 1 minuto): essa geração já serve.
    expect(iso(nextPrepareTime(device, at(17, 49, 30)))).toBe('2026-11-25T08:50:00.000Z');
    expect(nextPrepareTime(device, at(17, 48))).toBe(at(17, 50));
    // Sem horários: nada a preparar.
    expect(nextPrepareTime({ times: [] }, NOW)).toBeNull();
    // Um horário só por dia, já perto: vai para o do dia seguinte.
    expect(iso(nextPrepareTime({ times: ['10:05'], timeZone: SP }, NOW))).toBe('2026-11-25T12:55:00.000Z');
    // Vários horários colados, todos perto demais: procura além deles.
    expect(nextPrepareTime({ times: ['10:01', '10:05', '10:10', '18:00'], timeZone: SP }, NOW)).toBe(at(17, 50));
    const colados = ['10:01', '10:02', '10:03', '10:04', '10:05', '10:06', '10:07', '10:08'];
    expect(iso(nextPrepareTime({ times: colados, timeZone: SP }, NOW))).toBe('2026-11-25T12:51:00.000Z');
  });

  it('monta o config.json do aparelho (contrato com esphome/panelai-tela.yaml)', () => {
    const pedido = Date.UTC(2026, 10, 24, 12, 30);
    const cfg = buildDeviceConfig({ device: { ...device, requestedAt: pedido }, nowMs: NOW, referenceMs: NOW + 1000, width: 800, height: 480, limit: 3 });
    expect(cfg).toMatchObject({
      versao: 4,
      gerado: NOW / 1000,
      referencia: NOW / 1000 + 1,
      horarios: ['06:00', '18:00'],
      fuso: SP,
      proximas: [Date.UTC(2026, 10, 24, 21) / 1000, Date.UTC(2026, 10, 25, 9) / 1000, Date.UTC(2026, 10, 25, 21) / 1000],
      pedido: pedido / 1000,
      conferir_cada: 600,
      botao1: 0,
      botao2: 0,
      botao_por: 600,
      relatorio: '',
      relatorio_doc: '',
      bateria_tela: 1,
      largura: 800,
      altura: 480,
    });
    // Com a tela do botão publicada e o endereço da bateria.
    const report = { url: 'https://x/v1/db:commit', doc: 'projects/p/databases/(default)/documents/households/c/telaStatus/abc' };
    const comBotao = buildDeviceConfig({ device: { ...device, buttonMinutes: 5 }, nowMs: NOW, width: 800, height: 480, buttons: [2], report });
    expect(comBotao).toMatchObject({ botao1: 0, botao2: 1, botao_por: 300, relatorio: report.url, relatorio_doc: report.doc });
    // Bateria escondida no canto da tela (opção de Configurações → Tela e-ink).
    expect(buildDeviceConfig({ device: { ...device, showBattery: false }, nowMs: NOW, width: 800, height: 480 }).bateria_tela).toBe(0);
    // Janelas de conferência: hoje (já começou) e os próximos dias, das 6h às 23h em SP.
    expect(cfg.conferir.slice(0, 4)).toEqual([Date.UTC(2026, 10, 24, 9) / 1000, Date.UTC(2026, 10, 25, 2) / 1000, Date.UTC(2026, 10, 25, 9) / 1000, Date.UTC(2026, 10, 26, 2) / 1000]);
    expect(cfg.conferir).toHaveLength(16);
    // Conferência desligada: sem janelas.
    const off = buildDeviceConfig({ device: { ...device, checkMinutes: 0 }, nowMs: NOW, width: 800, height: 480 });
    expect(off.conferir_cada).toBe(0);
    expect(off.conferir).toEqual([]);
  });

  it('janelas de conferência pulam o dia que já terminou', () => {
    // 23:30 em SP: a janela de hoje acabou às 23:00; a primeira é a de amanhã.
    const tarde = Date.UTC(2026, 10, 25, 2, 30);
    const w = checkWindows({ checkMinutes: 10, timeZone: SP }, tarde, { days: 2 });
    expect(w).toEqual([Date.UTC(2026, 10, 25, 9) / 1000, Date.UTC(2026, 10, 26, 2) / 1000]);
  });

  it('sabe se agora a tela está conferindo pedidos', () => {
    const dev = { checkMinutes: 10, timeZone: SP };
    expect(inCheckWindow(dev, NOW)).toBe(true); // 10:00
    expect(inCheckWindow(dev, Date.UTC(2026, 10, 24, 8, 59))).toBe(false); // 05:59
    expect(inCheckWindow(dev, Date.UTC(2026, 10, 24, 9, 0))).toBe(true); // 06:00
    expect(inCheckWindow(dev, Date.UTC(2026, 10, 25, 2, 0))).toBe(false); // 23:00
    expect(inCheckWindow({ ...dev, checkMinutes: 0 }, NOW)).toBe(false);
  });

  it('descreve as próximas para a tela de Configurações', () => {
    expect(describeUpdate(Date.UTC(2026, 10, 24, 21), NOW, SP)).toBe('hoje às 18:00');
    expect(describeUpdate(Date.UTC(2026, 10, 25, 9), NOW, SP)).toBe('amanhã às 06:00');
    expect(describeUpdate(Date.UTC(2026, 10, 23, 8, 47), NOW, SP)).toBe('ontem às 05:47');
    expect(describeUpdate(Date.UTC(2026, 10, 26, 9), NOW, SP)).toBe('qui, 26/11 às 06:00');
    expect(formatTimes(['18:00', '06:00', '12:00'])).toBe('06:00, 12:00 e 18:00');
    expect(formatTimes(['06:00'])).toBe('06:00');
    expect(formatTimes([])).toBe('');
  });
});

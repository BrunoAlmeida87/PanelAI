// Agenda da tela física (kit TRMNL 7,5" DIY com o programa do PanelAI) e endereço de publicação da imagem.
//
// Funções puras, sem navegador: usadas pelo app (Configurações → Tela e-ink) e
// pelo script que gera a imagem no GitHub (scripts/display-png.mjs).
//
// Os horários são do relógio da casa (fuso `timeZone`, ex.: America/Sao_Paulo).
// O aparelho recebe as próximas atualizações já convertidas em segundos UTC
// (epoch), então não precisa saber de fuso nem de horário de verão.
//
// Formato guardado em settings.displayDevice:
//   { times: ['06:00', '18:00'], timeZone: 'America/Sao_Paulo', code: 'Ab3…' | null,
//     checkMinutes: 10, autoGenerate: true, requestedAt: 0, key1LayoutId: null, key2LayoutId: null,
//     buttonMinutes: 10 }
//   - times: horários de atualização (HH:MM, sem repetição, em ordem). Vazio =
//     a tela só atualiza quando alguém aperta o botão do aparelho.
//   - code: código secreto do endereço da imagem. null = publicação desligada.
//   - checkMinutes: de quanto em quanto tempo a tela confere se alguém pediu
//     "Atualizar a tela agora" (só das 6h às 23h; 0 = não confere).
//   - autoGenerate: o site pede uma imagem nova ao GitHub quando algo muda.
//   - requestedAt: quando alguém tocou em "Atualizar a tela agora" (ms; 0 = nunca).
//   - key1LayoutId, key2LayoutId: layout que aparece ao apertar o KEY1 / o KEY2 do
//     aparelho, escolhido no editor do Display. null = aquele botão só atualiza a tela.
//   - buttonMinutes: quanto tempo a tela do botão fica antes de voltar à principal.

export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';
export const MAX_TIMES = 8;
export const PUBLISH_CODE_LENGTH = 32;

/** Pasta (no site publicado) onde ficam as imagens: <site>/tela/<código>/… */
export const PUBLISH_DIR = 'tela';
export const IMAGE_FILE = 'tela.png';
export const CONFIG_FILE = 'config.json';
/** Imagem pronta para um horário de atualização (segundos UTC): tela-1764136800.png. */
export const slotImageFile = (sec) => `tela-${sec}.png`;
/** Botões do aparelho que mostram uma tela própria (KEY1 e KEY2). */
export const SCREEN_KEYS = [1, 2];
/** Imagem da tela de um botão (1 = KEY1, 2 = KEY2): tela-botao1.png. */
export const buttonImageFile = (key) => `tela-botao${key}.png`;
/** Campo de displayDevice com o layout de um botão. */
export const keyLayoutField = (key) => `key${key}LayoutId`;
/**
 * Versão do formato do config.json lido pelo aparelho (esphome/panelai-tela.yaml).
 * 2: + pedido, conferir_cada, conferir e as imagens prontas por horário.
 * 3: + botao1, botao2, botao_por (telas dos botões KEY1/KEY2) e relatorio, relatorio_doc (bateria para o PanelAI).
 * 4: + bateria_tela (1 = desenha a bateria no canto da tela; 0 = não desenha; sem o campo = desenha).
 * Os campos das versões anteriores continuam iguais (aparelhos antigos seguem funcionando).
 */
export const DEVICE_CONFIG_VERSION = 4;

/** Quanto tempo a tela do botão pode ficar antes de voltar à principal (minutos). */
export const BUTTON_OPTIONS = [5, 10, 15, 30];

/** De quanto em quanto tempo a tela pode conferir pedidos (minutos; 0 = não confere). */
export const CHECK_OPTIONS = [5, 10, 15, 30, 0];
/** A tela só confere pedidos nesse horário do dia (no fuso da casa), para poupar bateria. */
export const CHECK_FROM = '06:00';
export const CHECK_UNTIL = '23:00';

// Congelado: entra em DEFAULT_SETTINGS e é compartilhado (nunca alterar no lugar).
export const DEFAULT_DISPLAY_DEVICE = Object.freeze({
  times: Object.freeze(['06:00']),
  timeZone: DEFAULT_TIMEZONE,
  code: null,
  checkMinutes: 10,
  autoGenerate: true,
  requestedAt: 0,
  key1LayoutId: null,
  key2LayoutId: null,
  buttonMinutes: 10,
  showBattery: true,
});

const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const CODE_RE = /^[A-Za-z0-9]{24,64}$/;
const LAYOUT_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const HOUSEHOLD_RE = /^[A-Za-z0-9_-]{1,128}$/;
const TIME_RE = /^(\d{1,2}):(\d{2})$/;
const DAY_MS = 86_400_000;
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const pad = (n) => String(n).padStart(2, '0');

// ---------- Validação ----------

/** "6:00" → "06:00". Devolve null se não for um horário válido. */
export function normalizeTime(value) {
  const m = TIME_RE.exec(String(value ?? '').trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return `${pad(hour)}:${pad(minute)}`;
}

/** Horários válidos, sem repetição, em ordem (no máximo MAX_TIMES). */
export function normalizeTimes(list) {
  const set = new Set();
  for (const t of Array.isArray(list) ? list : []) {
    const n = normalizeTime(t);
    if (n) set.add(n);
  }
  return [...set].sort().slice(0, MAX_TIMES);
}

export function isValidTimeZone(tz) {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const validLayoutId = (id) => (typeof id === 'string' && LAYOUT_ID_RE.test(id) ? id : null);

/**
 * Configuração da tela com o pedido "atualizar a tela" do assistente (meta/agentScreen,
 * docs/ASSISTENTE.md): vale o pedido mais recente entre o das pessoas (displayDevice.requestedAt)
 * e o do assistente, que não grava as configurações da casa.
 */
export function deviceWithAgentRequest(device, agentRequestedAt) {
  const d = normalizeDisplayDevice(device);
  const a = Number(agentRequestedAt);
  return Number.isFinite(a) && a > d.requestedAt ? { ...d, requestedAt: Math.floor(a) } : d;
}

export const isValidPublishCode = (code) => typeof code === 'string' && CODE_RE.test(code);

/** Configuração da tela sempre num formato válido (dados antigos ou incompletos viram o padrão). */
export function normalizeDisplayDevice(device) {
  const d = device && typeof device === 'object' ? device : {};
  const requested = Number(d.requestedAt);
  return {
    times: Array.isArray(d.times) ? normalizeTimes(d.times) : [...DEFAULT_DISPLAY_DEVICE.times],
    timeZone: isValidTimeZone(d.timeZone) ? d.timeZone : DEFAULT_TIMEZONE,
    code: isValidPublishCode(d.code) ? d.code : null,
    checkMinutes: CHECK_OPTIONS.includes(d.checkMinutes) ? d.checkMinutes : DEFAULT_DISPLAY_DEVICE.checkMinutes,
    autoGenerate: typeof d.autoGenerate === 'boolean' ? d.autoGenerate : DEFAULT_DISPLAY_DEVICE.autoGenerate,
    requestedAt: Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : 0,
    key1LayoutId: validLayoutId(d.key1LayoutId),
    key2LayoutId: validLayoutId(d.key2LayoutId),
    buttonMinutes: BUTTON_OPTIONS.includes(d.buttonMinutes) ? d.buttonMinutes : DEFAULT_DISPLAY_DEVICE.buttonMinutes,
    showBattery: typeof d.showBattery === 'boolean' ? d.showBattery : DEFAULT_DISPLAY_DEVICE.showBattery,
  };
}

/** Fuso do aparelho em que o app está aberto (ou o padrão). */
export function localTimeZone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(tz) ? tz : DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/**
 * Código secreto do endereço da imagem: 32 letras e números (~190 bits).
 * Usa o gerador criptográfico; o descarte dos bytes ≥ 248 evita viés.
 * `randomBytes` pode ser trocado nos testes.
 */
export function newPublishCode(randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  let out = '';
  while (out.length < PUBLISH_CODE_LENGTH) {
    for (const b of randomBytes(PUBLISH_CODE_LENGTH)) {
      if (b < 248 && out.length < PUBLISH_CODE_LENGTH) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
    }
  }
  return out;
}

/** Endereço base da imagem para o aparelho: <site>/tela/<código> (sem barra no fim). */
export function publishUrl(siteUrl, code) {
  return `${String(siteUrl).replace(/[#?].*$/, '').replace(/\/?$/, '/')}${PUBLISH_DIR}/${code}`;
}

// ---------- Fusos horários ----------

const formatters = new Map();
function formatter(timeZone) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Data e hora do relógio local, no fuso, de um instante (ms). */
export function zonedParts(ms, timeZone) {
  const p = {};
  for (const { type, value } of formatter(timeZone).formatToParts(new Date(ms))) p[type] = value;
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: Number(p.hour) % 24, minute: Number(p.minute), second: Number(p.second) };
}

/** Diferença (ms) entre o relógio do fuso e o UTC naquele instante. */
function offsetAt(ms, timeZone) {
  const p = zonedParts(ms, timeZone);
  const wholeSecond = ms - (((ms % 1000) + 1000) % 1000);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - wholeSecond;
}

/**
 * Instante (ms) de uma data e hora do relógio local no fuso. Duas passadas
 * acertam a virada do horário de verão; um horário que não existe (o relógio
 * pula, ex.: 02:30 no dia em que vai de 02:00 para 03:00) cai depois do pulo.
 */
export function zonedTimeToMs({ year, month, day, hour = 0, minute = 0 }, timeZone) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const a = guess - offsetAt(guess, timeZone);
  const b = guess - offsetAt(a, timeZone);
  if (a === b) return a;
  // Perto da virada: fica com o candidato cujo relógio local é o pedido.
  for (const ms of [b, a]) {
    const p = zonedParts(ms, timeZone);
    if (p.hour === hour && p.minute === minute) return ms;
  }
  return Math.max(a, b);
}

/** "YYYY-MM-DD" do instante no fuso. */
export function zonedDateISO(ms, timeZone) {
  const p = zonedParts(ms, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

// ---------- Agenda ----------

/**
 * Próximas atualizações (ms, em ordem) depois de `fromMs`, para os próximos
 * `days` dias, no máximo `limit` itens.
 */
export function nextUpdateTimes(device, fromMs, { days = 8, limit = 24 } = {}) {
  const { times, timeZone } = normalizeDisplayDevice(device);
  // Horários extras vindos da página (ex.: véspera de uma contagem regressiva com horas), em ms.
  const extra = Array.isArray(device?.extraTimes) ? device.extraTimes.filter((t) => Number.isFinite(t) && t > fromMs) : [];
  if (!times.length && !extra.length) return [];
  const start = zonedParts(fromMs, timeZone);
  const out = new Set(extra.map(Math.floor));
  for (let d = 0; d <= days; d++) {
    // Conta os dias em UTC para não depender do fuso de quem roda o código.
    const day = new Date(Date.UTC(start.year, start.month - 1, start.day + d));
    for (const t of times) {
      const [hour, minute] = t.split(':').map(Number);
      const ms = zonedTimeToMs({ year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate(), hour, minute }, timeZone);
      if (ms > fromMs) out.add(ms);
    }
  }
  return [...out].sort((a, b) => a - b).slice(0, limit);
}

/**
 * Janelas em que a tela confere pedidos de "Atualizar a tela agora", para os
 * próximos `days` dias: [início, fim, início, fim, …] em segundos UTC (das
 * CHECK_FROM às CHECK_UNTIL no fuso da casa). Vazio se a conferência está desligada.
 */
export function checkWindows(device, fromMs, { days = 8 } = {}) {
  const dev = normalizeDisplayDevice(device);
  if (!dev.checkMinutes) return [];
  const start = zonedParts(fromMs, dev.timeZone);
  const [fh, fm] = CHECK_FROM.split(':').map(Number);
  const [uh, um] = CHECK_UNTIL.split(':').map(Number);
  const out = [];
  for (let d = 0; d < days; d++) {
    const day = new Date(Date.UTC(start.year, start.month - 1, start.day + d));
    const ymd = { year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate() };
    const ini = zonedTimeToMs({ ...ymd, hour: fh, minute: fm }, dev.timeZone);
    const fim = zonedTimeToMs({ ...ymd, hour: uh, minute: um }, dev.timeZone);
    if (fim > fromMs) out.push(Math.floor(ini / 1000), Math.floor(fim / 1000));
  }
  return out;
}

/** Agora é horário de a tela conferir pedidos (das CHECK_FROM às CHECK_UNTIL no fuso da casa)? */
export function inCheckWindow(device, ms) {
  const dev = normalizeDisplayDevice(device);
  if (!dev.checkMinutes) return false;
  const p = zonedParts(ms, dev.timeZone);
  const hm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  return hm >= CHECK_FROM && hm < CHECK_UNTIL;
}

/**
 * Momento que a imagem representa. Se a próxima atualização está perto
 * (dentro de `windowMs`), a imagem já é gerada "para" ela: uma tela que
 * atualiza à meia-noite mostra o cardápio do dia novo, não o da véspera.
 */
export function renderMoment(device, nowMs, windowMs = 60 * 60_000) {
  const next = nextUpdateTimes(device, nowMs, { limit: 1 })[0];
  return next != null && next - nowMs <= windowMs ? next : nowMs;
}

/**
 * Antecedência com que o GitHub refaz a imagem antes de cada horário (workflow
 * .github/workflows/despertador.yml): dá tempo de gerar e publicar (~3 min) com folga,
 * e a imagem sai com tudo o que mudou até ali, mesmo que ninguém tenha aberto o app.
 */
export const PREPARE_LEAD_MS = 10 * 60_000;

/**
 * Quando o GitHub deve gerar a próxima imagem (ms), para o próximo horário da tela sair
 * com os dados mais novos: PREPARE_LEAD_MS antes dele. Pula o horário cujo "antes" já
 * passou (ou está a menos de `marginMs`): a geração que acabou de terminar já serve para
 * ele. null = sem horários (a tela só atualiza pelo botão).
 */
export function nextPrepareTime(device, nowMs, { leadMs = PREPARE_LEAD_MS, marginMs = 60_000 } = {}) {
  // Todos os próximos (até 24, uns 3 dias): vários horários colados podem estar todos perto demais.
  for (const slot of nextUpdateTimes(device, nowMs)) {
    if (slot - leadMs > nowMs + marginMs) return slot - leadMs;
  }
  return null;
}

/**
 * Para onde o aparelho manda a bateria: o documento households/<casa>/telaStatus/<código>
 * no Firestore, gravado pela API REST (documents:commit), sem login. As regras
 * (firestore.rules) só aceitam bateria, tensão, versão e falhas, com a hora do servidor.
 * Com o emulador (testes), o endereço é o do emulador. null se faltar algum dado.
 */
export function reportEndpoint({ projectId, householdId, code, emulatorHost = '' }) {
  if (!projectId || !/^[a-z0-9-]{1,64}$/.test(projectId) || !HOUSEHOLD_RE.test(householdId ?? '') || !isValidPublishCode(code)) return null;
  const base = emulatorHost ? `http://${emulatorHost}:8080` : 'https://firestore.googleapis.com';
  const db = `projects/${projectId}/databases/(default)/documents`;
  return { url: `${base}/v1/${db}:commit`, doc: `${db}/households/${householdId}/${SCREEN_STATUS_COLLECTION}/${code}` };
}

/** Coleção (dentro da casa) com a situação da tela, escrita pelo próprio aparelho. */
export const SCREEN_STATUS_COLLECTION = 'telaStatus';

/**
 * Conteúdo do config.json lido pelo aparelho a cada vez que acorda.
 * Os nomes dos campos são parte do contrato com esphome/panelai-tela.yaml:
 * mudar algum exige mudar o aparelho também (e subir DEVICE_CONFIG_VERSION).
 *  - buttons: botões (1, 2) cuja imagem (buttonImageFile) foi publicada;
 *  - report: { url, doc } de reportEndpoint (ou null: o aparelho não manda a bateria).
 */
export function buildDeviceConfig({ device, nowMs, referenceMs = nowMs, width, height, limit = 24, buttons = [], report = null }) {
  const dev = normalizeDisplayDevice(device);
  const sec = (ms) => Math.floor(ms / 1000);
  return {
    versao: DEVICE_CONFIG_VERSION,
    gerado: sec(nowMs),
    referencia: sec(referenceMs),
    horarios: dev.times,
    fuso: dev.timeZone,
    // Cada horário daqui tem a sua imagem pronta: tela-<horário>.png (slotImageFile).
    proximas: nextUpdateTimes(device, nowMs, { limit }).map(sec),
    // Último "Atualizar a tela agora" (segundos UTC; 0 = nunca). A tela redesenha quando muda.
    pedido: sec(dev.requestedAt),
    // De quanto em quanto tempo conferir pedidos (segundos; 0 = não confere) e em que janelas.
    conferir_cada: dev.checkMinutes * 60,
    conferir: checkWindows(dev, nowMs),
    // Telas dos botões: 1 = tela-botao1.png (KEY1) / tela-botao2.png (KEY2) publicada; por quanto tempo ficam (s).
    botao1: buttons.includes(1) ? 1 : 0,
    botao2: buttons.includes(2) ? 1 : 0,
    botao_por: dev.buttonMinutes * 60,
    // Para onde mandar a bateria (vazio = não manda).
    relatorio: report?.url ?? '',
    relatorio_doc: report?.doc ?? '',
    // Bateria no canto de baixo da tela (1 = mostra). A tela manda a bateria para o app do mesmo jeito.
    bateria_tela: dev.showBattery ? 1 : 0,
    largura: width,
    altura: height,
  };
}

/** "hoje às 18:00", "amanhã às 06:00", "ontem às 05:47" ou "qua, 26/11 às 06:00". */
export function describeUpdate(ms, nowMs, timeZone) {
  const p = zonedParts(ms, timeZone);
  const today = zonedParts(nowMs, timeZone);
  const dayDiff = Math.round((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(today.year, today.month - 1, today.day)) / DAY_MS);
  const hm = `${pad(p.hour)}:${pad(p.minute)}`;
  if (dayDiff === 0) return `hoje às ${hm}`;
  if (dayDiff === 1) return `amanhã às ${hm}`;
  if (dayDiff === -1) return `ontem às ${hm}`;
  const weekday = WEEKDAYS[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()];
  return `${weekday}, ${pad(p.day)}/${pad(p.month)} às ${hm}`;
}

/** "06:00", "06:00 e 18:00", "06:00, 12:00 e 18:00". */
export function formatTimes(times) {
  const list = normalizeTimes(times);
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`;
}

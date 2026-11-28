// Agendas do Google (ou de outro serviço) no calendário da casa, pelo "endereço secreto
// no formato iCal" de cada agenda. Funções puras: a validação do endereço (aba
// Calendário) e a leitura do arquivo .ics (feita na tela pronta, quando o gerador da
// imagem no GitHub entrega o texto baixado; o navegador do app não consegue baixar o
// arquivo do Google, que não libera CORS).
//
// Entende o básico que o Google Agenda usa: eventos com horário ou de dia inteiro,
// vários dias, fuso (TZID ou UTC), repetição (RRULE: diária, semanal, mensal, anual,
// com INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY), datas puladas (EXDATE), ocorrência
// alterada (RECURRENCE-ID) e cancelados (STATUS:CANCELLED).

import { zonedParts, zonedTimeToMs, isValidTimeZone } from './schedule.js';

export const MAX_CALENDARS = 5;
/** Arquivos maiores que isso são cortados (agenda com anos de histórico). */
export const MAX_ICAL_CHARS = 4_000_000;
/** No máximo tantas ocorrências por agenda (proteção contra repetições sem fim). */
export const MAX_OCCURRENCES = 3000;

// ---------- Endereço da agenda ----------

/** "webcal://…" vira "https://…"; espaços somem. */
export function cleanCalendarUrl(url) {
  return String(url ?? '')
    .trim()
    .replace(/^webcal:\/\//i, 'https://');
}

export function validateCalendarInput({ name, url }) {
  if (!String(name ?? '').trim()) return 'Dê um nome para a agenda (ex.: "Agenda do Bruno").';
  const u = cleanCalendarUrl(url);
  let parsed;
  try {
    parsed = new URL(u);
  } catch {
    return 'Cole o endereço completo (começa com https://).';
  }
  if (parsed.protocol !== 'https:') return 'O endereço precisa começar com https://.';
  if (parsed.hostname === 'calendar.google.com' && !parsed.pathname.includes('/ical/')) {
    return 'Esse é o link de compartilhar. Use o "Endereço secreto no formato iCal" (termina em .ics).';
  }
  if (!/\.ics$/i.test(parsed.pathname) && !parsed.pathname.includes('/ical/')) return 'Esse não parece um endereço de agenda (.ics).';
  return null;
}

/** Lista guardada em meta/calendars num formato seguro. */
export function normalizeCalendarList(list) {
  return (Array.isArray(list) ? list : [])
    .filter((c) => c && typeof c.url === 'string' && !validateCalendarInput({ name: c.name || 'Agenda', url: c.url }))
    .slice(0, MAX_CALENDARS)
    .map((c) => ({ id: String(c.id ?? ''), name: String(c.name || 'Agenda').trim().slice(0, 40), url: cleanCalendarUrl(c.url), addedBy: String(c.addedBy ?? '').slice(0, 40) }));
}

/** Mostra só o começo do endereço (o resto é a chave da agenda): "calendar.google.com/…". */
export function maskCalendarUrl(url) {
  try {
    return `${new URL(cleanCalendarUrl(url)).hostname}/…`;
  } catch {
    return '…';
  }
}

// ---------- Leitura do arquivo .ics ----------

/** Junta as linhas dobradas (continuação começa com espaço ou tab). */
function unfold(text) {
  return String(text ?? '')
    .slice(0, MAX_ICAL_CHARS)
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
}

const unescapeText = (v) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

/** "DTSTART;TZID=America/Sao_Paulo:20261203T150000" → { name, params, value }. */
function parseLine(line) {
  const colon = indexOfUnquoted(line, ':');
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [name, ...rest] = head.split(';');
  const params = {};
  for (const p of rest) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value };
}

function indexOfUnquoted(s, ch) {
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') quoted = !quoted;
    else if (s[i] === ch && !quoted) return i;
  }
  return -1;
}

const pad = (n) => String(n).padStart(2, '0');
const isoOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/**
 * Data/hora como está no .ics (relógio de origem): { date, hour, minute, allDay, zone }.
 * zone: 'UTC' (terminado em Z), o TZID da agenda, ou null (hora "flutuante": vale como está).
 */
export function parseDateValue(value, params) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(value ?? '').trim());
  if (!m) return null;
  const [, y, mo, d, hh, mi, , z] = m;
  const date = isoOf(y, mo, d);
  if (hh == null || params?.VALUE === 'DATE') return { date, hour: 0, minute: 0, allDay: true, zone: null };
  const zone = z ? 'UTC' : params?.TZID && isValidTimeZone(params.TZID) ? params.TZID : null;
  return { date, hour: Number(hh), minute: Number(mi), allDay: false, zone };
}

/** Instante (ms) do relógio de origem `src` no dia `date` (do mesmo relógio); null se for flutuante. */
function sourceMs(src, date) {
  const parts = { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)), hour: src.hour, minute: src.minute };
  if (src.zone === 'UTC') return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  if (src.zone) return zonedTimeToMs(parts, src.zone);
  return null;
}

/**
 * A ocorrência do dia `date` (no relógio de origem) no relógio da casa: { date, time }.
 * Cada ocorrência é convertida separadamente, então uma repetição semanal às 9h de Nova York
 * muda de horário na casa quando lá entra ou sai o horário de verão.
 */
function atHouse(src, date, timeZone) {
  if (src.allDay) return { date, time: '' };
  const ms = sourceMs(src, date);
  if (ms == null) return { date, time: `${pad(src.hour)}:${pad(src.minute)}` };
  const p = zonedParts(ms, timeZone);
  return { date: isoOf(p.year, p.month, p.day), time: `${pad(p.hour)}:${pad(p.minute)}` };
}

/** Dia (no relógio de origem de `ref`) de um instante dado em outro formato (ex.: UNTIL em UTC). */
function dateIn(ref, value) {
  if (value.allDay || !ref.zone || value.zone === ref.zone) return value.date;
  const ms = sourceMs(value, value.date);
  if (ms == null) return value.date;
  const p = zonedParts(ms, ref.zone === 'UTC' ? 'UTC' : ref.zone);
  return isoOf(p.year, p.month, p.day);
}

/**
 * Data/hora do .ics no relógio da casa.
 * { date: 'AAAA-MM-DD', time: 'HH:MM' | '', allDay } ou null.
 */
export function toHouseTime(value, params, timeZone) {
  const src = parseDateValue(value, params);
  if (!src) return null;
  return { ...atHouse(src, src.date, timeZone), allDay: src.allDay };
}

// Datas como número de dias (sem fuso), para somar e comparar.
const dayNum = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000;
const isoFromNum = (n) => {
  const d = new Date(n * 86_400_000);
  return isoOf(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
};
const weekdayOf = (iso) => new Date(dayNum(iso) * 86_400_000).getUTCDay();
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function parseRule(value) {
  const r = {};
  for (const part of value.split(';')) {
    const [k, v] = part.split('=');
    if (k && v != null) r[k.toUpperCase()] = v;
  }
  return r;
}

/** n-ésimo dia da semana do mês (n < 0 conta do fim): '2TU', '-1FR'. */
function nthWeekday(y, m, spec) {
  const mm = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(spec);
  if (!mm) return [];
  const wd = WEEKDAYS.indexOf(mm[2]);
  const all = [];
  for (let d = 1; d <= daysInMonth(y, m); d++) if (weekdayOf(isoOf(y, m, d)) === wd) all.push(isoOf(y, m, d));
  if (!mm[1]) return all;
  const n = Number(mm[1]);
  const pick = n > 0 ? all[n - 1] : all[all.length + n];
  return pick ? [pick] : [];
}

/**
 * Datas de início das repetições (inclusive a primeira), de `from` até `to`.
 * `start` é a data do primeiro evento; `until` a última data permitida. As repetições
 * antes de `from` contam para o COUNT, mas não entram no resultado (nem no limite de
 * MAX_OCCURRENCES): um evento diário desde 2010 continua aparecendo hoje.
 */
export function expandRule(rule, start, to, until = null, from = start) {
  const freq = rule.FREQ;
  const interval = Math.max(1, Number(rule.INTERVAL) || 1);
  const count = rule.COUNT ? Math.max(1, Number(rule.COUNT)) : Infinity;
  const last = until && until < to ? until : to;
  const out = [];
  let seen = 0; // repetições já passadas (para o COUNT)
  const push = (d) => {
    if (d < start) return true;
    if (seen >= count || d > last || out.length >= MAX_OCCURRENCES) return false;
    seen++;
    if (d >= from) out.push(d);
    return true;
  };
  const sy = Number(start.slice(0, 4));
  const sm = Number(start.slice(5, 7));
  const sd = Number(start.slice(8, 10));
  if (freq === 'DAILY') {
    for (let n = dayNum(start); push(isoFromNum(n)); n += interval);
  } else if (freq === 'WEEKLY') {
    const days = rule.BYDAY ? rule.BYDAY.split(',').map((x) => WEEKDAYS.indexOf(x.replace(/^[+-]?\d+/, ''))).filter((x) => x >= 0) : [weekdayOf(start)];
    // Semanas começando na segunda (WKST=MO, o padrão do Google).
    const monday = dayNum(start) - ((weekdayOf(start) + 6) % 7);
    outer: for (let w = 0; w < 5000; w += interval) {
      const base = monday + w * 7;
      for (const wd of [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))) {
        if (!push(isoFromNum(base + ((wd + 6) % 7)))) break outer;
      }
    }
  } else if (freq === 'MONTHLY') {
    outer: for (let k = 0; k < 1200; k += interval) {
      const y = sy + Math.floor((sm - 1 + k) / 12);
      const m = ((sm - 1 + k) % 12) + 1;
      let dates;
      if (rule.BYDAY) dates = rule.BYDAY.split(',').flatMap((x) => nthWeekday(y, m, x)).sort();
      else {
        const days = rule.BYMONTHDAY ? rule.BYMONTHDAY.split(',').map(Number) : [sd];
        dates = days
          .map((d) => (d < 0 ? daysInMonth(y, m) + d + 1 : d))
          .filter((d) => d >= 1 && d <= daysInMonth(y, m))
          .sort((a, b) => a - b)
          .map((d) => isoOf(y, m, d));
      }
      for (const d of dates) if (!push(d)) break outer;
      if (isoOf(y, m, 1) > last) break;
    }
  } else if (freq === 'YEARLY') {
    for (let k = 0; k < 300; k += interval) {
      const y = sy + k;
      if (sd > daysInMonth(y, sm)) continue; // 29/02 só nos anos bissextos (como o Google)
      if (!push(isoOf(y, sm, sd))) break;
    }
  } else {
    push(start);
  }
  return out;
}

/**
 * Lê um arquivo .ics e devolve as ocorrências entre `from` e `to` ('AAAA-MM-DD', no relógio da
 * casa): [{ title, date, time, endDate, calendar }] (endDate só quando dura mais de um dia).
 */
export function parseICal(text, { timeZone, from, to, calendar = '' }) {
  const events = [];
  let cur = null;
  let depth = 0;
  for (const line of unfold(text)) {
    if (/^BEGIN:VEVENT$/i.test(line)) {
      cur = { exdates: new Set() };
      depth = 0;
      continue;
    }
    if (!cur) continue;
    if (/^END:VEVENT$/i.test(line)) {
      events.push(cur);
      cur = null;
      continue;
    }
    if (/^BEGIN:/i.test(line)) depth++;
    else if (/^END:/i.test(line)) depth--;
    if (depth > 0) continue; // alarmes e outros blocos dentro do evento
    const p = parseLine(line);
    if (!p) continue;
    if (p.name === 'SUMMARY') cur.title = unescapeText(p.value);
    else if (p.name === 'DTSTART') cur.start = parseDateValue(p.value, p.params);
    else if (p.name === 'DTEND') cur.end = parseDateValue(p.value, p.params);
    else if (p.name === 'RRULE') cur.rule = parseRule(p.value);
    else if (p.name === 'STATUS') cur.cancelled = /CANCELLED/i.test(p.value);
    else if (p.name === 'UID') cur.uid = p.value;
    else if (p.name === 'RECURRENCE-ID') cur.recurrenceOf = toHouseTime(p.value, p.params, timeZone)?.date ?? null;
    else if (p.name === 'EXDATE') {
      for (const v of p.value.split(',')) {
        const d = toHouseTime(v, p.params, timeZone);
        if (d) cur.exdates.add(d.date);
      }
    }
  }

  // Ocorrências alteradas (RECURRENCE-ID) substituem a original daquele dia.
  const overridden = new Map();
  for (const e of events) {
    if (e.uid && e.recurrenceOf) {
      if (!overridden.has(e.uid)) overridden.set(e.uid, new Set());
      overridden.get(e.uid).add(e.recurrenceOf);
    }
  }

  const out = [];
  for (const e of events) {
    if (!e.start || e.cancelled) continue;
    const title = e.title || 'Ocupado';
    // Duração em dias (0 = um dia só), no relógio de origem. Dia inteiro: o fim é o dia seguinte ao último.
    let span = 0;
    if (e.end) {
      const diff = dayNum(dateIn(e.start, e.end)) - dayNum(e.start.date);
      span = e.start.allDay ? Math.max(0, diff - 1) : Math.max(0, e.end.hour === 0 && e.end.minute === 0 ? diff - 1 : diff);
    }
    // Repetições no relógio de origem; um dia de folga de cada lado por causa da diferença de fuso,
    // e começando antes de `from` para pegar eventos de vários dias que já começaram.
    let starts;
    if (e.rule && !e.recurrenceOf) {
      const until = e.rule.UNTIL ? parseDateValue(e.rule.UNTIL, {}) : null;
      const winFrom = isoFromNum(dayNum(from) - span - 1);
      const winTo = isoFromNum(dayNum(to) + 1);
      starts = expandRule(e.rule, e.start.date, winTo, until ? dateIn(e.start, until) : null, winFrom);
    } else starts = [e.start.date];
    const skip = e.uid && !e.recurrenceOf ? overridden.get(e.uid) : null;
    for (const srcDate of starts) {
      const { date, time } = atHouse(e.start, srcDate, timeZone);
      if (e.exdates.has(date) || skip?.has(date)) continue;
      const endDate = span ? isoFromNum(dayNum(date) + span) : '';
      if ((endDate || date) < from || date > to) continue;
      out.push({ title, date, time, endDate, calendar });
      if (out.length >= MAX_OCCURRENCES) break;
    }
    if (out.length >= MAX_OCCURRENCES) break;
  }
  return out.sort((a, b) => (a.date === b.date ? (a.time < b.time ? -1 : 1) : a.date < b.date ? -1 : 1));
}

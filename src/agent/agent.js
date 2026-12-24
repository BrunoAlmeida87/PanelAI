// Assistente (ex.: Claude) lançando dados na casa com uma conta só dele.
// Regras puras: o que ele pode gravar (o mesmo que firestore.rules deixa) e como
// entender datas e refeições escritas em português. Testes em tests/unit/agent.test.js.
// Passo a passo para ligar: docs/ASSISTENTE.md. Programa: scripts/agente.mjs.

import { MEAL_SLOT_IDS } from '../models/constants.js';
import { addDays, isValidISODate, todayISO, weekdayIndex } from '../utils/dates.js';
import { normalizeText } from '../utils/id.js';

/** "Aparelho" do assistente nas marcações (marks/{coleção~chave~agente}). */
export const AGENT_DEVICE = 'agente';
/** Nome que aparece no histórico ("Claude marcou como feita"). */
export const AGENT_NAME = 'Claude';

/** Coleções que o assistente lê (inteiras). Igual a agentReads em firestore.rules. */
export const AGENT_READ = ['weeks', 'weeksArchive', 'tasks', 'tasksArchive', 'taskTemplates', 'items', 'notes', 'events', 'marks', 'displayLayouts'];
/** Registros de meta que o assistente lê, um por um. */
export const AGENT_META_READ = ['settings', 'mealTexts', 'github', 'agentScreen'];
/** Coleções que o assistente grava. Igual a agentWrites em firestore.rules. */
export const AGENT_WRITE = ['weeks', 'tasks', 'taskTemplates', 'items', 'notes', 'events'];
export const AGENT_META_WRITE = ['mealTexts', 'agentScreen'];
/** Coleções em que o assistente só ALTERA o que já existe (não cria nem apaga). Igual a agentUpdates em firestore.rules. */
export const AGENT_UPDATE = ['displayLayouts'];
/** Coleções em que o assistente apaga registros. Igual a agentDeletes em firestore.rules. */
export const AGENT_DELETE = ['tasks', 'items', 'notes', 'events'];
const AGENT_MARK_RE = new RegExp(`^(weeks|meta)~[^~]+~${AGENT_DEVICE}$`);

/**
 * O assistente pode fazer esta gravação de documento ({ coll, id, raw | null })?
 * O programa confere antes de enviar, para explicar em vez de só levar "sem permissão".
 */
export function agentMayWrite({ coll, id, raw, exists = true }) {
  if (raw == null) return AGENT_DELETE.includes(coll);
  if (AGENT_WRITE.includes(coll)) return true;
  if (AGENT_UPDATE.includes(coll)) return exists;
  if (coll === 'meta') return AGENT_META_WRITE.includes(id);
  if (coll === 'marks') return AGENT_MARK_RE.test(id);
  return false;
}

/** Por que uma gravação foi recusada (texto para a pessoa). */
export function refusalReason({ coll }) {
  if (coll.endsWith('Archive')) return 'esse registro é antigo (já foi para o arquivo do mês): mude pelo app.';
  return `o assistente não tem permissão para mexer em "${coll}".`;
}

// ---------- Refeições ----------

const SLOT_WORDS = {
  lanche_manha: ['cafe', 'cafe da manha', 'desjejum', 'manha', 'lanche_manha'],
  almoco: ['almoco', 'almoço'],
  lanche_tarde: ['lanche', 'lanche da tarde', 'tarde', 'merenda', 'lanche_tarde'],
  jantar: ['jantar', 'janta', 'noite'],
};

/** "café", "Almoço", "lanche da tarde", "jantar" → id da refeição (ou null). */
export function slotFrom(text) {
  const t = normalizeText(text).replace(/\s+/g, ' ');
  if (MEAL_SLOT_IDS.includes(t)) return t;
  for (const [id, words] of Object.entries(SLOT_WORDS)) if (words.some((w) => normalizeText(w) === t)) return id;
  return null;
}

/**
 * Comidas: lista ou texto → uma comida por item, como a casa escreve no app (cada comida é um item da
 * refeição: "Lentilha", "Batata"…). Texto com "+", ";" ou uma por linha também se separa; "mamão com
 * aveia" continua um item só. A primeira letra fica maiúscula (como no app).
 */
export function foodItems(foods) {
  const list = Array.isArray(foods) ? foods : [foods];
  return list
    .flatMap((f) => String(f ?? '').split(/\s+\+\s+|\s*[;\n]\s*/))
    .map((f) => f.replace(/^[\s\-•*\u2060]+/, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((f) => f[0].toUpperCase() + f.slice(1));
}

// ---------- Datas ----------

// Na mesma ordem de weekdayIndex (0 = domingo).
const WEEKDAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];

/**
 * Data em português → AAAA-MM-DD (ou null): "hoje", "amanhã", "ontem", "depois de amanhã",
 * "2026-12-17", "17/12", "17/12/2026", ou o dia da semana ("quinta", "quinta-feira"),
 * que é o próximo a partir de hoje (hoje, se for o mesmo dia).
 */
export function parseDay(text, today = todayISO()) {
  const raw = String(text ?? '').trim();
  const t = normalizeText(raw).replace(/-feira$/, '').replace(/\s+/g, ' ');
  if (!t || t === 'hoje') return today;
  if (t === 'amanha') return addDays(today, 1);
  if (t === 'depois de amanha') return addDays(today, 2);
  if (t === 'ontem') return addDays(today, -1);
  if (isValidISODate(raw)) return raw;
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/);
  if (m) {
    const year = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : today.slice(0, 4);
    const iso = `${year}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return isValidISODate(iso) ? iso : null;
  }
  const wd = WEEKDAYS.indexOf(t);
  if (wd >= 0) {
    const delta = (wd - weekdayIndex(today) + 7) % 7;
    return addDays(today, delta);
  }
  return null;
}

/** Hora "8", "8h", "8:30", "08h30" → "08:30" (ou null). */
export function parseTime(text) {
  const m = String(text ?? '').trim().toLowerCase().match(/^(\d{1,2})(?:[:h](\d{2})?)?h?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

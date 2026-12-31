// Card "Contagem regressiva" (pedido do dono, 29/12/2026: "para o ano novo").
// Regras puras: quantos dias faltam para a data, contados no dia da imagem (data.today, no fuso
// da casa), então todos os aparelhos e a tela e-ink mostram o mesmo número. Testes em
// tests/unit/countdown.test.js.

import { diffDays, isValidISODate } from '../utils/dates.js';

/** Mesma data (MM-DD) no ano `year`; 29/02 vira 28/02 em ano que não é bissexto. */
function sameDayIn(year, iso) {
  const [, m, d] = iso.split('-');
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const day = m === '02' && d === '29' && !leap ? '28' : d;
  return `${String(year).padStart(4, '0')}-${m}-${day}`;
}

/**
 * { today, target, yearly } → { state, days, date }
 *  - state 'none': sem data (ou data inválida);
 *  - 'future': faltam `days` dias (1 = amanhã);
 *  - 'today': é hoje;
 *  - 'past': foi há `days` dias (só sem `yearly`; com `yearly` conta para o próximo ano).
 * `date`: o dia contado (com `yearly`, o deste ano ou do próximo).
 */
export function countdownView({ today, target, yearly = false, now = null, hours = false }) {
  if (!isValidISODate(target) || !isValidISODate(today)) return { state: 'none', days: 0, date: null };
  let date = target;
  if (yearly) {
    const year = Number(today.slice(0, 4));
    date = sameDayIn(year, target);
    if (diffDays(today, date) < 0) date = sameDayIn(year + 1, target);
  }
  const days = diffDays(today, date);
  if (days === 0) return { state: 'today', days: 0, date };
  if (days === 1 && hours && now) {
    // Véspera (pedido do dono, 31/12/2026: "quanto tempo falta, hora e minuto, pro ano novo").
    const minutes = Math.max(1, Math.round((midnightOf(date) - now.getTime()) / 60_000));
    return { state: 'hours', days, date, hours: Math.floor(minutes / 60), minutes: minutes % 60 };
  }
  if (days > 0) return { state: 'future', days, date };
  return { state: 'past', days: -days, date };
}

/** Meia-noite (início) do dia `iso` no relógio da página (o gerador põe o fuso da casa). */
function midnightOf(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

export const COUNTDOWN_STEP_MS = 10 * 60_000;
/** Última parte antes da meia-noite em que a tela atualiza de minuto em minuto. */
export const COUNTDOWN_FINAL_MS = 30 * 60_000;

/**
 * Horários extras da tela (ms) para os cards de contagem com "lastDayHours": na véspera da data,
 * de 10 em 10 minutos (na última meia hora, de minuto em minuto) depois de `nowMs` até a meia-noite da data (inclusive). Fora da
 * véspera, nada: a tela volta aos horários de sempre sozinha. O gerador soma esses horários aos de
 * Configurações → Tela e-ink (cada um ganha a sua imagem pronta, com as horas daquele instante).
 */
export function countdownExtraTimes(cards, nowMs) {
  const now = new Date(nowMs);
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const out = new Set();
  for (const c of cards ?? []) {
    if (c?.type !== 'countdown' || !c.options?.lastDayHours) continue;
    const v = countdownView({ today, target: c.options.target, yearly: !!c.options.yearly });
    if (v.state !== 'future' || v.days !== 1) continue;
    const end = midnightOf(v.date);
    for (let t = Math.floor(nowMs / COUNTDOWN_STEP_MS) * COUNTDOWN_STEP_MS + COUNTDOWN_STEP_MS; t <= end; t += COUNTDOWN_STEP_MS) out.add(t);
    // Na última meia hora, de minuto em minuto (pedido do dono, 31/12/2026, 20h54: "nos últimos 30 minutos eu quero por minuto").
    for (let t = Math.max(end - COUNTDOWN_FINAL_MS, Math.floor(nowMs / 60_000) * 60_000 + 60_000); t <= end; t += 60_000) out.add(t);
  }
  return [...out].sort((a, b) => a - b);
}

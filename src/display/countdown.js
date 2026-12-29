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
export function countdownView({ today, target, yearly = false }) {
  if (!isValidISODate(target) || !isValidISODate(today)) return { state: 'none', days: 0, date: null };
  let date = target;
  if (yearly) {
    const year = Number(today.slice(0, 4));
    date = sameDayIn(year, target);
    if (diffDays(today, date) < 0) date = sameDayIn(year + 1, target);
  }
  const days = diffDays(today, date);
  if (days === 0) return { state: 'today', days: 0, date };
  if (days > 0) return { state: 'future', days, date };
  return { state: 'past', days: -days, date };
}

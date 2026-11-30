// Situação da tela e-ink (bateria, última vez que deu notícia e versão do programa),
// escrita pelo próprio aparelho em households/<casa>/telaStatus/<código> (veja
// reportEndpoint em schedule.js e o script "online" de esphome/panelai-tela.yaml).
// Funções puras: usadas em Configurações → Tela e-ink.

/** Abaixo disso, avisa para carregar (em Configurações → Tela e-ink). */
export const LOW_BATTERY = 20;
/** Abaixo disso, o app mostra um aviso na frente de tudo (ScreenBatteryAlert). */
export const BATTERY_ALERT = 15;
/** Depois de "Entendi", o aviso só volta depois desse tempo (se a bateria continuar baixa). */
export const BATTERY_ALERT_AGAIN_HOURS = 24;
/**
 * Sem notícia há mais que isso: algo está errado (sem Wi-Fi, sem bateria).
 * O aparelho manda a situação ao redesenhar e pelo menos a cada 3 horas, mas só
 * acorda a cada até 6 horas à noite: 9 horas dá folga.
 */
export const STALE_HOURS = 9;

const HOUR = 3_600_000;

/** Documento do Firestore (com `em` já em ms) num formato seguro; null se não houver. */
export function normalizeScreenStatus(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const battery = Number(raw.bateria);
  const volts = Number(raw.volts);
  const failures = Number(raw.falhas);
  const seenAt = Number(raw.em);
  return {
    // -1 = o aparelho não conseguiu ler a bateria.
    battery: Number.isInteger(battery) && battery >= 0 && battery <= 100 ? battery : null,
    volts: Number.isFinite(volts) && volts > 0 ? Math.round(volts * 100) / 100 : null,
    version: typeof raw.versao === 'string' && raw.versao ? raw.versao.slice(0, 20) : null,
    failures: Number.isInteger(failures) && failures > 0 ? failures : 0,
    seenAt: Number.isFinite(seenAt) && seenAt > 0 ? seenAt : null,
  };
}

/**
 * Resumo para a tela de Configurações:
 *  - level: 'none' (nunca deu notícia) | 'stale' (sumiu) | 'low' (bateria fraca) | 'ok';
 *  - battery (0–100 ou null), seenAt (ms), version, failures.
 */
export function screenStatusSummary(raw, nowMs) {
  const st = normalizeScreenStatus(raw);
  // Sem versão: registro criado pelo app, a tela ainda não mandou nada.
  if (!st || st.seenAt == null || !st.version) return { level: 'none', battery: null, seenAt: null, version: st?.version ?? null, failures: 0 };
  let level = 'ok';
  if (nowMs - st.seenAt > STALE_HOURS * HOUR) level = 'stale';
  else if (st.battery != null && st.battery < LOW_BATTERY) level = 'low';
  return { level, battery: st.battery, volts: st.volts, seenAt: st.seenAt, version: st.version, failures: st.failures };
}

/**
 * Aviso de bateria baixa na frente de tudo: { battery, seenAt, stale } ou null.
 * `dismissedAt` = quando alguém tocou em "Entendi" neste aparelho (ms; 0 = nunca).
 * Some quando a bateria volta a 15% ou mais (aí a próxima queda avisa de novo).
 */
export function batteryAlert(raw, nowMs, dismissedAt = 0) {
  const st = screenStatusSummary(raw, nowMs);
  if (st.level === 'none' || st.battery == null || st.battery >= BATTERY_ALERT) return null;
  if (dismissedAt && nowMs - dismissedAt < BATTERY_ALERT_AGAIN_HOURS * HOUR) return null;
  return { battery: st.battery, seenAt: st.seenAt, stale: st.level === 'stale' };
}

/** "1.8.0" < "1.10.0"? Compara versões x.y.z (o que não é número conta como 0). */
export function compareVersions(a, b) {
  const pa = String(a ?? '').split(/[.+-]/).slice(0, 3).map((n) => Number(n) || 0);
  const pb = String(b ?? '').split(/[.+-]/).slice(0, 3).map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1;
  }
  return 0;
}

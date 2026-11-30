// Aviso de bateria baixa da tela e-ink: quando a tela manda para o app uma bateria
// abaixo de 15% (src/display/status.js, BATTERY_ALERT), aparece uma janela na frente
// de tudo para quem é da casa. "Entendi" guarda a hora neste aparelho: o aviso só volta
// depois de 24 horas (se continuar baixa) ou numa nova queda depois de carregar.

import { useEffect, useState } from 'preact/hooks';
import { BatteryLow } from 'lucide-preact';
import { useStore } from '../storage/store.js';
import { describeUpdate, localTimeZone, normalizeDisplayDevice } from '../display/schedule.js';
import { BATTERY_ALERT, batteryAlert } from '../display/status.js';
import { navigate } from '../utils/router.js';
import { useNow } from '../utils/hooks.js';
import { Modal } from './ui.jsx';

const DISMISS_KEY = 'panelai.tela.avisoBateria';

const readDismissed = () => {
  try {
    return Number(localStorage.getItem(DISMISS_KEY)) || 0;
  } catch {
    return 0;
  }
};
const writeDismissed = (ms) => {
  try {
    if (ms) localStorage.setItem(DISMISS_KEY, String(ms));
    else localStorage.removeItem(DISMISS_KEY);
  } catch {
    /* sem armazenamento: vale só enquanto o app está aberto */
  }
};

export function ScreenBatteryAlert() {
  const s = useStore();
  const code = normalizeDisplayDevice(s.settings?.displayDevice).code;
  // Só para quem é da casa (a conta de tela não vê) e com a tela ativada.
  const active = s.mode === 'cloud' && !s.cloud?.readOnly && !!s.cloud?.household?.id && !!code;
  const [raw, setRaw] = useState(null);
  const [dismissedAt, setDismissedAt] = useState(readDismissed);
  const now = useNow(15 * 60_000).getTime();

  useEffect(() => {
    if (!active) return undefined;
    let off = () => {};
    let alive = true;
    import('../cloud/session.js')
      .then(({ watchScreenStatus }) => {
        if (alive) off = watchScreenStatus(code, setRaw);
      })
      .catch(() => {});
    return () => {
      alive = false;
      off();
      setRaw(null);
    };
  }, [active, code]);

  // Carregou (15% ou mais): esquece o "Entendi", para a próxima queda avisar de novo.
  const battery = Number(raw?.bateria);
  useEffect(() => {
    if (dismissedAt && Number.isInteger(battery) && battery >= BATTERY_ALERT) {
      writeDismissed(0);
      setDismissedAt(0);
    }
  }, [battery, dismissedAt]);

  const alert = active ? batteryAlert(raw, now, dismissedAt) : null;
  if (!alert) return null;

  const dismiss = () => {
    const at = Date.now();
    writeDismissed(at);
    setDismissedAt(at);
  };
  const seen = describeUpdate(alert.seenAt, now, localTimeZone());

  return (
    <Modal
      open
      size="sm"
      title={
        <span style="display:inline-flex;align-items:center;gap:8px">
          <BatteryLow size={20} /> Bateria da tela fraca
        </span>
      }
      onClose={dismiss}
      footer={
        <>
          <button
            type="button"
            class="btn btn-secondary"
            onClick={() => {
              dismiss();
              navigate('/ajustes');
            }}
          >
            Ver em Configurações
          </button>
          <button type="button" class="btn btn-primary" onClick={dismiss}>
            Entendi
          </button>
        </>
      }
    >
      <p>
        A tela e-ink está com <strong>{alert.battery}%</strong> de bateria (última notícia: {seen}).
      </p>
      <p>
        {alert.stale
          ? 'Faz tempo que ela não dá notícia: pode ter descarregado. Ligue o cabo USB-C e aperte o botão KEY3 dela.'
          : 'Ligue o cabo USB-C para carregar: ela continua funcionando enquanto carrega.'}
      </p>
      <p class="small muted">Se continuar baixa, este aviso volta em 24 horas.</p>
    </Modal>
  );
}

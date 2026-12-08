// Geração automática da imagem da tela e-ink: pouco depois de alguém mudar,
// neste aparelho, algo que aparece na tela (cardápio, tarefas, layout…), o site
// pede ao GitHub uma imagem nova (src/display/github.js). Assim as imagens de
// cada horário já ficam prontas com os dados novos. A tela continua mudando só
// nos horários, no botão ou em "Atualizar a tela agora".
//
// Cuidado com o celular: com o app fechado ou em segundo plano, o navegador
// congela a página e nenhum relógio (setTimeout) roda. Por isso, ao esconder ou
// fechar o app com mudança pendente, o pedido sai na hora, sem esperar nada. E, se
// a mudança ainda não tinha chegado à nuvem, ela continua pendente e o pedido se
// repete quando o app voltar.
// Mesmo sem nada disso, o despertador do GitHub refaz a imagem 10 minutos antes de
// cada horário (.github/workflows/despertador.yml).

import { useEffect } from 'preact/hooks';
import { getState, onPersist, useStore } from '../storage/store.js';
import { cloudPendingWrites, cloudSaved, lastScreenRequest, requestScreenUpdate } from '../storage/displayActions.js';
import { AUTO_MIN_GAP_MS, nextAutoRequest, touchesDisplay } from '../display/github.js';
import { normalizeDisplayDevice } from '../display/schedule.js';
import { toast } from './ui.jsx';

const CHANGE_KEY = 'panelai.tela.ultimaMudanca';

const readChange = () => {
  try {
    return Number(localStorage.getItem(CHANGE_KEY)) || 0;
  } catch {
    return 0;
  }
};
const writeChange = (ms) => {
  try {
    localStorage.setItem(CHANGE_KEY, String(ms));
  } catch {
    /* sem armazenamento: vale só enquanto o app está aberto */
  }
};

/** A geração automática vale para quem grava na nuvem, com a chave do GitHub e a publicação ligadas. */
export function canAutoGenerate(s) {
  if (s.mode !== 'cloud' || s.cloud?.readOnly || !s.githubToken) return false;
  const device = normalizeDisplayDevice(s.settings?.displayDevice);
  return !!device.code && device.autoGenerate;
}

/** Sem conexão com a nuvem: espera isso antes de tentar de novo. */
const OFFLINE_RETRY_MS = 60_000;

export function ScreenAutoUpdate() {
  const active = canAutoGenerate(useStore());

  useEffect(() => {
    if (!active) return undefined;
    let timer = null;
    let lastChange = readChange();
    let lastAttempt = 0;
    let notBefore = 0; // depois de uma falha (sem internet, GitHub fora do ar): não tenta antes disso
    let stopped = false; // chave recusada: para até o app ser aberto de novo
    let firing = false;

    // Só pedidos aceitos pelo GitHub (ou em andamento) contam como feitos; uma falha só adia.
    const due = () => {
      const at = nextAutoRequest({ lastChange, lastRequest: lastScreenRequest() });
      return at == null ? null : Math.max(at, notBefore);
    };
    const markChanged = () => {
      lastChange = Date.now();
      writeChange(lastChange);
    };

    /**
     * `leaving`: o app está sendo fechado ou escondido. Aí o pedido sai na hora, sem nenhuma espera
     * antes (a página pode acabar a qualquer momento e o `keepalive` só protege um pedido que já
     * começou); o GitHub só lê os dados cerca de 1 minuto depois, tempo para a gravação chegar.
     */
    const fire = async (leaving = false) => {
      if (firing || stopped) return;
      firing = true;
      clearTimeout(timer);
      timer = null;
      try {
        // Com o app aberto: o GitHub lê os dados da nuvem, a mudança precisa chegar lá antes.
        if (!leaving) await cloudSaved(15_000);
        const unsent = cloudPendingWrites() > 0;
        if (unsent && !leaving) {
          // Sem conexão: pedir agora geraria a imagem sem a mudança. Tenta de novo depois.
          notBefore = Date.now() + OFFLINE_RETRY_MS;
          return;
        }
        lastAttempt = Date.now();
        const r = await requestScreenUpdate({ auto: true, keepalive: leaving });
        notBefore = r.ok ? 0 : Date.now() + AUTO_MIN_GAP_MS;
        if (!r.ok && r.status >= 400 && r.status < 500) {
          stopped = true;
          toast(`A imagem da tela não foi refeita: ${r.message}`, { type: 'error', duration: 10_000 });
        }
        // Saiu do app antes de a mudança chegar à nuvem: a imagem pode ter saído sem ela.
        // Continua pendente; o pedido se repete quando o app voltar. (Se a página acabar antes
        // desta linha, a mudança também continua pendente: o pedido não chegou a ser lembrado.)
        if (unsent) markChanged();
      } finally {
        firing = false;
        schedule();
      }
    };

    function schedule() {
      clearTimeout(timer);
      timer = null;
      if (stopped || firing) return;
      const at = due();
      if (at == null) return;
      timer = setTimeout(() => {
        // Um pedido manual pode ter acontecido enquanto esperava.
        const again = due();
        if (again != null && again <= Date.now() + 1000) fire();
        else schedule();
      }, Math.max(0, at - Date.now()));
    }

    const off = onPersist((ops) => {
      if (!touchesDisplay(ops, getState().displayLayouts)) return;
      markChanged();
      schedule();
    });

    // Fechando ou trocando de app com mudança pendente: pede já, sem esperar o intervalo
    // mínimo (o pedido segue mesmo com a página fechada; com o app em segundo plano, o
    // relógio que pediria depois não roda). Voltando ao app: refaz a conta.
    const onLeave = () => {
      if (due() == null || Date.now() - lastAttempt < 30_000) return;
      fire(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onLeave();
      else schedule();
    };
    document.addEventListener('visibilitychange', onVisibility);
    // Alguns navegadores (Safari) nem sempre avisam a troca de visibilidade ao fechar.
    window.addEventListener('pagehide', onLeave);
    schedule(); // mudança que ficou pendente da última vez que o app foi fechado

    return () => {
      off();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onLeave);
    };
  }, [active]);

  return null;
}

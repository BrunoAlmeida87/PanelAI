// Configurações, dados (exportar/importar) e informações do aplicativo.
//
// Abre no **Básico** (1.16, pedido do dono: o app "muito poluído visualmente"): só o do dia a dia. Em
// **Avançado** (chave no topo, ou o endereço #/ajustes?avancado=1) aparece o resto, cada coisa no seu lugar:
// nada saiu do app. A escolha não fica salva: toda vez a tela abre no Básico.

import { useEffect, useRef, useState } from 'preact/hooks';
import { Download, Upload, Keyboard, Eraser, Smartphone, HardDrive, Info, MonitorSmartphone } from 'lucide-preact';
import { currentActor, setDeviceName, useDeviceName } from '../storage/actor.js';
import { useStore } from '../storage/store.js';
import { clearOldData, exportData, importData, startFresh, updateSettings } from '../storage/actions.js';
import { montessoriOn } from '../models/constants.js';
import { hasOldData } from '../services/cleanup.js';
import { validateBackup } from '../services/backup.js';
import { todayISO } from '../utils/dates.js';
import { usePref } from '../utils/hooks.js';
import { Segmented, toast, confirmDialog } from '../components/ui.jsx';
import { ShortcutsModal } from '../components/ShortcutsModal.jsx';
import { getInstallPrompt, onInstallPromptChange } from '../utils/install.js';
import { CloudSection } from './settings/CloudSection.jsx';
import { DisplayDeviceSection } from './settings/DisplayDeviceSection.jsx';


export function SettingsPage({ params = {} }) {
  const s = useStore();
  const [advanced, setAdvanced] = useState(params.avancado === '1');
  const [mobileView, setMobileView] = usePref('menuMobileView', 'day');
  const [shortcuts, setShortcuts] = useState(false);
  const [importErrors, setImportErrors] = useState([]);
  const [usage, setUsage] = useState(null);
  const [installable, setInstallable] = useState(!!getInstallPrompt());
  const fileRef = useRef(null);
  const deviceName = useDeviceName();
  const shared = s.mode === 'cloud';
  const whose = shared ? 'da casa (para todas as pessoas)' : 'deste aparelho';
  const montessori = montessoriOn(s.settings);
  // Na nuvem, só o responsável pela casa pode substituir ou apagar tudo.
  const isOwner = !shared || (s.cloud.household && s.cloud.user && s.cloud.household.ownerEmail === s.cloud.user.email);

  useEffect(() => {
    if (params.avancado === '1') setAdvanced(true);
  }, [params.avancado]);

  /** Abre o Avançado e leva até `id` (ex.: o campo da chave do GitHub). */
  const openAdvanced = (id) => {
    setAdvanced(true);
    if (!id) return;
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      el?.scrollIntoView?.({ block: 'center' });
      el?.focus?.({ preventScroll: true });
    });
  };

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setUsage(e)).catch(() => {});
    return onInstallPromptChange(() => setInstallable(!!getInstallPrompt()));
  }, []);

  const doExport = () => {
    const data = exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `panelai-backup-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Backup baixado');
  };

  const doImport = async (e) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setImportErrors([]);
    if (file.size > 30 * 1024 * 1024) return setImportErrors(['Arquivo grande demais (máx. 30 MB).']);
    const text = await file.text();
    const result = validateBackup(text);
    if (!result.ok) {
      setImportErrors(result.errors);
      toast('Arquivo inválido: nada foi alterado', { type: 'error' });
      return;
    }
    const d = result.data;
    const ok = await confirmDialog({
      title: 'Importar dados',
      message: `O arquivo tem ${Object.keys(d.recipes).length} receitas, ${Object.keys(d.weeks).length} semanas e ${Object.keys(d.pantry).length} produtos na despensa. Os dados atuais ${whose} serão substituídos. Recomendamos exportar um backup antes.`,
      confirmLabel: 'Substituir dados',
      danger: true,
    });
    if (!ok) return;
    await importData(d);
    toast('Dados importados');
  };

  const fmtMB = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`;

  return (
    <div style="max-width:880px">
      <div class="page-head">
        <div class="grow">
          <h1>Configurações</h1>
          <p class="sub">
            {advanced ? 'Todas as opções.' : 'O do dia a dia. Pessoas da casa, chave do GitHub, endereço da tela e importar dados ficam em Avançado.'}
          </p>
        </div>
        <Segmented
          options={[
            { id: 'basico', label: 'Básico' },
            { id: 'avancado', label: 'Avançado' },
          ]}
          value={advanced ? 'avancado' : 'basico'}
          onChange={(v) => setAdvanced(v === 'avancado')}
          label="Opções mostradas"
        />
      </div>

      <section class="card card-pad form-section" aria-labelledby="pref">
        <h2 id="pref" class="section-title" style="margin:0">Preferências</h2>
        <label class="field">
          <span class="label">Seu nome neste aparelho</span>
          <input
            class="input"
            value={deviceName}
            maxLength={40}
            placeholder={currentActor().name}
            onChange={(e) => {
              setDeviceName(e.currentTarget.value);
              toast('Nome salvo');
            }}
          />
          <span class="hint">Aparece no histórico das tarefas ("feita por…"). Sem preencher, usamos o nome da conta da nuvem.</span>
        </label>
        <div class="field">
          <span class="label">Cardápio no celular abre em</span>
          <Segmented
            options={[
              { id: 'day', label: 'Um dia por vez' },
              { id: 'week', label: 'Resumo da semana' },
            ]}
            value={mobileView}
            onChange={setMobileView}
            label="Visualização padrão no celular"
          />
        </div>
        {/* Montessori desligada desde a 1.14 (pedido do dono): nada foi apagado, liga de novo aqui (Avançado). */}
        {advanced && (
          <label class="switch">
            <input type="checkbox" checked={montessori} onChange={(e) => updateSettings({ montessori: e.currentTarget.checked })} />
            <span>
              Mostrar a aba Montessori
              <span class="xsmall muted" style="display:block">
                Atividades para a criança de 0 a 3 anos. Desligada, ela some do menu, do Cardápio e do editor do display; a criança cadastrada e o
                histórico continuam guardados{shared ? '. Vale para toda a casa.' : '.'}
              </span>
            </span>
          </label>
        )}
      </section>

      <CloudSection advanced={advanced} />

      <DisplayDeviceSection advanced={advanced} onAdvanced={openAdvanced} />

      <section class="card card-pad form-section" style="margin-top:16px" aria-labelledby="dados">
        <h2 id="dados" class="section-title" style="margin:0">Dados e backup</h2>
        <div class="notice info">
          <HardDrive size={18} />
          <span>
            {shared
              ? 'Os dados ficam na nuvem da casa. O backup baixa um arquivo com tudo, para guardar como cópia de segurança.'
              : 'Tudo fica salvo neste navegador e funciona sem internet. Para compartilhar entre aparelhos, use a sincronização na nuvem (acima), ou faça o backup aqui e importe lá.'}
            {advanced && usage?.usage != null && ` Uso atual: ${fmtMB(usage.usage)}.`}
          </span>
        </div>
        <div class="toolbar">
          <button type="button" class="btn btn-primary" onClick={doExport}>
            <Download size={16} /> Fazer backup
          </button>
          {advanced && isOwner && (
            <button type="button" class="btn btn-secondary" onClick={() => fileRef.current?.click()}>
              <Upload size={16} /> Importar
            </button>
          )}
          {advanced && <input ref={fileRef} type="file" accept="application/json,.json" class="sr-only" onChange={doImport} aria-label="Arquivo de backup" />}
        </div>
        {importErrors.length > 0 && (
          <div class="notice" role="alert" style="background:var(--danger-light);color:var(--danger)">
            <div>
              <strong>O arquivo não foi importado:</strong>
              <ul style="margin:4px 0 0;padding-left:18px">
                {importErrors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {!advanced ? null : isOwner ? (
          <>
            <div class="divider" />
            <div class="toolbar">
              {hasOldData(s) && (
                <button
                  type="button"
                  class="btn btn-secondary"
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: 'Apagar receitas e estoque antigo',
                      message: `Apaga ${whose} as receitas, as marmitas, o catálogo de produtos, o estoque antigo (com quantidades) e o histórico de compras. As refeições do cardápio que usavam receita continuam, escritas com o mesmo nome. O Estoque e as Compras novos, as tarefas, o calendário${montessori ? ' e a aba Montessori' : ''} não mudam. Faça um backup antes, se quiser guardar.`,
                      confirmLabel: 'Apagar',
                      danger: true,
                    });
                    if (ok) {
                      await clearOldData();
                      toast('Receitas e estoque antigo apagados');
                    }
                  }}
                >
                  <Eraser size={16} /> Apagar receitas e estoque antigo
                </button>
              )}
              <button
                type="button"
                class="btn btn-danger-ghost"
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: 'Começar do zero',
                    message: `Apaga cardápios, estoque, compras e tarefas ${whose}. Tarefas salvas, calendário${montessori ? ', layouts do display e a aba Montessori são mantidos' : ' e layouts do display são mantidos'}.`,
                    confirmLabel: 'Apagar',
                    danger: true,
                  });
                  if (ok) {
                    await startFresh();
                    toast('Pronto para começar');
                  }
                }}
              >
                <Eraser size={16} /> Começar do zero
              </button>
            </div>
          </>
        ) : (
          <p class="small muted" style="margin:0">
            Importar, apagar dados antigos e começar do zero ficam só com o responsável pela casa.
          </p>
        )}
      </section>

      <section class="card card-pad form-section" style="margin-top:16px" aria-labelledby="app">
        <h2 id="app" class="section-title" style="margin:0">Aplicativo</h2>
        {(installable || advanced) && (
          <div class="toolbar">
            {installable && (
              <button
                type="button"
                class="btn btn-soft"
                onClick={async () => {
                  const p = getInstallPrompt();
                  if (!p) return;
                  p.prompt();
                  await p.userChoice.catch(() => {});
                }}
              >
                <Smartphone size={16} /> Instalar PanelAI
              </button>
            )}
            {advanced && (
              <>
                <a class="btn btn-secondary" href="#/display">
                  <MonitorSmartphone size={16} /> Display e-ink
                </a>
                <button type="button" class="btn btn-secondary hide-mobile" onClick={() => setShortcuts(true)}>
                  <Keyboard size={16} /> Atalhos de teclado
                </button>
              </>
            )}
          </div>
        )}
        {advanced && !installable && (
          <p class="small muted">
            Para instalar: no Android/Chrome use "Instalar app" no menu do navegador; no iPhone, toque em Compartilhar → "Adicionar à Tela de Início".
          </p>
        )}
        <p class="small muted" style="display:flex;gap:6px;align-items:center">
          <Info size={14} /> PanelAI {__APP_VERSION__} · {shared ? 'dados sincronizados no Firebase da casa' : 'dados locais · sem envio de informações para servidores'}.
        </p>
      </section>
      <ShortcutsModal open={shortcuts} onClose={() => setShortcuts(false)} />
    </div>
  );
}

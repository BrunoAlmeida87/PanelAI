// Liga o estado do app (src/storage/store.js) à nuvem (src/cloud/cloud.js).
// Carregado sob demanda, só quando o Firebase está configurado.

import * as cloud from './cloud.js';
import { applyRemoteChanges, getState, loadFromChanges, readLocalData, seedOps, setState, setWriter } from '../storage/store.js';

const CACHE_KEY = 'panelai.cloud.household';
const SYNCED_KEY = 'panelai.cloud.synced'; // casa já baixada por completo neste aparelho
const MAINT_KEY = 'panelai.cloud.maintenance';
const MAINT_EVERY_MS = 6 * 3600_000;

const lsGet = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* ignora */
  }
};

/** Casa (e papel nela) já encontrada para este e-mail neste aparelho: { id, role } ou null. */
function readCache(email) {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    // Caches antigos não tinham o papel: eram sempre de pessoas da casa.
    return v?.email === email && v.id ? { id: v.id, role: v.role === 'viewer' ? 'viewer' : 'member' } : null;
  } catch {
    return null;
  }
}

function writeCache(email, id, role = 'member') {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ email, id, role }));
  } catch {
    /* ignora */
  }
}

const READ_ONLY_MESSAGE = 'Esta é uma conta de tela (só leitura): ela não altera os dados da casa.';

function clearCache() {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* ignora */
  }
}

const patchCloud = (patch) => setState((s) => ({ cloud: { ...s.cloud, ...patch } }));

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('Tempo esgotado ao falar com a nuvem.')), ms))]);

let watching = false;
function ensureUserWatch() {
  if (watching) return;
  watching = true;
  cloud.watchUser((user) => patchCloud({ user }));
}

/** Tela de entrar ou de Configurações sem a nuvem ativa: garante o estado do login. */
export async function initCloudUi() {
  ensureUserWatch();
  if (getState().cloud.status !== 'checking') return;
  try {
    const user = await cloud.currentUser();
    patchCloud({ user, status: 'idle' });
  } catch (err) {
    patchCloud({ status: 'idle', error: `Não foi possível falar com a nuvem: ${err?.message ?? err}` });
  }
}

/**
 * Chamado na abertura do app. Se houver usuário logado e casa conhecida,
 * abre no modo nuvem (também sem internet, pelo cache) e devolve true.
 */
export async function startCloudIfReady() {
  ensureUserWatch();
  const user = await cloud.currentUser();
  patchCloud({ user });
  if (!user?.verified) {
    patchCloud({ status: 'idle' });
    return false;
  }
  let found = readCache(user.email);
  if (!found) {
    try {
      const h = await withTimeout(cloud.findMyHousehold(), 8000);
      if (h) {
        found = { id: h.id, role: h.role };
        writeCache(user.email, h.id, h.role);
      }
    } catch (err) {
      console.warn('Não foi possível procurar a casa na nuvem', err);
    }
  }
  if (!found) {
    patchCloud({ status: 'idle' });
    return false;
  }
  await startSync(found.id, found.role);
  return true;
}

let householdOk = false;

function describeError(err, where) {
  if (err?.code === 'permission-denied' && householdOk && where !== 'household') {
    return 'As regras do Firestore estão desatualizadas para esta versão do PanelAI. Publique de novo o arquivo firestore.rules (Firestore → Regras → Publicar).';
  }
  if (err?.code === 'permission-denied') {
    return 'Seu e-mail não tem acesso aos dados desta casa (talvez tenha sido removido). Saia da conta para voltar aos dados deste aparelho.';
  }
  if (err?.code === 'unauthenticated') return 'Sua sessão expirou. Saia e entre novamente.';
  return `Erro na nuvem: ${err?.message ?? err}`;
}

let maintenanceTimer = null;
function scheduleMaintenance(householdId) {
  clearTimeout(maintenanceTimer);
  // A manutenção grava (incorpora marcações, arquiva): conta de tela não faz.
  if (getState().cloud.readOnly) return;
  const last = Number(lsGet(`${MAINT_KEY}.${householdId}`)) || 0;
  if (Date.now() - last < MAINT_EVERY_MS) return;
  maintenanceTimer = setTimeout(async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (getState().cloud.readOnly) return;
    try {
      const r = await cloud.runMaintenance();
      lsSet(`${MAINT_KEY}.${householdId}`, String(Date.now()));
      if (r.folded || r.archived) console.info('Nuvem: manutenção', r);
    } catch (err) {
      console.warn('Nuvem: manutenção adiada', err);
    }
  }, 8000);
}

/**
 * Abre os dados da casa. `role` vem do cache ou da busca da casa ('member' ou
 * 'viewer') e é confirmado pela própria casa assim que ela chega do servidor.
 */
async function startSync(householdId, role = 'member') {
  const requireServer = lsGet(SYNCED_KEY) !== householdId;
  patchCloud({ readOnly: role === 'viewer' });
  const initial = await cloud.startSync(householdId, {
    requireServer,
    onWaiting: () => patchCloud({ waiting: true }),
    onServerSynced: () => {
      lsSet(SYNCED_KEY, householdId);
      patchCloud({ serverSynced: true, waiting: false });
      scheduleMaintenance(householdId);
    },
    onChanges: applyRemoteChanges,
    onHousehold: (household) => {
      householdOk = !!household;
      const email = getState().cloud.user?.email;
      const now = cloud.roleIn(household, email);
      if (now) {
        // O responsável pode ter mudado o papel desta conta: vale o que a casa diz.
        writeCache(email, householdId, now);
        patchCloud({ household, readOnly: now === 'viewer' });
      } else {
        patchCloud({ household });
      }
    },
    onPending: (pending) => patchCloud({ pending }),
    onError: (err, where) => {
      console.error('Nuvem', where, err);
      patchCloud({ error: describeError(err, where) });
      if (where === 'write') setState({ saveStatus: 'error' });
    },
  });
  loadFromChanges(initial);
  setWriter((ops) => (getState().cloud.readOnly ? Promise.reject(new Error(READ_ONLY_MESSAGE)) : cloud.writeOps(ops)));
  setState({ mode: 'cloud', ready: true, persistent: true, loadError: null });
  patchCloud({ status: 'active', error: null, waiting: false });
}

// ---------- Ações da tela de Configurações ----------

const reloadApp = () => window.location.reload();

/** Depois do login: procura a casa do usuário. */
async function afterSignIn(user) {
  patchCloud({ user, error: null });
  if (!user?.verified) return { user, household: null };
  const household = await cloud.findMyHousehold();
  return { user, household };
}

export const signInGoogle = async () => afterSignIn(await cloud.signInGoogle());
export const signInEmail = async (email, password) => afterSignIn(await cloud.signInEmail(email, password));
export const signUpEmail = async (email, password) => afterSignIn(await cloud.signUpEmail(email, password));
export const resendVerification = () => cloud.resendVerification();
export const resetPassword = (email) => cloud.resetPassword(email);
export const findMyHousehold = () => cloud.findMyHousehold();

/** Prepara o registro da situação da tela (só pessoas da casa; a conta de tela só lê). */
export async function ensureScreenStatus(code) {
  const st = getState();
  const householdId = st.cloud.household?.id;
  if (!householdId || !code || st.cloud.readOnly) return;
  try {
    await cloud.ensureScreenStatus(householdId, code);
  } catch (err) {
    console.warn('Não foi possível preparar o registro da tela', err?.code ?? err);
  }
}

/** Situação da tela e-ink da casa aberta (src/display/status.js). Devolve a função que para de ouvir. */
export function watchScreenStatus(code, cb) {
  const householdId = getState().cloud.household?.id;
  if (!householdId || !code) {
    cb(null);
    return () => {};
  }
  return cloud.watchScreenStatus(householdId, code, cb);
}

/** "Já confirmei meu e-mail". */
export async function checkVerification() {
  return afterSignIn(await cloud.refreshUser());
}

/** Passa a usar os dados da casa neste aparelho. */
export function joinHousehold(household) {
  const user = getState().cloud.user;
  writeCache(user.email, household.id, household.role ?? 'member');
  reloadApp();
}

/**
 * Cria a casa na nuvem com os dados que estão neste aparelho. Na tela de entrar
 * não há dados abertos: usa os dados que este navegador guardou antes (versões
 * sem login obrigatório) ou, se não houver, os exemplos.
 */
export async function createHouseholdFromThisDevice(name) {
  let s = getState();
  // Dados do modo de teste nunca vão para a nuvem.
  if (s.mode === 'demo') throw new Error('No modo de teste não é possível criar uma casa. Saia do teste e entre na sua conta.');
  if (s.mode === 'gate') s = (await readLocalData()) ?? (await import('../data/seed.js')).buildSeed();
  const ops = seedOps({
    ingredients: s.ingredients,
    recipes: s.recipes,
    pantry: s.pantry,
    weeks: s.weeks,
    marmitas: s.marmitas,
    movements: s.movements,
    purchases: s.purchases,
    tasks: s.tasks,
    taskTemplates: s.taskTemplates,
    displayLayouts: s.displayLayouts,
    children: s.children,
    montessoriLogs: s.montessoriLogs,
    events: s.events,
    items: s.items,
    photos: s.photos,
    notes: s.notes,
    settings: s.settings,
  });
  ops.push({ store: 'meta', type: 'put', value: { key: 'monthlySession', value: s.monthlySession ?? { id: null, checked: {}, qty: {} } } });
  ops.push({ store: 'meta', type: 'put', value: { key: 'countDraft', value: s.countDraft ?? {} } });
  if (s.mealTexts && Object.keys(s.mealTexts).length) ops.push({ store: 'meta', type: 'put', value: { key: 'mealTexts', value: s.mealTexts } });
  const id = await cloud.createHousehold(name, ops);
  writeCache(getState().cloud.user.email, id);
  reloadApp();
}

export async function addMember(email) {
  const h = getState().cloud.household;
  const e = cloud.normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('E-mail inválido.');
  if (h.memberEmails.includes(e)) throw new Error('Esse e-mail já faz parte da casa.');
  if ((h.agentEmails ?? []).includes(e)) throw new Error('Esse e-mail é do assistente. Remova o assistente antes.');
  if (h.memberEmails.length >= cloud.MAX_MEMBERS) throw new Error(`Limite de ${cloud.MAX_MEMBERS} pessoas.`);
  await cloud.addMember(h.id, e);
}

export async function removeMember(email) {
  const h = getState().cloud.household;
  await cloud.removeMember(h.id, email);
}

/** Conta de tela (só leitura), ex.: a que o GitHub usa para gerar a imagem do display. */
export async function addViewer(email) {
  const h = getState().cloud.household;
  const e = cloud.normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('E-mail inválido.');
  if (h.memberEmails.includes(e)) throw new Error('Esse e-mail é de uma pessoa da casa. A conta da tela precisa ser um e-mail só para ela.');
  if ((h.viewerEmails ?? []).includes(e)) throw new Error('Essa conta de tela já está cadastrada.');
  if ((h.agentEmails ?? []).includes(e)) throw new Error('Esse e-mail é do assistente. Remova o assistente antes.');
  if ((h.viewerEmails ?? []).length >= cloud.MAX_VIEWERS) throw new Error(`Limite de ${cloud.MAX_VIEWERS} contas de tela.`);
  await cloud.addViewer(h.id, e);
}

export async function removeViewer(email) {
  const h = getState().cloud.household;
  await cloud.removeViewer(h.id, email);
}

/** Assistente (ex.: Claude, docs/ASSISTENTE.md): e-mail só dele, fora das pessoas e das contas de tela. */
export async function addAgent(email) {
  const h = getState().cloud.household;
  const e = cloud.normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('E-mail inválido.');
  if (h.memberEmails.includes(e)) throw new Error('Esse e-mail é de uma pessoa da casa. O assistente precisa de um e-mail só para ele.');
  if ((h.viewerEmails ?? []).includes(e)) throw new Error('Esse e-mail é de uma conta de tela. O assistente precisa de um e-mail só para ele.');
  if ((h.agentEmails ?? []).includes(e)) throw new Error('Esse assistente já está cadastrado.');
  if ((h.agentEmails ?? []).length >= cloud.MAX_AGENTS) throw new Error(`Limite de ${cloud.MAX_AGENTS} assistentes.`);
  await cloud.addAgent(h.id, e);
}

export async function removeAgent(email) {
  const h = getState().cloud.household;
  await cloud.removeAgent(h.id, email);
}

/** Sai da casa (quem não é responsável): este aparelho volta aos próprios dados. */
export async function leaveHousehold() {
  const h = getState().cloud.household;
  await cloud.leaveHousehold(h.id);
  clearCache();
  lsSet(SYNCED_KEY, null);
  cloud.stopSync();
  reloadApp();
}

export async function renameHousehold(name) {
  await cloud.renameHousehold(getState().cloud.household.id, name);
}

/** Sai da conta: apaga a cópia da nuvem neste aparelho e volta aos dados locais. */
export async function signOutCloud() {
  clearCache();
  lsSet(SYNCED_KEY, null);
  await cloud.signOutAndClear();
  reloadApp();
}

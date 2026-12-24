#!/usr/bin/env node
// Assistente do PanelAI: lança cardápio, tarefas, compras, estoque, recados e compromissos
// e pede a atualização da tela, com uma conta só dele (lista agentEmails da casa).
// Passo a passo para ligar: docs/ASSISTENTE.md.
//
// Uso:
//   node scripts/agente.mjs ajuda
//   node scripts/agente.mjs <comando> '<dados em JSON>' [--simular] [--tela]
//   echo '<dados em JSON>' | node scripts/agente.mjs <comando> -
// Exemplo:
//   node scripts/agente.mjs cardapio '{"data":"hoje","refeicoes":{"almoço":["arroz","feijão"]}}'
//
// Opções:
//   --simular  mostra o que seria gravado e não grava nada
//   --tela     depois de gravar, pede "atualizar a tela agora" (a tela redesenha na próxima conferência)
//
// Variáveis de ambiente (nunca no repositório nem no chat):
//   PANELAI_ASSISTENTE_EMAIL, PANELAI_ASSISTENTE_SENHA  conta do assistente (obrigatórias)
//   PANELAI_CASA       id da casa (opcional: sem ele, procura a casa em que o e-mail é assistente)
//   PANELAI_FUSO       fuso para "hoje" (opcional: usa o da tela e-ink da casa, ou America/Sao_Paulo)
//   PANELAI_EMULADOR   host dos emuladores do Firebase (só testes)
//
// Como funciona: lê os registros pela API REST do Firestore, monta o estado como o app
// (src/storage/store.js), roda o comando com as MESMAS ações dos botões do app
// (src/agent/commands.js) e grava as mudanças no mesmo formato ({ v, t, by }, src/cloud/layout.js),
// com a condição "ninguém mudou isso enquanto eu fazia" (se mudou, refaz com os dados novos).

process.env.TZ = process.env.PANELAI_FUSO || process.env.TZ || 'America/Sao_Paulo';

const { firebaseConfig } = await import('../src/cloud/firebase-config.js');
const { Mirror } = await import('../src/cloud/layout.js');
const store = await import('../src/storage/store.js');
const { AGENT_DEVICE, AGENT_META_READ, AGENT_NAME, AGENT_READ, agentMayWrite, refusalReason } = await import('../src/agent/agent.js');
const { COMMANDS, CommandError, runCommand } = await import('../src/agent/commands.js');
const { normalizeDisplayDevice, isValidTimeZone } = await import('../src/display/schedule.js');
const { requestImageGeneration, touchesDisplay } = await import('../src/display/github.js');

const SITE = process.env.PANELAI_SITE || 'https://brunoalmeida87.github.io/PanelAI/';
const EMU = process.env.PANELAI_EMULADOR || '';
const PROJECT = firebaseConfig.projectId;
const AUTH_BASE = EMU ? `http://${EMU}:9099/identitytoolkit.googleapis.com/v1` : 'https://identitytoolkit.googleapis.com/v1';
const DOCS_PATH = `projects/${PROJECT}/databases/(default)/documents`;
const FS_BASE = `${EMU ? `http://${EMU}:8080` : 'https://firestore.googleapis.com'}/v1/${DOCS_PATH}`;
const MAX_TRIES = 3;
const BATCH = 400;

class UserError extends Error {}
const encId = (key) => encodeURIComponent(String(key));
const decId = (id) => decodeURIComponent(id);

// ---------- argumentos ----------

function usage() {
  const lines = Object.entries(COMMANDS).map(([name, c]) => `  ${name.padEnd(18)} ${c.help}`);
  return [
    'Uso: node scripts/agente.mjs <comando> \'<dados em JSON>\' [--simular] [--tela]',
    '',
    'Comandos:',
    ...lines,
    '',
    'Datas: "hoje", "amanhã", "ontem", "quinta", "17/12", "2026-12-17". Refeições: café, almoço, lanche, jantar.',
    'Passo a passo e o que o assistente pode fazer: docs/ASSISTENTE.md.',
  ].join('\n');
}

async function readArgs(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const rest = argv.filter((a) => !a.startsWith('--'));
  const [name, raw] = rest;
  let json = raw;
  if (raw === '-') {
    const chunks = [];
    for await (const c of process.stdin) chunks.push(c);
    json = Buffer.concat(chunks).toString('utf8');
  }
  let args = {};
  if (json != null && json.trim() !== '') {
    try {
      args = JSON.parse(json);
    } catch {
      throw new UserError('Os dados do comando não são um JSON válido. Exemplo: \'{"data":"hoje"}\'.');
    }
  }
  return { name, args, simulate: flags.has('--simular'), screenNow: flags.has('--tela') };
}

// ---------- Firebase (REST) ----------

async function call(url, { method = 'GET', body, token } = {}) {
  const r = await fetch(url, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      // A chave da API pode estar restrita ao site publicado.
      Referer: SITE,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* resposta sem JSON */
  }
  return { status: r.status, ok: r.ok, data };
}

async function signIn() {
  const email = process.env.PANELAI_ASSISTENTE_EMAIL;
  const password = process.env.PANELAI_ASSISTENTE_SENHA;
  if (!email || !password) {
    throw new UserError('Faltam as variáveis PANELAI_ASSISTENTE_EMAIL e PANELAI_ASSISTENTE_SENHA (passo a passo em docs/ASSISTENTE.md).');
  }
  const r = await call(`${AUTH_BASE}/accounts:signInWithPassword?key=${firebaseConfig.apiKey}`, {
    method: 'POST',
    body: { email, password, returnSecureToken: true },
  });
  if (!r.ok) {
    const code = r.data?.error?.message ?? `erro ${r.status}`;
    if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(code)) throw new UserError('E-mail ou senha do assistente não conferem.');
    throw new UserError(`Não consegui entrar com a conta do assistente (${code}).`);
  }
  return { token: r.data.idToken, email: String(r.data.email ?? email).toLowerCase() };
}

function denied(r, what) {
  if (r.status === 403 || r.status === 401) {
    return new UserError(
      `Sem permissão para ${what}. Confira: (1) o e-mail do assistente foi confirmado; (2) ele está em Configurações → Nuvem → Assistente; (3) as regras novas (firestore.rules) foram publicadas no Firebase.`,
    );
  }
  return new UserError(`O Firebase respondeu com erro ${r.status} ao ${what}.`);
}

async function findHousehold(auth) {
  if (process.env.PANELAI_CASA) return process.env.PANELAI_CASA;
  const r = await call(`${FS_BASE}:runQuery`, {
    method: 'POST',
    token: auth.token,
    body: {
      structuredQuery: {
        from: [{ collectionId: 'households' }],
        where: { fieldFilter: { field: { fieldPath: 'agentEmails' }, op: 'ARRAY_CONTAINS', value: { stringValue: auth.email } } },
        limit: 1,
      },
    },
  });
  if (!r.ok) throw denied(r, 'procurar a casa');
  const doc = (r.data ?? []).find((x) => x.document)?.document;
  if (!doc) throw new UserError('Este e-mail ainda não é assistente de nenhuma casa (Configurações → Nuvem → Assistente, no app, com a conta do responsável).');
  return doc.name.split('/').pop();
}

/** Lê o que o assistente pode ler e monta o espelho (o mesmo do app) e as versões dos documentos. */
async function load(auth, casa) {
  const mirror = new Mirror();
  const versions = new Map();
  const base = `${FS_BASE}/households/${casa}`;
  const take = (coll, doc) => {
    const id = decId(doc.name.split('/').pop());
    versions.set(`${coll}\u0000${id}`, doc.updateTime);
    const raw = doc.fields?.v?.stringValue;
    if (typeof raw === 'string') mirror.applyDoc(coll, id, raw);
  };
  for (const coll of AGENT_READ) {
    let pageToken = '';
    do {
      const r = await call(`${base}/${coll}?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`, { token: auth.token });
      if (!r.ok) throw denied(r, `ler ${coll}`);
      for (const doc of r.data?.documents ?? []) take(coll, doc);
      pageToken = r.data?.nextPageToken ?? '';
    } while (pageToken);
  }
  for (const key of AGENT_META_READ) {
    const r = await call(`${base}/meta/${encodeURIComponent(encId(key))}`, { token: auth.token });
    if (r.status === 404) continue;
    if (!r.ok) throw denied(r, `ler meta/${key}`);
    take('meta', r.data);
  }
  return { mirror, versions };
}

function docName(casa, coll, id) {
  return `${DOCS_PATH}/households/${casa}/${coll}/${encId(id)}`;
}

/** Grava. Devolve false se alguém mudou algum desses documentos no meio (refazer). */
async function commit(auth, casa, writes, versions) {
  for (let i = 0; i < writes.length; i += BATCH) {
    const body = {
      writes: writes.slice(i, i + BATCH).map((w) => {
        const version = versions.get(`${w.coll}\u0000${w.id}`);
        const currentDocument = version ? { updateTime: version } : { exists: false };
        if (w.raw == null) return { delete: docName(casa, w.coll, w.id), currentDocument };
        return {
          update: { name: docName(casa, w.coll, w.id), fields: { v: { stringValue: w.raw }, by: { stringValue: auth.email } } },
          updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }],
          currentDocument,
        };
      }),
    };
    const r = await call(`${FS_BASE}:commit`, { method: 'POST', token: auth.token, body });
    if (r.ok) continue;
    const status = r.data?.error?.status;
    if (status === 'FAILED_PRECONDITION' || status === 'ABORTED' || status === 'NOT_FOUND' || status === 'ALREADY_EXISTS') {
      if (i === 0) return false;
      throw new UserError('Parte das mudanças foi gravada e outra parte mudou no meio. Confira no app.');
    }
    throw denied(r, 'gravar');
  }
  return true;
}

// ---------- estado do app ----------

function prepareState(mirror, auth, casa) {
  store.loadFromChanges(mirror.flush());
  store.setState((s) => ({
    ready: true,
    mode: 'cloud',
    cloud: { ...s.cloud, status: 'active', user: { email: auth.email, name: AGENT_NAME }, household: { id: casa }, serverSynced: true, readOnly: false, pending: 0 },
  }));
  if (!process.env.PANELAI_FUSO) {
    const tz = normalizeDisplayDevice(store.getState().settings.displayDevice).timeZone;
    if (isValidTimeZone(tz)) process.env.TZ = tz;
  }
}

function describe(w) {
  const what = w.raw == null ? 'apagar' : 'gravar';
  return `  ${what} ${w.coll}/${w.id}`;
}

async function main() {
  const { name, args, simulate, screenNow } = await readArgs(process.argv.slice(2));
  if (!name || name === 'ajuda' || name === '--help') {
    console.log(usage());
    return;
  }
  if (!COMMANDS[name]) throw new UserError(`Comando "${name}" não existe.\n\n${usage()}`);

  const auth = await signIn();
  const casa = await findHousehold(auth);

  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    const { mirror, versions } = await load(auth, casa);
    prepareState(mirror, auth, casa);
    const ops = [];
    store.setWriter(async (list) => {
      ops.push(...list);
    });

    let result;
    try {
      result = runCommand(name, args);
    } catch (err) {
      // Limites das ações do app (ex.: "Cabem até 30 recados") também são mensagens para a pessoa.
      if (err instanceof CommandError) throw err;
      throw new UserError(err?.message ?? String(err));
    }
    await store.flush();
    if (!ops.length) {
      console.log(result.text);
      return;
    }

    const { writes, errors } = mirror.plan(ops, { device: AGENT_DEVICE, now: Date.now() });
    if (errors.length) throw new UserError(errors.join('\n'));
    const refused = writes.find((w) => !agentMayWrite({ ...w, exists: versions.has(`${w.coll}\u0000${w.id}`) }));
    if (refused) throw new UserError(`Não gravei nada: ${refusalReason(refused)}`);

    if (simulate) {
      console.log(`${result.text}\n\n(simulação: nada foi gravado)\n${writes.map(describe).join('\n')}`);
      return;
    }
    if (!(await commit(auth, casa, writes, versions))) {
      if (attempt === MAX_TRIES) throw new UserError('Os dados mudaram várias vezes enquanto eu gravava. Tente de novo em instantes.');
      continue;
    }
    console.log(result.text);
    await afterWrite({ result, ops, screenNow });
    return;
  }
}

/** Pede a imagem nova ao GitHub, como o app faz depois de uma mudança. */
async function afterWrite({ result, ops, screenNow }) {
  const s = store.getState();
  if (screenNow && result.screen !== 'now') {
    // "--tela": grava o pedido "atualizar a tela agora" também.
    const { writes } = await recordScreenRequest();
    if (!writes) return;
  }
  const now = screenNow || result.screen === 'now';
  const auto = normalizeDisplayDevice(s.settings.displayDevice).autoGenerate && touchesDisplay(ops, s.displayLayouts);
  if (!now && !auto) return;
  const r = await requestImageGeneration({ token: s.githubToken });
  if (r.ok) {
    console.log(
      now
        ? 'Tela: imagem nova pedida ao GitHub (leva uns 3 minutos); a tela redesenha na próxima conferência.'
        : 'Tela: imagem nova pedida ao GitHub; a tela mostra no próximo horário de atualização (para já, use --tela).',
    );
  } else console.log(`Tela: não consegui pedir a imagem nova (${r.message}).`);
}

/** Usado pelo --tela: grava meta/agentScreen numa segunda ida (os dados do comando já estão gravados). */
async function recordScreenRequest() {
  const auth = await signIn();
  const casa = await findHousehold(auth);
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    const { mirror, versions } = await load(auth, casa);
    const { writes } = mirror.plan([{ store: 'meta', type: 'put', value: { key: 'agentScreen', value: { requestedAt: Date.now() } } }], { device: AGENT_DEVICE });
    if (await commit(auth, casa, writes, versions)) return { writes };
  }
  console.log('Tela: não consegui gravar o pedido de atualização.');
  return { writes: null };
}

try {
  await main();
} catch (err) {
  if (err instanceof UserError || err instanceof CommandError) {
    console.error(`Erro: ${err.message}`);
    process.exit(1);
  }
  console.error(err);
  process.exit(2);
}

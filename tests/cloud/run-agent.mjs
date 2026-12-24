// Assistente (agentEmails) nos emuladores do Firebase: o programa scripts/agente.mjs grava
// cardápio, tarefas, compras e o pedido da tela, e as regras (firestore.rules) recusam o
// que ele não pode fazer. Nada toca o projeto real.
//
// Uso: npm run test:cloud (roda junto com os outros testes da nuvem).

import { execFile } from 'node:child_process';
import { isDeepStrictEqual, promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const HOST = '127.0.0.1';
const PROJECT = 'demo-panelai';
const API_KEY = 'demo-key';
const AUTH = `http://${HOST}:9099`;
const DOCS = `http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const CASA = 'casa-do-assistente';
const OWNER = 'dona@exemplo.com';
const AGENT = 'claude@exemplo.com';
const OUTSIDER = 'curioso@exemplo.com';
const PASSWORD = 'segredo123';
const SCRIPT = fileURLToPath(new URL('../../scripts/agente.mjs', import.meta.url));
const CONFIG = JSON.stringify({ apiKey: API_KEY, authDomain: `${PROJECT}.firebaseapp.com`, projectId: PROJECT, appId: '1:1:web:demo' });

const results = [];
async function step(name, fn) {
  try {
    const detail = await fn();
    results.push(true);
    console.log(`✔ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    results.push(false);
    console.log(`✘ ${name} — ${String(err?.message ?? err).split('\n').slice(0, 4).join(' | ')}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// ---------- contas e dados ----------

async function createUser(email, verified = true) {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
  });
  const { localId } = await r.json();
  if (verified) {
    await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
      body: JSON.stringify({ localId, emailVerified: true }),
    });
  }
}

async function tokenOf(email) {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
  });
  return (await r.json()).idToken;
}

const str = (v) => ({ stringValue: v });
const arr = (list) => ({ arrayValue: { values: list.map(str) } });

/** Grava ignorando as regras (conta "owner" do emulador). */
async function adminSet(path, fields) {
  const r = await fetch(`${DOCS}/${path}`, { method: 'PATCH', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ fields }) });
  assert(r.ok, `adminSet ${path}: ${r.status}`);
}
const adminRecord = (coll, id, value) => adminSet(`households/${CASA}/${coll}/${encodeURIComponent(id)}`, { v: str(JSON.stringify(value)), by: str(OWNER), t: { timestampValue: new Date().toISOString() } });

async function adminGet(path) {
  const r = await fetch(`${DOCS}/${path}`, { headers: { authorization: 'Bearer owner' } });
  return r.ok ? r.json() : null;
}
async function adminList(coll) {
  const r = await fetch(`${DOCS}/households/${CASA}/${coll}?pageSize=300`, { headers: { authorization: 'Bearer owner' } });
  return ((await r.json()).documents ?? []).map((d) => ({ id: decodeURIComponent(d.name.split('/').pop()), by: d.fields.by?.stringValue, v: JSON.parse(d.fields.v.stringValue) }));
}

/** Pedido com a conta de alguém (passa pelas regras). Devolve o status HTTP. */
async function as(email, path, { method = 'GET', body } = {}) {
  const r = await fetch(`${DOCS}${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await tokenOf(email)}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  return r.status;
}
const writeAs = (email, coll, id, value) =>
  as(email, ':commit', {
    method: 'POST',
    body: {
      writes: [
        {
          update: { name: `projects/${PROJECT}/databases/(default)/documents/households/${CASA}/${coll}/${id}`, fields: { v: str(JSON.stringify(value)), by: str(email) } },
          updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
    },
  });

async function agente(cmd, args, extra = []) {
  try {
    const { stdout } = await run(process.execPath, [SCRIPT, cmd, JSON.stringify(args), ...extra], {
      env: { ...process.env, PANELAI_EMULADOR: HOST, VITE_FIREBASE_CONFIG: CONFIG, PANELAI_ASSISTENTE_EMAIL: AGENT, PANELAI_ASSISTENTE_SENHA: PASSWORD, PANELAI_FUSO: 'America/Sao_Paulo' },
    });
    return { ok: true, out: stdout };
  } catch (err) {
    return { ok: false, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
}

// ---------- testes ----------

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

await createUser(OWNER);
await createUser(AGENT);
await createUser(OUTSIDER);
await adminSet(`households/${CASA}`, { name: str('Casa do teste do assistente'), ownerEmail: str(OWNER), memberEmails: arr([OWNER]), createdAt: { timestampValue: new Date().toISOString() } });
await adminRecord('meta', 'settings', { key: 'settings', value: { displayLayoutId: 'lay_cozinha', displayDevice: { timeZone: 'America/Sao_Paulo', code: 'a'.repeat(32) } } });
const MENU_CARD = { id: 'card_menu', type: 'menuDay', x: 0, y: 1, w: 6, h: 4, title: '', showTitle: true, fontScale: 1, border: 'line', invert: false, options: { day: 'today', foodStyle: 'list' } };
await adminRecord('displayLayouts', 'lay_cozinha', { id: 'lay_cozinha', name: 'Cozinha', grid: { cols: 12, rows: 8 }, cards: [MENU_CARD] });
await adminRecord('photos', 'foto_1', { id: 'foto_1', name: 'Família' });
await adminRecord('children', 'c1', { id: 'c1', name: 'Vicente' });

await step('antes de ser cadastrado, o assistente não acha a casa', async () => {
  const r = await agente('ver-cardapio', {});
  assert(!r.ok && /ainda não é assistente/.test(r.out), r.out);
});

await step('o responsável cadastra o assistente (pessoa da casa não pode ser assistente)', async () => {
  const patch = (list) =>
    as(OWNER, `/households/${CASA}?updateMask.fieldPaths=agentEmails`, { method: 'PATCH', body: { fields: { agentEmails: arr(list) } } });
  assert((await patch([OWNER])) === 403, 'aceitou o e-mail do responsável como assistente');
  assert((await patch([AGENT])) === 200, 'não cadastrou o assistente');
});

await step('quem não é responsável não cadastra assistente', async () => {
  const s = await as(OUTSIDER, `/households/${CASA}?updateMask.fieldPaths=agentEmails`, { method: 'PATCH', body: { fields: { agentEmails: arr([OUTSIDER]) } } });
  assert(s === 403, `status ${s}`);
});

await step('lança o cardápio de hoje (jantar = almoço)', async () => {
  const r = await agente('cardapio', { data: 'hoje', refeicoes: { café: 'bolinho + mamão com aveia', almoço: ['batata', 'feijão'], lanche: 'bolinho', jantar: 'almoço' } });
  assert(r.ok, r.out);
  const weeks = await adminList('weeks');
  assert(weeks.length === 1 && weeks[0].by === AGENT, `semanas: ${JSON.stringify(weeks.map((w) => [w.id, w.by]))}`);
  const day = weeks[0].v.meals[today];
  const texts = (slot) => day[slot].map((e) => e.text).join('|');
  assert(texts('almoco') === 'Batata|Feijão' && texts('jantar') === 'Batata|Feijão', JSON.stringify(day));
  assert(texts('lanche_manha') === 'Bolinho|Mamão com aveia', JSON.stringify(day));
  const meta = await adminGet(`households/${CASA}/meta/mealTexts`);
  assert(meta, 'não gravou o histórico de comidas');
  return 'gravado pela conta do assistente';
});

await step('trocar o cardápio do dia substitui (e grava por cima da versão que leu)', async () => {
  const r = await agente('cardapio', { refeicoes: { almoço: 'sopa' } });
  assert(r.ok, r.out);
  const [w] = await adminList('weeks');
  assert(w.v.meals[today].almoco.map((e) => e.text).join() === 'Sopa', JSON.stringify(w.v.meals[today].almoco));
  assert(w.v.meals[today].jantar.map((e) => e.text).join('|') === 'Batata|Feijão', 'mexeu no jantar');
});

await step('tarefa, compras e compromisso', async () => {
  for (const [cmd, args] of [
    ['tarefa', { titulo: 'Lavar roupa', categoria: 'Roupas' }],
    ['tarefa-feita', { titulo: 'Lavar roupa' }],
    ['comprar', { itens: ['Leite', 'Pão'] }],
    ['comprei', { itens: ['leite'] }],
    ['compromisso', { titulo: 'Pediatra', data: 'amanhã', hora: '15h' }],
    ['recado', { titulo: 'Lembrete', texto: 'Levar a vacina' }],
  ]) {
    const r = await agente(cmd, args);
    assert(r.ok, `${cmd}: ${r.out}`);
  }
  const tasks = await adminList('tasks');
  assert(tasks.length === 1 && tasks[0].v.status === 'done' && tasks[0].v.createdBy === 'Claude', JSON.stringify(tasks.map((t) => t.v)));
  const items = await adminList('items');
  assert(items.find((i) => i.v.name === 'Leite')?.v.inStock === true, JSON.stringify(items.map((i) => i.v)));
  assert((await adminList('events')).length === 1, 'sem compromisso');
  assert((await adminList('notes')).length === 1, 'sem recado');
});

await step('"atualizar-tela" grava só meta/agentScreen (sem chave do GitHub, só avisa)', async () => {
  const r = await agente('atualizar-tela', {});
  assert(r.ok && /Falta a chave do GitHub/.test(r.out), r.out);
  const doc = await adminGet(`households/${CASA}/meta/agentScreen`);
  const v = JSON.parse(doc.fields.v.stringValue);
  assert(v.value.requestedAt > Date.now() - 60_000, JSON.stringify(v));
});

await step('troca o card do cardápio por um recado e volta igual (layout que já existe)', async () => {
  assert((await agente('recado', { titulo: 'Feliz Natal', texto: '🎄 Feliz Natal!' })).ok, 'não criou o recado');
  const r = await agente('display-recado', { recado: 'Feliz Natal', card: 'cardápio' });
  assert(r.ok, r.out);
  const lay = async () => JSON.parse((await adminGet(`households/${CASA}/displayLayouts/lay_cozinha`)).fields.v.stringValue);
  const card = (await lay()).cards[0];
  assert(card.type === 'note' && card.x === 0 && card.w === 6 && card.before?.type === 'menuDay', JSON.stringify(card));
  const v = await agente('display-voltar', { card: 'card_menu' });
  assert(v.ok, v.out);
  const back = (await lay()).cards[0];
  assert(isDeepStrictEqual(back, MENU_CARD), JSON.stringify(back));
  return 'gravado pela conta do assistente';
});

await step('o assistente NÃO cria nem apaga layouts', async () => {
  assert((await writeAs(AGENT, 'displayLayouts', 'lay_novo', { id: 'lay_novo', cards: [] })) === 403, 'criou um layout');
  assert((await as(AGENT, `/households/${CASA}/displayLayouts/lay_cozinha`, { method: 'DELETE' })) === 403, 'apagou o layout');
});

await step('o assistente NÃO lê fotos, crianças, nem a lista de meta', async () => {
  for (const path of [`/households/${CASA}/photos/foto_1`, `/households/${CASA}/children`, `/households/${CASA}/meta`, `/households/${CASA}/montessoriLogs`]) {
    const s = await as(AGENT, path);
    assert(s === 403, `${path}: status ${s}`);
  }
});

await step('o assistente NÃO grava configurações, fotos nem a chave do GitHub', async () => {
  for (const [coll, id] of [
    ['meta', 'settings'],
    ['meta', 'github'],
    ['meta', 'calendars'],
    ['displayLayouts', 'l1'],
    ['photos', 'foto_2'],
    ['montessoriLogs', 'm1'],
    ['marks', 'weeks~2026-12-14~outroaparelho'],
  ]) {
    const s = await writeAs(AGENT, coll, id, { key: id });
    assert(s === 403, `${coll}/${id}: status ${s}`);
  }
});

await step('o assistente NÃO muda a casa (não vira pessoa da casa)', async () => {
  const s = await as(AGENT, `/households/${CASA}?updateMask.fieldPaths=memberEmails`, { method: 'PATCH', body: { fields: { memberEmails: arr([OWNER, AGENT]) } } });
  assert(s === 403, `status ${s}`);
});

await step('o assistente NÃO apaga semanas do cardápio', async () => {
  const [w] = await adminList('weeks');
  const s = await as(AGENT, `/households/${CASA}/weeks/${w.id}`, { method: 'DELETE' });
  assert(s === 403, `status ${s}`);
});

await step('quem está fora da casa continua sem ver nada', async () => {
  assert((await as(OUTSIDER, `/households/${CASA}/weeks`)) === 403, 'leu o cardápio');
  assert((await writeAs(OUTSIDER, 'weeks', '2026-12-14', {})) === 403, 'gravou o cardápio');
});

await step('assistente removido perde o acesso na hora', async () => {
  const s = await as(OWNER, `/households/${CASA}?updateMask.fieldPaths=agentEmails`, { method: 'PATCH', body: { fields: { agentEmails: arr([]) } } });
  assert(s === 200, `status ${s}`);
  const r = await agente('ver-cardapio', {});
  assert(!r.ok, r.out);
  assert((await as(AGENT, `/households/${CASA}/weeks`)) === 403, 'ainda lê o cardápio');
});

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed} de ${results.length} testes do assistente passaram.`);
process.exit(failed ? 1 : 0);

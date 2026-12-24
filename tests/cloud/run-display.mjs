// Teste da publicação da imagem do display (scripts/display-png.mjs --publicar),
// com o app e a conta de tela apontando para os emuladores do Firebase (nada
// toca o projeto real).
//
// Uso: npm run test:cloud   (roda depois de run-cloud.mjs e run-login.mjs)
// Requer o pacote "playwright" com Chromium, como os testes de ponta a ponta.
//
// Confere: a conta de tela entra pela tela de entrar e só vê o display; o
// script grava tela.png e as imagens de cada horário (1 bit, 800 × 480) e
// config.json no endereço secreto; nada é gravado na casa pela conta de tela;
// "Atualizar a tela agora" salva a chave do GitHub, pede a imagem (GitHub
// simulado) e marca o pedido; as telas dos botões KEY1 e KEY2 saem em tela-botao1.png e
// tela-botao2.png (KEY2 = calendário do mês, com uma agenda .ics lida pelo gerador);
// a tela grava a bateria sem login (só os campos certos) e ela aparece em
// Configurações; publicação desligada não grava nada; senha errada falha com
// mensagem clara.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPreview } from '../servidor.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = path.join(root, 'tests/cloud/dist-display');
const HOST = '127.0.0.1';
const PROJECT = 'demo-panelai';
const API_KEY = 'demo-key';
const PORT = 4399;
const BASE = `http://localhost:${PORT}/PanelAI/`;
const AUTH = `http://${HOST}:9099`;
const FS = `http://${HOST}:8080`;
const CONFIG = JSON.stringify({ apiKey: API_KEY, authDomain: `${PROJECT}.firebaseapp.com`, projectId: PROJECT, appId: '1:1:web:demo' });
const OWNER = 'casa@exemplo.com';
const SCREEN = 'painel@exemplo.com';
const PASSWORD = 'segredo123';

process.env.VITE_FIREBASE_CONFIG = CONFIG;

const results = [];
async function step(name, fn) {
  try {
    const detail = await fn();
    results.push(true);
    console.log(`✔ [display] ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    results.push(false);
    console.log(`✘ [display] ${name} — ${String(err?.message ?? err).split('\n')[0]}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function run(cmd, args, env = {}, { capture = false } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'ignore', shell: process.platform === 'win32' });
    let out = '';
    if (capture) {
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => (out += d));
    }
    p.on('exit', (code) => (capture ? resolve({ code, out }) : code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} saiu com ${code}`))));
  });
}

async function createVerifiedUser(email) {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
  });
  const { localId } = await r.json();
  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: JSON.stringify({ localId, emailVerified: true }),
  });
}

async function loadRules(firstSetup) {
  let rules = await readFile(path.join(root, 'firestore.rules'), 'utf8');
  if (firstSetup) rules = rules.replace('allow create: if false;', 'allow create: if canCreateHousehold(casa);');
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}:securityRules`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ content: rules }] } }),
  });
}

/** Todos os documentos de uma coleção da casa, ignorando as regras. */
async function adminList(p) {
  const r = await fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${p}?pageSize=1000`, { headers: { authorization: 'Bearer owner' } });
  return (await r.json()).documents ?? [];
}

/** Fotos da tela de Configurações (computador e celular), só com PANELAI_CAPTURA=pasta. */
async function capturarAjustes(page, nome) {
  const pasta = process.env.PANELAI_CAPTURA;
  const antes = page.viewportSize();
  await page.screenshot({ path: path.join(pasta, `${nome}-computador.png`), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(pasta, `${nome}-celular.png`), fullPage: true });
  await page.setViewportSize(antes);
  await page.waitForTimeout(300);
}

const publishScript = (dir, env = {}) =>
  run('node', ['scripts/display-png.mjs', '--publicar', dir, '--site', BASE], { PANELAI_TELA_EMAIL: SCREEN, PANELAI_TELA_SENHA: PASSWORD, GITHUB_ACTIONS: '', GITHUB_OUTPUT: '', ...env }, { capture: true });

// ---------- preparação: app dos emuladores e casa com conta de tela ----------

await run('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir'], { VITE_FIREBASE_CONFIG: CONFIG, VITE_FIREBASE_EMULATOR: HOST });
// Agenda "do Google" de teste (arquivo .ics servido pelo próprio preview).
const AGENDA_ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:teste-1',
  `DTSTART;VALUE=DATE:${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
  'RRULE:FREQ=WEEKLY;COUNT=3',
  'SUMMARY:Evento do Google teste',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');
await writeFile(path.join(outDir, 'agenda-teste.ics'), AGENDA_ICS);
const server = await startPreview({ port: PORT, url: BASE, outDir });

await createVerifiedUser(OWNER);
await createVerifiedUser(SCREEN);
await loadRules(true);

const cloud = await import('../../src/cloud/cloud.js?display=dona');
cloud.configureCloud({ appName: 'dona', emulatorHost: HOST, deviceId: 'dona' });
await cloud.signInEmail(OWNER, PASSWORD);
const { buildSeed } = await import('../../src/data/seed.js');
const { seedOps } = await import('../../src/storage/store.js');
const { newLayout } = await import('../../src/display/model.js');
const { buttonImageFile, newPublishCode, slotImageFile } = await import('../../src/display/schedule.js');
const { pngSize } = await import('../../scripts/lib/png.mjs');

const CODE = newPublishCode();
const seed = buildSeed();
const layout = newLayout({ name: 'Cozinha teste' }, { name: 'Dona' });
// Layouts das telas dos botões: KEY1 = semana, KEY2 = calendário do mês.
const key1Layout = newLayout({ name: 'Semana teste', presetId: 'semana' }, { name: 'Dona' });
const key2Layout = newLayout({ name: 'Calendário teste', presetId: 'calendario' }, { name: 'Dona' });
seed.displayLayouts = { [layout.id]: layout, [key1Layout.id]: key1Layout, [key2Layout.id]: key2Layout };
// Recado (coleção notes, aba Tarefas → Recados) no lugar do card "Pendências" da tela principal.
const { newNote } = await import('../../src/models/notes.js');
const note = newNote(
  // Com emojis como o teclado do celular escreve (❤️ = ❤ + pedido de cor U+FE0F).
  { title: 'Avisos teste', format: 'items', text: 'Antes de sair ❤️:', items: [{ id: 'i1', text: 'Fechar o gás 🔥' }, { id: 'i2', text: 'Regar as plantas 🌱', done: true }] },
  { name: 'Dona' },
);
seed.notes = { [note.id]: note };
const pendingCard = layout.cards.find((c) => c.type === 'pending');
Object.assign(pendingCard, { type: 'note', options: { noteId: note.id } });
// Calendário: um compromisso e um aniversário; e duas agendas "do Google" (uma quebrada).
const { newEvent } = await import('../../src/models/calendar.js');
const todayIso = new Date().toISOString().slice(0, 10);
const ev = newEvent({ title: 'Consulta teste', date: todayIso, time: '15:00' }, { name: 'Dona' });
const bday = newEvent({ kind: 'birthday', title: 'Vó teste', date: `1950${todayIso.slice(4)}` }, { name: 'Dona' });
seed.events = { [ev.id]: ev, [bday.id]: bday };
seed.calendars = [
  { id: 'g1', name: 'Agenda teste', url: `${BASE}agenda-teste.ics` },
  { id: 'g2', name: 'Agenda quebrada', url: `${BASE}nao-existe-segredo.ics` },
];
// Último "Atualizar a tela agora": há 20 min (a tela de Configurações já não acompanha esse pedido).
const REQUESTED = Date.now() - 20 * 60_000;
seed.settings = {
  ...seed.settings,
  displayLayoutId: layout.id,
  displayDevice: {
    times: ['06:00', '18:00'],
    timeZone: 'America/Sao_Paulo',
    code: CODE,
    checkMinutes: 15,
    requestedAt: REQUESTED,
    key1LayoutId: key1Layout.id,
    key2LayoutId: key2Layout.id,
    buttonMinutes: 10,
  },
};
// Chave do GitHub da casa (meta/github): a conta de tela lê junto, sem efeito no display.
seed.githubToken = `github_pat_${'T3st'.repeat(20)}`;
const hid = await cloud.createHousehold('Casa do display', seedOps(seed));
await cloud.addViewer(hid, SCREEN);
await loadRules(false);

/** Grava as configurações da casa como o app grava (registro "settings" em meta). */
async function setSettings(patch) {
  cloud.startSync(hid, { onChanges() {}, onHousehold() {}, onPending() {}, onError() {} });
  seed.settings = { ...seed.settings, ...patch };
  await cloud.writeOps([{ store: 'meta', type: 'put', value: { key: 'settings', value: seed.settings } }]);
  await new Promise((r) => setTimeout(r, 1000));
  cloud.stopSync();
}

const tmp = await mkdtemp(path.join(os.tmpdir(), 'panelai-display-'));
const browser = await chromium.launch();

// ---------- testes ----------

await step('conta de tela entra pela tela de entrar e só vê o display', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}#/cardapio`);
  await page.getByRole('button', { name: 'Entrar com e-mail e senha' }).click({ timeout: 20000 });
  await page.locator('form input[type=email]').fill(SCREEN);
  await page.locator('form input[type=password]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByText('conta de tela').first().waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: 'Entrar na casa' }).click();
  await page.getByRole('heading', { name: 'Conta da tela' }).waitFor({ timeout: 30000 });
  assert((await page.getByRole('heading', { name: 'Cardápio' }).count()) === 0, 'o cardápio não deveria aparecer para a conta de tela');
  await page.getByRole('link', { name: 'Ver a tela' }).click();
  await page.locator('.display-fullscreen .eink-frame').waitFor({ timeout: 30000 });
  // O recado chega pela nuvem à conta de tela (coleção nova, regra genérica).
  const recado = page.locator('.display-fullscreen .eink-recado');
  await recado.getByText('Fechar o gás').waitFor({ timeout: 15000 });
  assert((await recado.locator('li.done').innerText()).includes('Regar as plantas'), 'o item marcado do recado deveria aparecer com ✓');
  // Emojis em preto e branco: sem o pedido de cor e com a fonte Noto Emoji.
  assert((await recado.locator('.recado-text').textContent()) === 'Antes de sair ❤:', 'o pedido de cor do emoji deveria sair na tela');
  assert((await recado.evaluate((el) => getComputedStyle(el).fontFamily)).includes('Noto Emoji'), 'a tela deveria usar a fonte de emojis');
  const titles = await page.locator('.display-fullscreen .eink-title').allTextContents();
  assert(titles.includes('Avisos teste'), `o título do card deveria ser o nome do recado (${titles.join(' | ')})`);
  assert(!errors.length, errors[0]);
  await page.close();
});

let published = null; // config.json da primeira publicação

await step('publica tela.png, as imagens de cada horário, a tela do botão (1 bit, 800 × 480) e config.json no endereço secreto', async () => {
  const before = Date.now();
  // Saídas para o workflow (como no GitHub): "despertar" liga o despertador da próxima geração.
  const outputs = path.join(tmp, 'saidas.txt');
  const { code, out } = await publishScript(tmp, { GITHUB_OUTPUT: outputs });
  assert(code === 0, `o script falhou: ${out.trim().split('\n').pop()}`);
  assert(!out.includes(CODE), 'o código secreto apareceu no log');
  const dir = path.join(tmp, 'tela', CODE);
  const png = await readFile(path.join(dir, 'tela.png'));
  if (process.env.PANELAI_CAPTURA) await writeFile(path.join(process.env.PANELAI_CAPTURA, 'tela-publicada.png'), png);
  const size = pngSize(png);
  assert(size.width === 800 && size.height === 480, `tamanho ${size.width}×${size.height}`);
  assert(size.bitDepth === 1 && size.colorType === 0, `PNG deveria ser 1 bit em cinza (veio ${size.bitDepth}/${size.colorType})`);
  const cfg = JSON.parse(await readFile(path.join(dir, 'config.json'), 'utf8'));
  assert(cfg.versao === 4 && cfg.largura === 800 && cfg.altura === 480, 'cabeçalho do config.json');
  assert(cfg.bateria_tela === 1, 'bateria no canto da tela (padrão: mostra)');
  assert(JSON.stringify(cfg.horarios) === '["06:00","18:00"]' && cfg.fuso === 'America/Sao_Paulo', 'horários e fuso');
  assert(cfg.gerado * 1000 >= before - 1000 && cfg.referencia >= cfg.gerado, 'momentos da imagem');
  assert(cfg.proximas.length >= 10 && cfg.proximas[0] > cfg.gerado, 'próximas atualizações');
  for (let i = 1; i < cfg.proximas.length; i++) assert(cfg.proximas[i] > cfg.proximas[i - 1], 'próximas em ordem');
  // Despertador: 10 minutos antes do primeiro horário que ainda dá tempo de preparar.
  const saidas = await readFile(outputs, 'utf8');
  const despertar = Number(/^despertar=(\d+)$/m.exec(saidas)?.[1]);
  assert(/^publicado=true$/m.test(saidas), `saídas do workflow: ${saidas}`);
  assert(cfg.proximas.slice(0, 2).some((p) => despertar === p - 600) && despertar * 1000 > Date.now(), `despertar: ${despertar} (próximas ${cfg.proximas.slice(0, 2)})`);
  assert(out.includes('Próxima geração automática:'), 'o log não diz quando é a próxima geração');
  // Pedido de "Atualizar a tela agora" e conferência a cada 15 min, das 6h às 23h.
  assert(cfg.pedido === Math.floor(REQUESTED / 1000), `pedido: ${cfg.pedido}`);
  // 8 dias de janelas (6h–23h); depois das 23h a de hoje já passou e ficam 7 (14 números).
  assert(
    cfg.conferir_cada === 900 && [14, 16].includes(cfg.conferir.length) && cfg.conferir[1] - cfg.conferir[0] <= 17 * 3600,
    `janelas de conferência (${cfg.conferir.length})`,
  );
  // Telas dos botões e para onde mandar a bateria (o emulador, nos testes).
  assert(cfg.botao1 === 1 && cfg.botao2 === 1 && cfg.botao_por === 600, `telas dos botões: ${cfg.botao1}/${cfg.botao2}/${cfg.botao_por}`);
  assert(cfg.relatorio === `${FS}/v1/projects/${PROJECT}/databases/(default)/documents:commit`, `relatorio: ${cfg.relatorio}`);
  assert(cfg.relatorio_doc === `projects/${PROJECT}/databases/(default)/documents/households/${hid}/telaStatus/${CODE}`, 'relatorio_doc');
  const key1 = await readFile(path.join(dir, buttonImageFile(1)));
  const key2 = await readFile(path.join(dir, buttonImageFile(2)));
  for (const b of [key1, key2]) {
    const bs = pngSize(b);
    assert(bs.width === 800 && bs.height === 480 && bs.bitDepth === 1, `tela do botão: ${bs.width}×${bs.height}`);
    assert(!b.equals(png), 'a tela do botão deveria ser outro layout');
  }
  assert(!key1.equals(key2), 'KEY1 e KEY2 deveriam mostrar layouts diferentes');
  // Agendas: a boa entrou (3 ocorrências semanais, as que caem perto de hoje), a quebrada só avisa, sem mostrar o endereço.
  const m = /Agendas do Google: (\d+) eventos/.exec(out);
  assert(m && Number(m[1]) >= 2, `eventos do Google: ${m?.[1]}`);
  assert(out.includes('agenda "Agenda quebrada" não lida'), 'deveria avisar da agenda quebrada');
  assert(!out.includes('nao-existe-segredo'), 'o endereço da agenda apareceu no log');
  published = cfg;
  // Uma imagem pronta para cada horário, no mesmo formato.
  const files = (await readdir(dir)).sort();
  const expected = ['config.json', 'tela.png', buttonImageFile(1), buttonImageFile(2), ...cfg.proximas.map(slotImageFile)].sort();
  assert(JSON.stringify(files) === JSON.stringify(expected), `arquivos: ${files.join(', ')}`);
  let differs = 0;
  for (const sec of cfg.proximas) {
    const slot = await readFile(path.join(dir, slotImageFile(sec)));
    const ss = pngSize(slot);
    assert(ss.width === 800 && ss.height === 480 && ss.bitDepth === 1, `imagem do horário ${sec}: ${ss.width}×${ss.height}`);
    if (!slot.equals(png)) differs++;
  }
  // Os horários de outros dias mostram outra data: as imagens não podem ser todas iguais à principal.
  assert(differs > 0, 'as imagens dos horários deveriam mostrar os seus dias');
  return `${png.length} bytes + ${cfg.proximas.length} imagens de horário`;
});

await step('a conta de tela não gravou nada na casa', async () => {
  for (const coll of ['tasks', 'meta', 'marks', 'displayLayouts', 'weeks']) {
    const docs = await adminList(`households/${hid}/${coll}`);
    const byScreen = docs.filter((d) => d.fields?.by?.stringValue === SCREEN);
    assert(!byScreen.length, `${coll}: ${byScreen.length} documento(s) gravado(s) pela conta de tela`);
  }
});

/**
 * O que o aparelho manda (esphome/panelai_tela.h → corpo_relatorio), pela API REST,
 * SEM login. `extra` mexe nos campos para conferir que as regras recusam.
 */
function deviceReport({ doc, bateria = 87, volts = 3.91, versao = '1.8.0', falhas = 0, extra = {}, serverTime = true }) {
  const fields = { bateria: { integerValue: String(bateria) }, volts: { doubleValue: volts }, versao: { stringValue: versao }, falhas: { integerValue: String(falhas) }, ...extra };
  if (!serverTime) fields.em = { timestampValue: '2026-01-01T00:00:00Z' };
  const write = { update: { name: doc, fields } };
  if (serverTime) write.updateTransforms = [{ fieldPath: 'em', setToServerValue: 'REQUEST_TIME' }];
  return fetch(published.relatorio, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ writes: [write] }) });
}

await step('a tela grava a bateria sem login, só com os campos certos', async () => {
  assert(published, 'sem config.json publicado');
  const doc = published.relatorio_doc;
  // Sem o registro criado por uma pessoa da casa, o aparelho não consegue gravar (nada de códigos inventados).
  const before = await deviceReport({ doc });
  assert(before.status === 403, `sem o registro da casa deveria ser recusado (HTTP ${before.status})`);
  const otherCode = doc.replace(CODE, newPublishCode());
  assert((await deviceReport({ doc: otherCode })).status === 403, 'código inventado deveria ser recusado');
  // Uma pessoa da casa cria o registro (o app faz isso ao abrir Configurações → Tela e-ink).
  await cloud.ensureScreenStatus(hid, CODE);
  await cloud.ensureScreenStatus(hid, CODE); // de novo: não apaga nada
  const ok = await deviceReport({ doc });
  assert(ok.status === 200, `gravação do aparelho recusada: HTTP ${ok.status} ${await ok.text()}`);
  const saved = (await adminList(`households/${hid}/telaStatus`)).find((d) => d.name.endsWith(`/telaStatus/${CODE}`));
  assert(saved?.fields?.bateria?.integerValue === '87' && saved.fields.versao.stringValue === '1.8.0' && saved.fields.em?.timestampValue, 'documento da tela');
  // As regras recusam: campo a mais, hora inventada, bateria fora da faixa, código inválido, casa que não existe.
  // (Um de cada vez: pedidos simultâneos no mesmo documento dão "conflito" no emulador.)
  const bad = [
    ['campo a mais', { doc, extra: { v: { stringValue: 'x' } } }],
    ['hora do aparelho', { doc, serverTime: false }],
    ['bateria 150%', { doc, bateria: 150 }],
    ['código curto', { doc: doc.replace(CODE, 'curto') }],
    ['outra casa', { doc: doc.replace(`/households/${hid}/`, '/households/nao-existe/') }],
    ['outra coleção', { doc: doc.replace('/telaStatus/', '/tasks/') }],
  ];
  for (const [name, opts] of bad) {
    const r = await deviceReport(opts);
    assert(r.status === 403, `${name}: deveria ser recusado (HTTP ${r.status})`);
  }
  // Valores de volta ao normal para a tela de Configurações.
  assert((await deviceReport({ doc, bateria: 64 })).status === 200, 'segunda gravação');
});

/** Entra pela tela de entrar, como uma pessoa faria. */
async function uiSignIn(page, email) {
  await page.goto(`${BASE}#/cardapio`);
  await page.getByRole('button', { name: 'Entrar com e-mail e senha' }).click({ timeout: 20000 });
  await page.locator('form input[type=email]').fill(email);
  await page.locator('form input[type=password]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await Promise.all([page.waitForEvent('load', { timeout: 30000 }), page.getByRole('button', { name: 'Entrar na casa' }).click({ timeout: 20000 })]);
}

/** Registro do app guardado num documento da casa ({ v: JSON }). */
async function readRecord(coll, id) {
  const doc = (await adminList(`households/${hid}/${coll}`)).find((d) => d.name.endsWith(`/${coll}/${id}`));
  return doc ? JSON.parse(doc.fields.v.stringValue) : null;
}

await step('"Atualizar a tela agora": salva a chave do GitHub, pede a imagem e marca o pedido', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // GitHub simulado: nada sai para a internet.
  const calls = [];
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type, accept, x-github-api-version',
  };
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    if (req.method() !== 'OPTIONS') calls.push({ url: req.url(), auth: req.headers().authorization, body: req.postData() });
    await route.fulfill({ status: 204, headers: cors });
  });
  await uiSignIn(page, OWNER);
  // Depois de entrar o app abre o cardápio; só então vai para as Configurações.
  await page.getByRole('heading', { name: 'Cardápio' }).first().waitFor({ timeout: 30000 });
  await page.goto(`${BASE}#/ajustes`);
  const tela = page.locator('section[aria-labelledby="tela-eink"]');
  await tela
    .getByRole('button', { name: 'Atualizar a tela agora' })
    .waitFor({ timeout: 30000 })
    .catch(async (e) => {
      const text = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
      throw new Error(`${e.message.split('\n')[0]} — na página: ${text.slice(0, 400)}`);
    });
  // Bateria mandada pela tela (passo anterior).
  await tela.getByText('Bateria da tela: 64%').waitFor({ timeout: 15000 });
  await tela.getByText('Programa da tela: 1.8.0').waitFor({ timeout: 5000 });
  // Básico (1.16): o do dia a dia; chave, endereço, botões KEY1/KEY2 e pessoas ficam no Avançado.
  await tela.getByRole('button', { name: 'Remover o horário 06:00' }).waitFor({ timeout: 5000 });
  for (const hidden of ['Chave do GitHub', 'Endereço para o aparelho', 'Botões KEY1 e KEY2', 'Mostrar a bateria no canto da tela']) {
    assert((await tela.getByText(hidden).count()) === 0, `"${hidden}" deveria ficar no Avançado`);
  }
  for (const hidden of ['Pessoas da casa', 'Contas de tela (só leitura)', 'Assistente (Claude)', 'Convidar pessoa']) {
    assert((await page.getByText(hidden, { exact: true }).count()) === 0, `"${hidden}" deveria ficar no Avançado`);
  }
  assert((await page.getByRole('button', { name: 'Importar' }).count()) === 0, 'Importar deveria ficar no Avançado');
  await page.getByRole('button', { name: 'Sair da conta neste aparelho' }).waitFor();
  await page.getByRole('button', { name: 'Fazer backup' }).waitFor();
  if (process.env.PANELAI_CAPTURA) await capturarAjustes(page, 'ajustes-basico');
  // Avançado: tudo aparece no seu lugar.
  await page.getByRole('tab', { name: 'Avançado' }).click();
  await page.getByText('Pessoas da casa', { exact: true }).waitFor({ timeout: 5000 });
  await page.getByText('Contas de tela (só leitura)').waitFor();
  await tela.getByText('Semana teste').first().waitFor({ timeout: 5000 });
  await tela.getByText('Endereço para o aparelho').waitFor();
  if (process.env.PANELAI_CAPTURA) await capturarAjustes(page, 'ajustes-avancado');
  // A chave da casa aparece só mascarada.
  await tela.getByText(`github_pat_…${seed.githubToken.slice(-4)}`).waitFor({ timeout: 10000 });
  assert(!(await page.content()).includes(seed.githubToken), 'a chave apareceu inteira na página');
  // Trocar: recusa o que não é chave e salva a nova.
  const NEW_TOKEN = `github_pat_${'N0va'.repeat(20)}`;
  await tela.getByRole('button', { name: 'Trocar', exact: true }).click();
  await tela.locator('#chave-github').fill('minha-senha');
  await tela.getByRole('button', { name: 'Salvar chave' }).click();
  await tela.getByText('Isso não parece uma chave do GitHub').waitFor({ timeout: 5000 });
  await tela.locator('#chave-github').fill(NEW_TOKEN);
  await tela.getByRole('button', { name: 'Salvar chave' }).click();
  await tela.getByText(`github_pat_…${NEW_TOKEN.slice(-4)}`).waitFor({ timeout: 10000 });
  // Pedido.
  const before = Date.now();
  await tela.getByRole('button', { name: 'Atualizar a tela agora' }).click();
  await tela.getByText('Gerando a imagem nova no GitHub').waitFor({ timeout: 15000 });
  for (let i = 0; i < 50 && !calls.length; i++) await page.waitForTimeout(200);
  assert(calls.length === 1, `pedidos ao GitHub: ${calls.length}`);
  assert(calls[0].url === 'https://api.github.com/repos/BrunoAlmeida87/PanelAI/actions/workflows/display.yml/dispatches', `endereço: ${calls[0].url}`);
  assert(calls[0].auth === `Bearer ${NEW_TOKEN}`, 'o pedido não usou a chave nova');
  assert(JSON.parse(calls[0].body).ref === 'main', 'o pedido deveria rodar na main');
  assert(await tela.getByRole('button', { name: 'Atualizar a tela agora' }).isDisabled(), 'o botão deveria esperar 1 minuto');
  // Na nuvem: o pedido (lido pelo gerador) e a chave nova.
  const settings = await readRecord('meta', 'settings');
  assert(settings?.value?.displayDevice?.requestedAt >= before, `pedido salvo: ${settings?.value?.displayDevice?.requestedAt}`);
  assert((await readRecord('meta', 'github'))?.value?.token === NEW_TOKEN, 'chave nova não foi salva na casa');
  // Muda a conferência para 30 minutos.
  await tela.getByRole('combobox', { name: 'A tela confere se houve pedido' }).selectOption('30');
  await page.waitForTimeout(1500);
  assert((await readRecord('meta', 'settings'))?.value?.displayDevice?.checkMinutes === 30, 'conferência não foi salva');
  // No celular: tudo cabe na largura (sem rolagem para o lado).
  await page.setViewportSize({ width: 375, height: 800 });
  await page.waitForTimeout(500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `rolagem horizontal de ${overflow}px no celular`);
  if (process.env.PANELAI_CAPTURA) await tela.screenshot({ path: path.join(process.env.PANELAI_CAPTURA, 'tela-eink-celular.png') });
  assert(!errors.length, errors[0]);
  await page.close();
  seed.settings = settings.value; // as próximas verificações partem do que está na nuvem
});

await step('geração automática: sair do app com mudança pendente pede na hora; "Atualizar a tela agora" não pede em dobro', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const calls = [];
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type, accept, x-github-api-version',
  };
  await page.route('https://api.github.com/**', async (route) => {
    if (route.request().method() !== 'OPTIONS') calls.push(Date.now());
    await route.fulfill({ status: 204, headers: cors });
  });
  // Esconder / mostrar o app (como trocar de app no celular).
  const setVisible = (visible) =>
    page.evaluate((v) => {
      Object.defineProperty(document, 'visibilityState', { value: v ? 'visible' : 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, visible);
  const waitCalls = async (n, ms) => {
    for (let i = 0; i < ms / 200 && calls.length < n; i++) await page.waitForTimeout(200);
  };
  await uiSignIn(page, OWNER);
  await page.getByRole('heading', { name: 'Cardápio' }).first().waitFor({ timeout: 30000 });
  // Já no Avançado: o passo 2 muda a conferência de pedidos, que fica lá (1.16).
  await page.goto(`${BASE}#/ajustes?avancado=1`);
  const tela = page.locator('section[aria-labelledby="tela-eink"]');
  await tela.getByRole('button', { name: 'Atualizar a tela agora' }).waitFor({ timeout: 30000 });
  // 1. Toca em "Atualizar a tela agora" e sai do app logo em seguida: um pedido só.
  await tela.getByRole('button', { name: 'Atualizar a tela agora' }).click();
  await setVisible(false);
  await waitCalls(2, 6000);
  assert(calls.length === 1, `"Atualizar a tela agora" e sair do app: ${calls.length} pedidos (esperado 1)`);
  await setVisible(true);
  // 2. Muda algo que aparece na tela e sai do app em seguida (poucos segundos depois do último
  //    pedido, dentro do intervalo mínimo): o pedido sai na hora, sem esperar o app voltar.
  await tela.getByRole('combobox', { name: 'A tela confere se houve pedido' }).selectOption('15');
  await page.waitForTimeout(300);
  await setVisible(false);
  await waitCalls(2, 8000);
  assert(calls.length === 2, `mudança e sair do app: ${calls.length} pedidos (esperado 2)`);
  // Já pedido: esconder de novo não repete.
  await setVisible(true);
  await setVisible(false);
  await page.waitForTimeout(2000);
  assert(calls.length === 2, `esconder de novo sem mudança: ${calls.length} pedidos`);
  assert((await readRecord('meta', 'settings'))?.value?.displayDevice?.checkMinutes === 15, 'mudança não chegou à nuvem');
  assert(!errors.length, errors[0]);
  await page.close();
  seed.settings = (await readRecord('meta', 'settings')).value;
});

await step('bateria abaixo de 15%: aviso na frente de tudo para quem é da casa; "Entendi" fecha e não volta', async () => {
  const doc = published.relatorio_doc;
  assert((await deviceReport({ doc, bateria: 12 })).status === 200, 'gravação da bateria baixa');
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await uiSignIn(page, OWNER);
  const dialog = page.getByRole('dialog', { name: 'Bateria da tela fraca' });
  await dialog.waitFor({ timeout: 30000 });
  await dialog.getByText('12%').waitFor({ timeout: 5000 });
  await dialog.getByRole('button', { name: 'Entendi' }).click();
  await dialog.waitFor({ state: 'hidden', timeout: 5000 });
  // Abrir o app de novo neste aparelho: o aviso só volta em 24 horas.
  await page.reload();
  await page.getByRole('heading', { name: 'Cardápio' }).first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(3000);
  assert(!(await dialog.isVisible()), 'o aviso voltou depois de "Entendi"');
  assert(!errors.length, errors[0]);
  await page.close();
  // De volta ao normal para as próximas verificações.
  assert((await deviceReport({ doc, bateria: 64 })).status === 200, 'bateria de volta');
});

await step('layout do KEY1 apagado: sem tela-botao1.png e botao1 = 0 (o KEY2 continua)', async () => {
  await setSettings({ displayDevice: { ...seed.settings.displayDevice, key1LayoutId: 'display_que_nao_existe' } });
  const dir2 = await mkdtemp(path.join(os.tmpdir(), 'panelai-display-botao-'));
  const { code, out } = await publishScript(dir2);
  assert(code === 0, `o script falhou: ${out.trim().split('\n').pop()}`);
  const cfg = JSON.parse(await readFile(path.join(dir2, 'tela', CODE, 'config.json'), 'utf8'));
  assert(cfg.botao1 === 0 && cfg.botao2 === 1, `botões: ${cfg.botao1}/${cfg.botao2}`);
  const files = await readdir(path.join(dir2, 'tela', CODE));
  assert(!files.includes(buttonImageFile(1)) && files.includes(buttonImageFile(2)), `arquivos: ${files.filter((f) => f.includes('botao')).join(', ')}`);
  await rm(dir2, { recursive: true, force: true });
});

await step('"atualizar a tela" do assistente (meta/agentScreen) vai para o pedido do config.json', async () => {
  // O assistente não grava as configurações: o pedido dele fica em meta/agentScreen e vale o mais recente.
  const AGENT_AT = Date.now() + 3_600_000;
  cloud.startSync(hid, { onChanges() {}, onHousehold() {}, onPending() {}, onError() {} });
  await cloud.writeOps([{ store: 'meta', type: 'put', value: { key: 'agentScreen', value: { requestedAt: AGENT_AT } } }]);
  await new Promise((r) => setTimeout(r, 1000));
  cloud.stopSync();
  const dir2 = await mkdtemp(path.join(os.tmpdir(), 'panelai-display-assistente-'));
  const { code, out } = await publishScript(dir2);
  assert(code === 0, `o script falhou: ${out.trim().split('\n').pop()}`);
  const cfg = JSON.parse(await readFile(path.join(dir2, 'tela', CODE, 'config.json'), 'utf8'));
  assert(cfg.pedido === Math.floor(AGENT_AT / 1000), `pedido: ${cfg.pedido} (esperado ${Math.floor(AGENT_AT / 1000)})`);
  await rm(dir2, { recursive: true, force: true });
});

await step('publicação desligada: não grava nada e termina sem erro', async () => {
  await setSettings({ displayDevice: { ...seed.settings.displayDevice, code: null } });
  const empty = await mkdtemp(path.join(os.tmpdir(), 'panelai-display-off-'));
  const { code, out } = await publishScript(empty);
  assert(code === 0, `o script falhou: ${out.trim().split('\n').pop()}`);
  assert(out.includes('Publicação desligada'), 'deveria avisar que está desligada');
  assert((await readdir(empty)).length === 0, 'não deveria gravar arquivos');
  await rm(empty, { recursive: true, force: true });
});

await step('senha errada: falha com mensagem clara', async () => {
  const { code, out } = await publishScript(tmp, { PANELAI_TELA_SENHA: 'senha-errada' });
  assert(code === 1, `deveria falhar (saiu com ${code})`);
  assert(out.includes('login recusado'), `mensagem: ${out.trim().split('\n').pop()}`);
});

await step('sem os segredos: falha explicando o que configurar', async () => {
  const { code, out } = await publishScript(tmp, { PANELAI_TELA_EMAIL: '', PANELAI_TELA_SENHA: '' });
  assert(code === 1 && out.includes('PANELAI_TELA_EMAIL'), `saída: ${out.trim().split('\n').pop()}`);
});

await browser.close();
server.stop();
await rm(outDir, { recursive: true, force: true });
await rm(tmp, { recursive: true, force: true });
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} verificações do display passaram`);
process.exit(failed ? 1 : 0);

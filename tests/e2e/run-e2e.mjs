// Testes de ponta a ponta e de responsividade com Playwright.
// Uso: npm run build && npm run test:e2e
// Requer o pacote "playwright" com Chromium disponível no ambiente
// (não é dependência do projeto para manter o CI leve).

import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPreview } from '../servidor.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = path.join(root, 'tests/e2e/output');
const PORT = 4321;
const BASE = `http://localhost:${PORT}/PanelAI/`;

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✔' : '✘'} ${name}${detail ? ` — ${detail}` : ''}`);
}
let currentPage = null;
async function step(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail ?? '');
  } catch (err) {
    record(name, false, String(err?.message ?? err).split('\n')[0]);
    const file = `FALHA-${name.replace(/[^a-z0-9]+/gi, '-')}.png`;
    await currentPage?.screenshot({ path: path.join(outDir, file) }).catch(() => {});
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Arrasta `from` até `to`: com o mouse, ou segurando o dedo (toque de verdade, via CDP). */
async function dragTo(page, from, to, touch) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  const [ax, ay, bx, by] = [a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2];
  const at = (i) => [ax + ((bx - ax) * i) / 10, ay + ((by - ay) * i) / 10];
  if (!touch) {
    await page.mouse.move(ax, ay);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(...at(i));
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  await send('touchStart', [[ax, ay]]);
  await page.waitForTimeout(600); // segurar o dedo
  for (let i = 1; i <= 10; i++) await send('touchMove', [at(i)]);
  await send('touchEnd', []);
  await cdp.detach();
}

async function overflowX(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function newPage(browser, opts) {
  const ctx = await browser.newContext({ ...opts, acceptDownloads: true });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  await page.goto(`${BASE}#/cardapio`);
  await page.getByRole('heading', { name: 'Cardápio' }).waitFor();
  return { ctx, page };
}

const RECIPE = 'Frango teste E2E';

/** Links do menu (de cima e de baixo) para a aba Montessori. */
const montessoriLinks = (page) => page.locator('nav[aria-label="Módulos"] a[href="#/montessori"]');

/** Liga ou desliga a aba Montessori em Configurações → Preferências (desligada desde a 1.14). */
async function setMontessori(page, on) {
  await page.goto(`${BASE}#/ajustes`);
  const box = page.getByRole('checkbox', { name: /Mostrar a aba Montessori/ });
  await box.setChecked(on);
  await page.waitForFunction((n) => document.querySelectorAll('nav[aria-label="Módulos"] a[href="#/montessori"]').length === n, on ? 2 : 0);
}

async function flows(browser, label, opts) {
  const mobile = label === 'mobile';
  const { ctx, page } = await newPage(browser, opts);
  currentPage = page;
  const shot = (n) => page.screenshot({ path: path.join(outDir, `${label}-${n}.png`) });

  await step(`[${label}] 1. escrever refeição (Domingo, jantar), sem receitas`, async () => {
    await page.goto(`${BASE}#/cardapio`);
    // Cardápio limpo: só o equilíbrio alimentar no topo; sem planejamento, preparo nem marmitas.
    await page.getByText('Equilíbrio alimentar').first().waitFor();
    for (const gone of ['Planejamento', 'Preparo antecipado', 'Marmitas']) {
      assert((await page.getByText(gone, { exact: true }).count()) === 0, `${gone} ainda aparece`);
    }
    if (mobile) {
      await page.getByRole('tab', { name: /^Domingo/ }).click();
      await page.getByRole('region', { name: 'Jantar' }).getByRole('button', { name: /Definir refeição/ }).click();
    } else {
      await page.getByRole('button', { name: 'Adicionar jantar em Domingo' }).click();
    }
    const dialog = page.getByRole('dialog');
    // Só escrever (ou fora de casa): nada de receitas.
    const tabs = await dialog.getByRole('tab').allInnerTexts();
    assert(JSON.stringify(tabs.map((t) => t.trim())) === '["Escrever","Fora de casa"]', `abas: ${tabs.join(', ')}`);
    await dialog.getByLabel('O que vai ter?').fill(RECIPE);
    await dialog.getByRole('group', { name: 'Categorias da comida' }).getByRole('button', { name: 'Proteína' }).click();
    await shot('picker');
    await dialog.getByRole('button', { name: /^Adicionar$/ }).click();
    await page.getByRole('button', { name: new RegExp(`^${RECIPE}`) }).first().waitFor();
    // Receitas sumiram do menu.
    assert((await page.getByRole('link', { name: /Receitas/ }).count()) === 0, 'Receitas ainda no menu');
  });

  await step(`[${label}] 1b. arrastar refeição copia para outro dia; arrastar tarefa muda o dia`, async () => {
    // Cardápio: a comida do jantar de domingo arrastada para o jantar (ou o dia, no celular) de sábado.
    await page.goto(`${BASE}#/cardapio`);
    const src = page.locator('.entry', { hasText: RECIPE }).first();
    const from = await src.evaluate((el) => el.closest('[data-drop]').getAttribute('data-drop'));
    const sunday = from.split('|')[1];
    const saturday = await page.evaluate((d) => {
      const x = new Date(`${d}T12:00:00`);
      x.setDate(x.getDate() - 1);
      return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    }, sunday);
    const target = page.locator(mobile ? `[data-drop="dia|${saturday}"]` : `[data-drop="slot|${saturday}|jantar"]`);
    await dragTo(page, src, target, mobile);
    await page.getByText(new RegExp(`${RECIPE} copiado para Sábado \\(jantar\\)`)).waitFor();
    // O clique de soltar não abre a refeição.
    assert((await page.getByRole('dialog').count()) === 0, 'abriu o detalhe ao soltar');
    if (mobile) await page.getByRole('tab', { name: /^Sábado/ }).click();
    const copied = page.locator(mobile ? '.slot-card' : `[data-drop="slot|${saturday}|jantar"]`, { hasText: RECIPE });
    await copied.first().waitFor();
    const nSunday = async () => {
      if (mobile) await page.getByRole('tab', { name: /^Domingo/ }).click();
      return page.locator(`[data-drop="slot|${sunday}|jantar"] .entry`, { hasText: RECIPE }).count();
    };
    assert((await nSunday()) === 1, 'a original saiu do domingo');
    await shot('arrastar-cardapio');
    await page.getByRole('button', { name: 'Desfazer' }).last().click();
    if (mobile) await page.getByRole('tab', { name: /^Sábado/ }).click();
    await page.waitForFunction((d) => !document.querySelector(`[data-drop="slot|${d}|jantar"] .entry`), saturday);

    // Tarefas: criada na segunda, arrastada para a quarta (sai da segunda).
    await page.goto(`${BASE}#/tarefas`);
    if (mobile) await page.getByRole('tab', { name: /^Segunda/ }).click();
    await page.getByRole('button', { name: 'Nova tarefa em Segunda' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Tarefa', { exact: true }).fill('Arrastar teste');
    await dialog.getByRole('button', { name: 'Criar tarefa' }).click();
    await dialog.waitFor({ state: 'detached' });
    const task = page.locator('.task-main', { hasText: 'Arrastar teste' });
    const wednesday = page.locator(mobile ? '.day-strip [role="tab"]' : '.tasks-grid > .day-card').nth(2);
    await dragTo(page, task, wednesday, mobile);
    await page.getByText('Arrastar teste foi para Quarta').waitFor();
    assert((await page.getByRole('dialog').count()) === 0, 'abriu a tarefa ao soltar');
    assert((await task.count()) === 0 || !mobile, 'continua na segunda (celular)');
    if (mobile) await page.getByRole('tab', { name: /^Quarta/ }).click();
    const col = mobile ? page.locator('.day-card').first() : page.locator('.tasks-grid > .day-card').nth(2);
    await col.locator('.task-main', { hasText: 'Arrastar teste' }).waitFor();
    if (!mobile) assert((await page.locator('.tasks-grid > .day-card').nth(0).getByText('Arrastar teste').count()) === 0, 'continua na segunda');
    await page.locator('.task-main', { hasText: 'Arrastar teste' }).click();
    await page.getByRole('dialog').getByText(/Histórico de alterações/).click();
    await page.getByRole('dialog').getByText(/mudou o dia \(de Seg .* para Qua /).first().waitFor();
    await page.keyboard.press('Escape');
    return 'cardápio copia (com Desfazer) e tarefa muda de dia';
  });

  await step(`[${label}] 3b. comida escrita vira sugestão e sai pela lixeira`, async () => {
    const openPicker = async (day, slotLabel, slotAria) => {
      await page.goto(`${BASE}#/cardapio`);
      if (mobile) {
        await page.getByRole('tab', { name: new RegExp(`^${day}`) }).click();
        await page.getByRole('region', { name: slotLabel }).getByRole('button', { name: /Adicionar|Definir/ }).click();
      } else {
        await page.getByRole('button', { name: `Adicionar ${slotAria} em ${day}` }).click();
      }
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('tab', { name: 'Escrever' }).click();
      return dialog;
    };
    let dialog = await openPicker('Domingo', 'Café da manhã', 'café da manhã');
    await dialog.getByLabel('O que vai ter?').fill('Macarrão teste E2E');
    // Categoria opcional: marca "Massa".
    await dialog.getByRole('group', { name: 'Categorias da comida' }).getByRole('button', { name: 'Massa' }).click();
    await dialog.getByRole('button', { name: /^Adicionar$/ }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });

    dialog = await openPicker('Sábado', 'Café da manhã', 'café da manhã');
    await dialog.getByLabel('O que vai ter?').fill('macarrao te');
    const row = dialog.getByRole('listitem').filter({ hasText: 'Macarrão teste E2E' });
    await row.waitFor({ timeout: 3000 });
    await shot('written-suggestion');
    await row.getByRole('button', { name: /^Macarrão teste E2E/ }).click();
    const v = await dialog.getByLabel('O que vai ter?').inputValue();
    assert(v === 'Macarrão teste E2E', `campo = ${v}`);
    // A categoria escolhida da outra vez já vem marcada.
    const massa = await dialog.getByRole('group', { name: 'Categorias da comida' }).getByRole('button', { name: 'Massa' }).getAttribute('aria-pressed');
    assert(massa === 'true', `Massa marcada = ${massa}`);
    await dialog.getByLabel('O que vai ter?').fill('macarrao te');
    await row.getByRole('button', { name: 'Apagar “Macarrão teste E2E” das sugestões' }).click();
    await row.waitFor({ state: 'detached', timeout: 3000 });
    await page.getByText('apagada das sugestões').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    return 'sugerida ao digitar "macarrao te" já com a categoria Massa, usada e apagada';
  });

  await step(`[${label}] 4. navegar entre semanas`, async () => {
    const before = await page.getByRole('button', { name: /Escolher outra semana/ }).innerText();
    await page.getByRole('button', { name: 'Próxima semana' }).click();
    const after = await page.getByRole('button', { name: /Escolher outra semana/ }).innerText();
    assert(before !== after && after.includes('Próxima semana'), `${before} → ${after}`);
    await page.getByRole('button', { name: 'Semana anterior' }).click();
    return after.replace(/\n/g, ' ');
  });

  await step(`[${label}] 5. estoque e compras: escrever, acabou, comprei, limpar e zerar`, async () => {
    // Endereço antigo do Mercado do mês abre o Estoque.
    await page.goto(`${BASE}#/despensa/mercado`);
    await page.getByRole('heading', { name: 'Estoque', level: 1 }).waitFor();
    // Sem quantidades nem unidades.
    assert(!(await page.locator('.stepper').count()), 'estoque com quantidade');
    const limpeza = page.getByRole('region', { name: 'Limpeza' });
    await limpeza.getByLabel('Novo item em Limpeza').fill('Sabão de coco E2E');
    await limpeza.getByRole('button', { name: 'Adicionar em Limpeza' }).click();
    await limpeza.getByRole('button', { name: 'Editar Sabão de coco E2E' }).waitFor();
    // Nome repetido (sem acento/maiúscula) não duplica.
    await limpeza.getByLabel('Novo item em Limpeza').fill('sabao de coco e2e');
    await limpeza.getByRole('button', { name: 'Adicionar em Limpeza' }).click();
    await page.getByText('Sabão de coco E2E já está no estoque').waitFor();
    // Fica salvo depois de recarregar.
    await page.locator('.save-indicator.saved').waitFor({ state: 'attached' });
    await page.reload();
    await page.getByRole('region', { name: 'Limpeza' }).getByRole('button', { name: 'Editar Sabão de coco E2E' }).waitFor();
    await shot('estoque');
    // Acabou → vai para a lista de compras.
    await page.getByRole('button', { name: 'Sabão de coco E2E acabou' }).click();
    await page.getByText('Sabão de coco E2E foi para a lista de compras').waitFor();
    await page.getByRole('region', { name: 'Limpeza' }).getByRole('button', { name: 'Editar Sabão de coco E2E' }).waitFor({ state: 'detached' });
    await page.goto(`${BASE}#/compras`);
    await page.getByRole('heading', { name: 'Compras', level: 1 }).waitFor();
    const sabao = page.getByRole('checkbox', { name: 'Comprei Sabão de coco E2E' });
    await sabao.waitFor();
    // Escrever direto na lista: item novo no grupo escolhido.
    await page.getByLabel('Item', { exact: true }).fill('Pilhas E2E');
    await page.getByRole('button', { name: 'Pôr na lista' }).click();
    await page.getByRole('region', { name: 'Outros' }).getByRole('checkbox', { name: 'Comprei Pilhas E2E' }).waitFor();
    await shot('compras');
    // Comprei → volta para o estoque (riscado na lista até limpar).
    await sabao.check();
    await page.getByText('Sabão de coco E2E voltou para o estoque').waitFor();
    assert(await sabao.isChecked(), 'não marcou');
    await page.getByRole('button', { name: 'Limpar comprados' }).click();
    await sabao.waitFor({ state: 'detached' });
    await page.goto(`${BASE}#/estoque`);
    await page.getByRole('region', { name: 'Limpeza' }).getByRole('button', { name: 'Editar Sabão de coco E2E' }).waitFor();
    // Zerar estoque, com Desfazer.
    await page.getByRole('button', { name: 'Zerar estoque' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Zerar estoque' }).click();
    await page.getByText('Estoque zerado').waitFor();
    assert(!(await page.getByRole('button', { name: /acabou$/ }).count()), 'estoque não zerou');
    await page.getByRole('button', { name: 'Desfazer' }).last().click();
    await page.getByRole('region', { name: 'Limpeza' }).getByRole('button', { name: 'Editar Sabão de coco E2E' }).waitFor();
    // Grupo criado pela casa: aparece no estoque (antes de Outros) e na lista de compras.
    await page.getByLabel('Nome do novo grupo').fill('Pet E2E');
    await page.getByRole('button', { name: 'Criar grupo' }).click();
    const pet = page.getByRole('region', { name: 'Pet E2E' });
    await pet.waitFor();
    const labels = await page.locator('.stock-col-title').allInnerTexts();
    assert(labels.findIndex((t) => /pet e2e/i.test(t)) === labels.findIndex((t) => /^outros/i.test(t.trim())) - 1, `ordem dos grupos: ${labels.join(' | ')}`);
    await page.getByLabel('Nome do novo grupo').fill('pet e2e');
    await page.getByRole('button', { name: 'Criar grupo' }).click();
    await page.getByText('Já existe o grupo Pet E2E.').waitFor();
    await page.getByLabel('Nome do novo grupo').fill('');
    await pet.getByLabel('Novo item em Pet E2E').fill('Ração E2E');
    await pet.getByRole('button', { name: 'Adicionar em Pet E2E' }).click();
    await page.getByRole('button', { name: 'Ração E2E acabou' }).click();
    await page.goto(`${BASE}#/compras`);
    await page.getByRole('region', { name: 'Pet E2E' }).getByRole('checkbox', { name: 'Comprei Ração E2E' }).waitFor();
    // Mudar o nome e apagar (o item vai para Outros), com Desfazer.
    await page.goto(`${BASE}#/estoque`);
    await page.getByRole('button', { name: 'Editar o grupo Pet E2E' }).click();
    // Janela curta: o painel de emojis não pode ficar cortado pela área que rola (achado do Codex no PR #20).
    await page.getByRole('dialog').getByRole('button', { name: 'Pôr emoji' }).click();
    await page.locator('.emoji-cell').first().waitFor();
    await page.waitForTimeout(150);
    const cut = await page.evaluate(() => {
      const body = document.querySelector('dialog[open] .dialog-body').getBoundingClientRect();
      const panel = document.querySelector('.emoji-panel').getBoundingClientRect();
      const input = document.querySelector('dialog[open] .emoji-field input').getBoundingClientRect();
      return [panel.top < body.top - 1, panel.bottom > body.bottom + 1, input.top < body.top - 1].some(Boolean) && { body, panel, input };
    });
    assert(!cut, `painel de emojis cortado na janela: ${JSON.stringify(cut)}`);
    await page.keyboard.press('Escape');
    await page.locator('.emoji-panel').waitFor({ state: 'detached' });
    assert((await page.locator('dialog[open] .dialog-body').evaluate((b) => b.style.paddingBottom)) === '', 'o espaço do painel ficou na janela');
    await page.getByRole('dialog').getByLabel('Nome do grupo').fill('Bichos E2E');
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
    await page.getByRole('button', { name: 'Editar o grupo Bichos E2E' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Apagar grupo' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Apagar grupo' }).click();
    await page.getByText('Grupo Bichos E2E apagado').waitFor();
    await page.getByRole('region', { name: 'Bichos E2E' }).waitFor({ state: 'detached' });
    await page.goto(`${BASE}#/compras`);
    await page.getByRole('region', { name: 'Outros' }).getByRole('checkbox', { name: 'Comprei Ração E2E' }).waitFor();
    await page.goto(`${BASE}#/estoque`);
    await shot('estoque-grupos');
    // Endereço antigo das receitas cai no cardápio.
    await page.goto(`${BASE}#/receitas`);
    await page.getByRole('heading', { name: 'Cardápio' }).waitFor();
    return 'escrito em Limpeza, acabou → compras, comprei → estoque, limpar comprados, zerar e desfazer, grupo novo (criar, renomear, apagar)';
  });

  await step(`[${label}] 11a. Montessori vem desligada (fora do menu; o endereço abre o Cardápio) e liga em Configurações`, async () => {
    await page.goto(`${BASE}#/cardapio`);
    await page.getByRole('heading', { name: 'Cardápio' }).waitFor();
    assert((await montessoriLinks(page).count()) === 0, 'Montessori ainda no menu');
    assert((await page.locator('nav[aria-label="Módulos"]').first().locator('a').count()) === 4, 'o menu deveria ter 4 módulos');
    await page.goto(`${BASE}#/montessori`);
    await page.getByRole('heading', { name: 'Cardápio' }).waitFor();
    assert((await page.getByRole('heading', { name: 'Montessori', level: 1 }).count()) === 0, 'a aba Montessori abriu desligada');
    await setMontessori(page, true);
    return 'menu com 4 módulos; ligada, a aba volta ao menu';
  });

  await step(`[${label}] 11b. Montessori: cadastrar criança e ver as sugestões do dia`, async () => {
    await page.goto(`${BASE}#/montessori`);
    await page.getByRole('heading', { name: 'Montessori', level: 1 }).waitFor();
    // Sem cadastro, a biblioteca já pode ser consultada.
    await page.getByRole('button', { name: /Regar as plantas/ }).waitFor();
    await page.getByLabel('Nome da criança').fill('Ana');
    await page.getByLabel('Data de nascimento').fill('2025-07-10');
    await page.getByRole('button', { name: 'Salvar cadastro' }).click();
    await page.getByRole('heading', { name: 'Sugestões para hoje' }).waitFor();
    await page.getByText('12 a 18 meses', { exact: true }).first().waitFor();
    const n = await page.locator('.mt-today-item').count();
    assert(n === 3, `${n} sugestões`);
    await shot('montessori');
    return `${n} sugestões para 1 ano e 4 meses`;
  });

  await step(`[${label}] 11c. Montessori: registrar, trocar e novas sugestões (a feita continua)`, async () => {
    const first = page.locator('.mt-today-item').first();
    const name = await first.locator('.mt-card-name').innerText();
    await first.getByRole('button', { name: /^Registrar/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Registrar atividade' });
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await dialog.getByText('Escolha o interesse.').waitFor(); // obrigatório
    await dialog.getByRole('button', { name: 'Alto' }).click();
    await dialog.getByRole('button', { name: 'Realizou sozinha' }).click();
    await dialog.getByLabel('Observações').fill('Pediu para repetir');
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await page.getByText(`Registrado: ${name} (hoje)`).waitFor();
    await first.getByText('Feita hoje').waitFor();
    // Trocar a segunda sugestão.
    const second = page.locator('.mt-today-item').nth(1);
    const before = await second.locator('.mt-card-name').innerText();
    await second.getByRole('button', { name: /^Trocar/ }).click();
    await page.waitForFunction((b) => document.querySelectorAll('.mt-today-item .mt-card-name')[1]?.textContent !== b, before);
    // Novas sugestões: a feita hoje fica na lista.
    await page.getByRole('button', { name: 'Novas sugestões' }).click();
    await page.getByText('Novas sugestões para hoje').waitFor();
    const names = await page.locator('.mt-today-item .mt-card-name').allInnerTexts();
    assert(names.length === 3 && names[0] === name, names.join(' / '));
    await page.getByRole('button', { name: 'Voltar às sugestões automáticas' }).waitFor();
    return `feita: ${name}`;
  });

  await step(`[${label}] 11d. Montessori: biblioteca (filtros, busca e detalhe) e histórico`, async () => {
    await page.getByRole('button', { name: 'Todas as idades' }).click();
    await page.getByRole('searchbox', { name: 'Buscar atividades' }).fill('regador');
    await page.locator('.mt-card').filter({ hasText: 'Regar as plantas' }).click();
    const dialog = page.getByRole('dialog', { name: 'Regar as plantas' });
    await dialog.getByText('Como fazer').waitFor();
    await dialog.getByText('Cuidados de segurança').waitFor();
    await dialog.getByText(/comigo-ninguém-pode/).waitFor();
    await shot('montessori-detalhe');
    const inToday = (await dialog.getByRole('button', { name: 'Tirar das atividades de hoje' }).count()) > 0;
    if (!inToday) {
      await dialog.getByRole('button', { name: 'Incluir nas atividades de hoje' }).click();
      await dialog.getByRole('button', { name: 'Tirar das atividades de hoje' }).waitFor();
    }
    await dialog.getByRole('button', { name: 'Fechar' }).click();
    await page.locator('.mt-today-item').filter({ hasText: 'Regar as plantas' }).waitFor();
    // Filtro por categoria e status.
    await page.getByRole('searchbox', { name: 'Buscar atividades' }).fill('');
    await page.getByRole('group', { name: 'Categoria' }).getByRole('button', { name: /Percepção tátil/ }).click();
    const cats = await page.locator('.mt-card .mt-card-meta').allInnerTexts();
    assert(cats.length > 0 && cats.every((t) => t.startsWith('Tato')), cats.join(' / '));
    await page.getByRole('group', { name: 'Status' }).getByRole('button', { name: 'Preferidas' }).click();
    // Histórico.
    await page.getByRole('tab', { name: /Histórico/ }).click();
    await page.getByText('Interesse alto').waitFor();
    await page.getByText('Pediu para repetir').waitFor();
    await shot('montessori-historico');
    await page.getByRole('tab', { name: /Biblioteca/ }).click();
  });

  await step(`[${label}] 11e. Montessori: card na página inicial`, async () => {
    await page.goto(`${BASE}#/cardapio`);
    const card = page.locator('.mt-home');
    await card.getByText('Ana').waitFor();
    const items = await card.locator('.mt-home-items a').count();
    assert(items >= 3, `${items} atividades no card`);
    await card.locator('.mt-home-items a').first().click();
    await page.getByRole('dialog').getByText('Como fazer').waitFor();
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
    return `${items} atividades no card do Cardápio`;
  });

  await step(`[${label}] 11f. Montessori: com duas crianças, o card abre a atividade da criança certa`, async () => {
    await page.goto(`${BASE}#/montessori`);
    await page.getByRole('button', { name: /^Mais|Mais ações/ }).click();
    await page.getByRole('menuitem', { name: 'Cadastrar outra criança' }).click();
    const dialog = page.getByRole('dialog', { name: 'Cadastrar criança' });
    await dialog.getByLabel('Nome da criança').fill('Bia');
    await dialog.getByLabel('Data de nascimento').fill('2026-06-01');
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await page.getByRole('heading', { name: 'Bia' }).waitFor();
    // Volta a selecionar a Ana e abre, pelo Cardápio, uma atividade da Bia.
    await page.getByRole('group', { name: 'Criança' }).getByRole('button', { name: /Ana/ }).click();
    await page.getByRole('heading', { name: 'Ana' }).waitFor();
    await page.goto(`${BASE}#/cardapio`);
    const bia = page.locator('.mt-home-kid').filter({ hasText: 'Bia' });
    await bia.locator('.mt-home-items a').first().click();
    await page.getByRole('dialog').getByText(/Ainda não apresentada para Bia|Bia fez esta atividade/).waitFor();
    await page.getByRole('heading', { name: 'Bia', level: 2 }).waitFor();
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
    // Fechando o detalhe, a Bia continua selecionada.
    await page.getByRole('heading', { name: 'Bia', level: 2 }).waitFor();
  });

  let exported = null;
  await step(`[${label}] 12. exportar dados`, async () => {
    await page.goto(`${BASE}#/ajustes`);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar (JSON)' }).click()]);
    exported = path.join(outDir, `${label}-backup.json`);
    await download.saveAs(exported);
    const json = JSON.parse(await readFile(exported, 'utf8'));
    assert(json.app === 'PanelAI' && json.data.items.some((i) => i.name === 'Sabão de coco E2E'), 'conteúdo inesperado');
    assert(JSON.stringify(json.data.weeks).includes(RECIPE), 'refeição escrita fora do backup');
    assert(json.data.children.length === 2 && json.data.montessoriLogs.length === 1, 'Montessori fora do backup');
    return `${json.data.items.length} itens da casa, ${json.data.weeks.length} semana(s), ${json.data.montessoriLogs.length} registro Montessori`;
  });

  await step(`[${label}] 13. importar dados (inválido é recusado; válido restaura)`, async () => {
    await page.getByLabel('Arquivo de backup').setInputFiles({ name: 'ruim.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"x"}') });
    await page.getByText('O arquivo não foi importado:').waitFor();
    // Começa do zero e importa o backup: o estoque e a refeição escrita voltam.
    await page.getByRole('button', { name: 'Começar do zero' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Apagar' }).click();
    await page.getByText('Pronto para começar').waitFor();
    await page.goto(`${BASE}#/estoque`);
    await page.getByRole('heading', { name: 'Estoque', level: 1 }).waitFor();
    assert(!(await page.getByRole('button', { name: 'Editar Sabão de coco E2E' }).count()), 'começar do zero não limpou o estoque');
    await page.goto(`${BASE}#/ajustes`);
    await page.getByLabel('Arquivo de backup').setInputFiles(exported);
    await page.getByRole('dialog').getByRole('button', { name: 'Substituir dados' }).click();
    await page.getByText('Dados importados').waitFor();
    await page.goto(`${BASE}#/estoque`);
    await page.getByRole('button', { name: 'Editar Sabão de coco E2E' }).waitFor();
    // A criança e o histórico continuam lá (começar do zero não apaga).
    await page.goto(`${BASE}#/montessori`);
    await page.getByRole('group', { name: 'Criança' }).getByRole('button', { name: /Ana/ }).click();
    await page.getByRole('heading', { name: 'Ana' }).waitFor();
    await page.getByRole('tab', { name: /Histórico 1/ }).waitFor();
  });

  await step(`[${label}] 14. persistência após recarregar`, async () => {
    await page.goto(`${BASE}#/cardapio`);
    await page.reload();
    const ready = await page.getByRole('heading', { name: 'Cardápio' }).waitFor({ timeout: 6000 }).then(() => true, () => false);
    if (!ready && process.env.E2E_DEBUG) {
      const diag = await page.evaluate(async () => {
        const res = performance.getEntriesByType('resource').map((r) => r.name.split('/').pop() + ':' + Math.round(r.duration));
        const idb = await Promise.race([
          new Promise((ok) => { const r = indexedDB.open('panelai', 1); r.onsuccess = () => { r.result.close(); ok('open ok'); }; r.onerror = () => ok('err ' + r.error); r.onblocked = () => ok('blocked'); }),
          new Promise((ok) => setTimeout(() => ok('open timeout'), 3000)),
        ]);
        return { res, idb, ctrl: !!navigator.serviceWorker.controller, boot: globalThis.__panelaiBoot };
      });
      console.log('DIAG', JSON.stringify(diag));
    }
    if (mobile) await page.getByRole('tab', { name: /^Domingo/ }).click();
    await page.getByRole('button', { name: new RegExp(`^${RECIPE}`) }).first().waitFor({ timeout: 4000 });
  });

  await step(`[${label}] 14b. tela e-ink: horários de atualização`, async () => {
    await page.goto(`${BASE}#/ajustes`);
    const section = page.locator('section[aria-labelledby="tela-eink"]');
    await section.getByRole('button', { name: 'Remover o horário 06:00' }).waitFor();
    await section.getByLabel('Novo horário de atualização').fill('18:30');
    await section.getByRole('button', { name: 'Adicionar horário' }).click();
    await section.getByRole('button', { name: 'Remover o horário 18:30' }).waitFor();
    await section.getByRole('button', { name: 'Remover o horário 06:00' }).click();
    await page.waitForTimeout(200);
    assert((await section.getByRole('button', { name: 'Remover o horário 06:00' }).count()) === 0, '06:00 deveria sair');
    await section.getByText(/Próximas: .*18:30/).waitFor();
    // Sem a nuvem (build de teste), o endereço da imagem não pode ser ativado.
    await section.getByText('Entre na conta da casa para ativar').waitFor();
    // A aba Display mostra os horários escolhidos.
    await page.goto(`${BASE}#/display`);
    await page.getByText('Horários de atualização da tela').waitFor();
    await page.locator('.display-inspector').getByText('18:30', { exact: true }).waitFor();
    // Continua salvo depois de recarregar.
    await page.goto(`${BASE}#/ajustes`);
    await page.reload();
    await page.locator('section[aria-labelledby="tela-eink"]').getByRole('button', { name: 'Remover o horário 18:30' }).waitFor();
    await shot('tela-eink');
  });

  await step(`[${label}] 14d. pôr e tirar cards (Montessori com a tela cheia)`, async () => {
    await page.goto(`${BASE}#/display`);
    const insp = page.locator('.display-inspector');
    const list = insp.getByRole('list', { name: 'Cards nesta tela' });
    await list.waitFor();
    const before = await list.getByRole('listitem').count();
    // Tela cheia: o app pergunta qual card substituir.
    await page.locator('.display-toolbar').getByRole('button', { name: 'Adicionar card' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Montessori de hoje/ }).click();
    const ask = page.getByRole('dialog', { name: 'A tela está cheia' });
    await ask.waitFor();
    await shot('tela-cheia');
    await ask.getByRole('button', { name: /^No lugar de: Tarefas de hoje/ }).click();
    await page.locator('.display-stage .eink-card[data-type="montessori"]').waitFor();
    assert((await page.locator('.display-stage .eink-card[data-type="tasksDay"]').count()) === 0, 'tarefas continuam na tela');
    // Volta ao painel da tela e tira as pendências pela lixeira.
    await insp.getByRole('button', { name: 'Tela', exact: true }).click();
    await list.getByRole('button', { name: 'Tirar Pendências e atrasadas da tela' }).click();
    await page.getByText('Card removido').waitFor();
    assert((await list.getByRole('listitem').count()) === before - 1, 'card não saiu');
    // "Trocar por": lista de compras vira o card Estoque no mesmo lugar.
    await list.getByLabel('Trocar Lista de compras por').selectOption('stock');
    const stockCard = page.locator('.display-stage .eink-card[data-type="stock"]');
    await stockCard.getByText('Sabão de coco E2E').waitFor();
    await stockCard.getByText('Limpeza:').waitFor();
    await shot('cards-lista');
    // Tocar num card não rola a página (pedido do dono).
    const stockBox = page.locator('.display-stage .edit-box[aria-label^="Estoque:"]');
    await stockBox.scrollIntoViewIfNeeded();
    const y0 = await page.evaluate(() => window.scrollY);
    await stockBox.click();
    await insp.getByText('Grupos').waitFor();
    await page.waitForTimeout(400);
    const y1 = await page.evaluate(() => window.scrollY);
    assert(Math.abs(y1 - y0) < 2, `a página rolou ao tocar no card (${y0} → ${y1})`);
    await shot('card-estoque');
    await insp.getByRole('button', { name: 'Tela', exact: true }).click();
    // Desfaz tudo (o layout volta como estava para os próximos testes).
    for (let i = 0; i < 3; i++) await page.locator('.display-toolbar').getByRole('button', { name: 'Desfazer' }).click();
    await page.locator('.display-stage .eink-card[data-type="tasksDay"]').waitFor();
    return 'Montessori no lugar das tarefas, pendências tiradas, compras trocadas pelo card Estoque, sem rolar a página';
  });

  await step(`[${label}] 14d1. desligar a Montessori: some do menu, do Cardápio e do editor; a criança continua guardada`, async () => {
    await setMontessori(page, false);
    await page.goto(`${BASE}#/cardapio`);
    await page.getByText('Equilíbrio alimentar').first().waitFor();
    assert((await page.locator('.mt-home').count()) === 0, 'card Montessori ainda no Cardápio');
    // Editor do display: nem o card nem o layout Família.
    await page.goto(`${BASE}#/display`);
    await page.locator('.display-toolbar').getByRole('button', { name: 'Adicionar card' }).click();
    const add = page.getByRole('dialog', { name: 'Adicionar card' });
    await add.getByRole('button', { name: /^Cardápio do dia/ }).waitFor();
    assert((await add.getByRole('button', { name: /^Montessori de hoje/ }).count()) === 0, 'card Montessori oferecido desligado');
    await add.getByRole('button', { name: 'Fechar' }).click();
    const swap = await page.locator('.display-inspector').getByLabel('Trocar Lista de compras por').locator('option').allInnerTexts();
    assert(!swap.some((t) => t.includes('Montessori')), `"Trocar por" oferece: ${swap.join(', ')}`);
    await page.getByRole('button', { name: 'Layouts sugeridos' }).click();
    const presets = page.getByRole('dialog', { name: 'Layouts sugeridos' });
    await presets.getByText('Cozinha', { exact: true }).waitFor();
    assert((await presets.getByText('Família', { exact: true }).count()) === 0, 'layout Família oferecido desligado');
    await presets.getByRole('button', { name: 'Fechar' }).click();
    // Ligando de novo, a criança e o histórico estão lá; depois fica desligada (como vem).
    await setMontessori(page, true);
    await page.goto(`${BASE}#/montessori`);
    await page.getByRole('group', { name: 'Criança' }).getByRole('button', { name: /Ana/ }).waitFor();
    await setMontessori(page, false);
    return 'desligada: sem menu, sem card no Cardápio, sem card nem layout no editor; religada: Ana continua';
  });

  await step(`[${label}] 14d2. cardápio da semana com um dia só`, async () => {
    await page.goto(`${BASE}#/display`);
    const insp = page.locator('.display-inspector');
    const list = insp.getByRole('list', { name: 'Cards nesta tela' });
    await list.waitFor();
    await list.getByLabel('Trocar Lista de compras por').selectOption('menuWeek');
    const days = page.locator('.display-stage .eink-card[data-type="menuWeek"] .day');
    await days.first().waitFor();
    await page.locator('.display-stage .edit-box[aria-label^="Cardápio da semana:"]').click();
    const qty = insp.getByRole('group', { name: 'Quantidade de dias', exact: true });
    await qty.getByRole('textbox').fill('1');
    await qty.getByRole('textbox').press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.display-stage .eink-card[data-type="menuWeek"] .day').length === 1);
    assert(await days.first().evaluate((d) => d.classList.contains('today')), 'o dia que aparece não é hoje');
    assert(await qty.getByRole('button', { name: 'Diminuir Quantidade de dias' }).isDisabled(), 'deixou ir abaixo de 1 dia');
    await shot('cardapio-um-dia');
    // Desfaz (o layout volta como estava para os próximos testes).
    await insp.getByRole('button', { name: 'Tela', exact: true }).click();
    for (let i = 0; i < 4 && (await page.locator('.display-stage .eink-card[data-type="menuWeek"]').count()); i++) {
      await page.locator('.display-toolbar').getByRole('button', { name: 'Desfazer' }).click();
    }
    await page.locator('.display-stage .eink-card[data-type="shopping"]').waitFor();
    return '1 dia (hoje) no card; o botão de diminuir para em 1';
  });

  await step(`[${label}] 14d3. contagem regressiva: data, texto e o número grande`, async () => {
    await page.goto(`${BASE}#/display`);
    const insp = page.locator('.display-inspector');
    const list = insp.getByRole('list', { name: 'Cards nesta tela' });
    await list.waitFor();
    await list.getByLabel('Trocar Lista de compras por').selectOption('countdown');
    const cd = page.locator('.display-stage .eink-card[data-type="countdown"]');
    await cd.getByText('Escolha a data no editor do card.').waitFor();
    await page.locator('.display-stage .edit-box[aria-label^="Contagem regressiva:"]').click();
    const now = new Date();
    const alvo = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3);
    const iso = `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, '0')}-${String(alvo.getDate()).padStart(2, '0')}`;
    await insp.getByLabel('Data', { exact: true }).fill(iso);
    await insp.getByLabel('Depois do número (ex.: para 2027)').fill('para a festa');
    await insp.getByLabel('Depois do número (ex.: para 2027)').press('Tab');
    await cd.locator('.cd-num').getByText('3', { exact: true }).waitFor();
    const txt = (await cd.locator('.eink-countdown').innerText()).replace(/\s+/g, ' ').trim();
    assert(txt.startsWith('Faltam 3 dias para a festa ') && /, \d\d\/\d\d$/.test(txt), `card: ${txt}`);
    // O número cresce com o card (container query) e cabe nele.
    const r = await cd.evaluate((el) => {
      const n = el.querySelector('.cd-num').getBoundingClientRect();
      const c = el.getBoundingClientRect();
      return { num: n.height, card: c.height, inside: n.top >= c.top - 1 && n.bottom <= c.bottom + 1 };
    });
    assert(r.inside && r.num > r.card * 0.25, JSON.stringify(r));
    await shot('contagem-regressiva');
    // Véspera com horas e minutos (pedido do dono, 31/12/2026): amanhã, com a opção ligada.
    const amanha = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const isoAmanha = `${amanha.getFullYear()}-${String(amanha.getMonth() + 1).padStart(2, '0')}-${String(amanha.getDate()).padStart(2, '0')}`;
    await insp.getByLabel('Data', { exact: true }).fill(isoAmanha);
    await insp.getByLabel('Na véspera: horas e minutos, atualizando de 10 em 10 minutos').check();
    await cd.locator('.eink-countdown.hours').waitFor();
    const txtH = (await cd.locator('.eink-countdown').innerText()).replace(/\s+/g, ' ').trim();
    assert(/^Falta(m)? (\d+h\d\d|\d+ min) para a festa à meia-noite \(/.test(txtH), `véspera: ${txtH}`);
    // O número "2h50" cabe inteiro na largura do card (pedido do dono, 31/12: "está cortando").
    const fitH = await cd.evaluate((el) => {
      const n = el.querySelector('.cd-num');
      const c = el.getBoundingClientRect();
      const r = n.getBoundingClientRect();
      return { ok: n.scrollWidth <= n.clientWidth + 1 && r.left >= c.left - 1 && r.right <= c.right + 1, w: r.width, card: c.width };
    });
    assert(fitH.ok, `número da véspera cortado: ${JSON.stringify(fitH)}`);
    // Desfaz (o layout volta como estava para os próximos testes).
    await insp.getByRole('button', { name: 'Tela', exact: true }).click();
    for (let i = 0; i < 10 && (await cd.count()); i++) {
      await page.locator('.display-toolbar').getByRole('button', { name: 'Desfazer' }).click();
    }
    await page.locator('.display-stage .eink-card[data-type="shopping"]').waitFor();
    return `"${txt}"; véspera: "${txtH}"; número com ${Math.round(r.num)}px num card de ${Math.round(r.card)}px`;
  });

  await step(`[${label}] 14e. calendário: compromisso, aniversário e o mês na tela do KEY2`, async () => {
    // Tarefas → Calendário: um compromisso com horário e um aniversário.
    await page.goto(`${BASE}#/tarefas`);
    await page.getByRole('tab', { name: 'Calendário' }).click();
    await page.getByRole('heading', { name: 'Calendário', exact: true }).waitFor();
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const fill = async (button, title, date, time = '') => {
      await page.getByRole('button', { name: button, exact: true }).click();
      const dlg = page.getByRole('dialog');
      await dlg.locator('input').first().fill(title);
      await dlg.locator('input[type=date]').first().fill(date);
      if (time) await dlg.locator('input[type=time]').fill(time);
      await dlg.getByRole('button', { name: 'Salvar' }).click();
      await dlg.waitFor({ state: 'detached' });
    };
    await fill('Novo compromisso', 'Pediatra teste', `${ym}-12`, '15:00');
    await fill('Aniversário', 'Vó teste', `1950-${ym.slice(5)}-14`);
    const cell = (d) => page.getByRole('gridcell', { name: new RegExp(`, ${d}/${ym.slice(5)}:`) });
    await cell('12').click();
    await page.locator('.calendar-day-panel').getByText('15:00 Pediatra teste').waitFor();
    await cell('14').click();
    await page.locator('.calendar-day-panel').getByText(`Aniversário: Vó teste (${now.getFullYear() - 1950})`).waitFor();
    await shot('calendario');
    // Mês seguinte: o aniversário não aparece; volta com "Hoje".
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    await page.getByRole('button', { name: 'Hoje' }).click();

    // Display: layout novo com o "Calendário" sugerido → KEY2.
    await page.goto(`${BASE}#/display`);
    const more = page.getByRole('button', { name: 'Mais opções do layout' });
    const menuItem = (name) => page.getByRole('menuitem', { name });
    // O layout principal não pode ir para um botão.
    await more.click();
    assert(await menuItem('Mostrar no KEY2').isDisabled(), 'o layout principal não deveria ir para um botão');
    await menuItem('Novo layout').click();
    const select = page.getByRole('combobox', { name: 'Layout' });
    await select.locator('option:checked').filter({ hasText: /^Layout \d+$/ }).waitFor({ state: 'attached' });
    const name = (await select.locator('option:checked').innerText()).trim();
    await page.getByRole('button', { name: 'Layouts sugeridos' }).click();
    await page.getByRole('dialog').getByRole('button').filter({ has: page.locator('strong', { hasText: /^Calendário$/ }) }).click();
    await page.getByRole('button', { name: 'Usar layout' }).click();
    const stage = page.locator('.display-stage');
    await stage.locator('.eink-cal').waitFor();
    await stage.locator('.eink-cal-item', { hasText: 'Pediatra teste' }).waitFor();
    await stage.locator('.eink-cal-item.birthday', { hasText: 'Vó teste' }).waitFor();
    // Na tela pronta, o gerador entrega as agendas do Google (window.__panelaiAgendas): o evento aparece no dia.
    const layoutId = await select.inputValue();
    await page.goto(`${BASE}#/display/tela?exato=1&publicar=1&id=${layoutId}`);
    await page.waitForFunction(() => typeof window.__panelaiAgendas === 'function');
    const ics = `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;TZID=America/Sao_Paulo:${ym.replace('-', '')}12T090000\r\nSUMMARY:Futebol do Google\r\nEND:VEVENT\r\nEND:VCALENDAR`;
    assert((await page.evaluate((text) => window.__panelaiAgendas([{ name: 'Teste', text }]), ics)) === 1, 'evento do Google não lido');
    await page.locator('.eink-cal-item', { hasText: '9h Futebol do Google' }).waitFor({ timeout: 10000 });
    await page.goto(`${BASE}#/display`);
    await select.selectOption({ label: name });
    await more.click();
    await menuItem('Mostrar no KEY2').click();
    await page.getByText('Este é o layout do').waitFor();
    assert((await select.locator('option:checked').innerText()).includes('(KEY2)'), 'rótulo do layout');
    await shot('calendario-display');
    // Ajustes → Tela e-ink: KEY2 com o layout; KEY1 só atualiza.
    await page.goto(`${BASE}#/ajustes`);
    const section = page.locator('section[aria-labelledby="tela-eink"]');
    await section.getByText(`mostra o layout ${name}`, { exact: false }).waitFor();
    await section.getByText('só atualiza a tela').first().waitFor();
    await section.getByRole('combobox', { name: 'Volta para a principal depois de' }).selectOption('5');
    // Apagar o layout tira ele do botão.
    await page.goto(`${BASE}#/display`);
    await select.selectOption({ label: `${name} (KEY2)` });
    await page.getByText('5 minutos').first().waitFor();
    await more.click();
    await menuItem('Excluir layout').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click();
    await page.goto(`${BASE}#/ajustes`);
    assert((await section.getByText(`mostra o layout ${name}`).count()) === 0, 'o layout apagado continuou no KEY2');
    // O compromisso fica no backup (usado pelos testes de importação depois).
    return `compromisso, aniversário e "${name}" no KEY2 por 5 min`;
  });

  await step(`[${label}] 14g. imagens: enviar foto colorida, preto e branco no card`, async () => {
    // Foto colorida de teste (degradê, sol e uma casa), feita no próprio navegador.
    const jpg = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 1200;
      c.height = 900;
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, 900);
      g.addColorStop(0, '#4a90d9');
      g.addColorStop(1, '#f6d27a');
      x.fillStyle = g;
      x.fillRect(0, 0, 1200, 900);
      x.fillStyle = '#c0392b';
      x.fillRect(450, 500, 300, 250);
      return c.toDataURL('image/jpeg', 0.9).split(',')[1];
    });
    await page.goto(`${BASE}#/display/imagens`);
    await page.getByRole('tab', { name: 'Imagens' }).waitFor();
    await page.getByLabel('Escolher imagens').setInputFiles({ name: 'Foto_da_casa.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') });
    const item = page.getByRole('figure', { name: 'Foto da casa' });
    await item.waitFor();
    await shot('imagens');
    // "Pôr no display": escolhe onde (layout do display cheio = toca num card, que vira a imagem
    // no mesmo lugar e tamanho).
    await item.getByRole('button', { name: 'Pôr no display' }).click();
    const dlg = page.getByRole('dialog', { name: 'Onde mostrar a imagem?' });
    await dlg.waitFor();
    await shot('imagens-onde');
    const target = dlg.locator('.place-map button').last();
    const before = (await target.getAttribute('aria-label')).replace(/^Trocar (.*) por esta imagem$/, '$1');
    await target.click();
    await page.getByRole('tab', { name: 'Layouts' }).waitFor();
    const id = await page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('id'));
    assert(id, 'não abriu o editor do layout');
    // No editor, o card "Imagem" muda de tamanho como os outros e a imagem se ajusta ao card.
    await page.getByRole('button', { name: 'Editar Imagem' }).click();
    const canvasW = () => page.locator('.display-stage .eink-photo canvas').evaluate((c) => c.width);
    await page.waitForFunction(() => (document.querySelector('.display-stage .eink-photo canvas')?.width ?? 0) > 10);
    const w0 = await canvasW();
    const insp = page.locator('.display-inspector');
    const wide = await insp.getByRole('group', { name: 'Largura', exact: true }).getByRole('textbox').inputValue().catch(() => '');
    await insp.getByRole('button', { name: Number(wide) > 1 ? 'Diminuir Largura' : 'Aumentar Largura', exact: true }).click();
    await page.waitForFunction((w) => document.querySelector('.display-stage .eink-photo canvas')?.width !== w, w0, { timeout: 5000 });
    const w1 = await canvasW();
    // A tela pronta (como o gerador vê): o card desenha só preto e branco.
    await page.goto(`${BASE}#/display/tela?exato=1&id=${id}`);
    await page.locator('.display-fullscreen[data-pronto="1"]').waitFor({ state: 'attached' });
    const px = await page.evaluate(() => {
      const c = document.querySelector('.eink-photo canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let gray = 0;
      let black = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] !== 0 && d[i] !== 255) gray++;
        if (d[i] === 0) black++;
      }
      return { w: c.width, h: c.height, gray, black: black / (d.length / 4) };
    });
    assert(px.w > 50 && px.gray === 0 && px.black > 0.1 && px.black < 0.9, `imagem na tela: ${JSON.stringify(px)}`);
    // Apagar a imagem: o card avisa; Desfazer traz de volta.
    await page.goto(`${BASE}#/display/imagens`);
    await page.getByRole('figure', { name: 'Foto da casa' }).getByText('Em 1 card').waitFor();
    await page.getByRole('button', { name: 'Apagar Foto da casa' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Apagar imagem' }).click();
    await page.getByRole('figure', { name: 'Foto da casa' }).waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Desfazer' }).last().click();
    await page.getByRole('figure', { name: 'Foto da casa' }).waitFor();
    // Limpa: o card volta a ser o que era.
    await page.goto(`${BASE}#/display?id=${id}`);
    const swap = page.getByLabel('Trocar Imagem por');
    const opt = swap.locator('option', { hasText: before });
    if (await opt.count()) await swap.selectOption({ label: await opt.first().textContent() });
    return `no lugar de "${before}"; ${px.w}×${px.h} em preto e branco (${Math.round(px.black * 100)}% preto); largura no editor ${w0} → ${w1}`;
  });

  await step(`[${label}] 14h. recados: card antigo vem para a aba; lista como tarefas, letra própria e pôr no display`, async () => {
    // Card de recado antigo (texto dentro do card), num layout novo, fora do display.
    await page.goto(`${BASE}#/display`);
    await page.getByRole('button', { name: 'Mais opções do layout' }).click();
    await page.getByRole('menuitem', { name: 'Novo layout' }).click();
    const layoutName = await page.getByLabel('Layout', { exact: true }).evaluate((s) => s.options[s.selectedIndex].text);
    await page.getByRole('button', { name: 'Layouts sugeridos' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Minimalista/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Usar layout' }).click();
    await page.locator('.display-stage .eink-card[data-type="note"]').getByText('Bom dia! ☀').waitFor();
    // Aba Recados (dentro de Tarefas): o texto veio para cá, com a mesma aparência.
    await page.goto(`${BASE}#/tarefas`);
    await page.getByRole('tab', { name: 'Recados' }).click();
    await page.getByRole('heading', { name: 'Recados', exact: true }).waitFor();
    await page.getByText('O recado que estava escrito no display veio para cá').waitFor();
    await page.getByRole('article', { name: 'Bom dia! ☀' }).getByText('Em 1 card').waitFor();
    // O layout de teste sai (o recado fica, fora do display).
    await page.goto(`${BASE}#/display`);
    await page.getByLabel('Layout', { exact: true }).selectOption({ label: layoutName });
    await page.locator('.display-stage .eink-card[data-type="note"]').getByText('Bom dia! ☀').waitFor();
    await page.getByRole('button', { name: 'Mais opções do layout' }).click();
    await page.getByRole('menuitem', { name: 'Excluir layout' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
    await page.waitForFunction((n) => ![...document.querySelectorAll('select[aria-label="Layout"] option')].some((o) => o.text === n), layoutName);

    // Recado novo como lista de itens, com letra própria.
    await page.goto(`${BASE}#/tarefas/recados`);
    await page.getByRole('article', { name: 'Bom dia! ☀' }).getByText('Fora do display').waitFor();
    await page.getByRole('button', { name: 'Novo recado' }).click();
    const dlg = page.getByRole('dialog', { name: 'Novo recado' });
    await dlg.getByLabel('Nome (opcional, para achar na lista)').fill('Escola E2E');
    await dlg.getByRole('tab', { name: 'Lista de itens' }).click();
    await dlg.getByLabel('Texto acima da lista (opcional)').fill('Levar:');
    for (const t of ['Mochila', 'Lanche', 'Garrafa']) {
      await dlg.getByLabel('Novo item').fill(t);
      await dlg.getByLabel('Novo item').press('Enter');
    }
    await dlg.getByRole('button', { name: 'Subir Garrafa' }).click();
    await dlg.getByLabel('Fonte').selectOption('atkinson');
    await dlg.getByRole('group', { name: 'Tamanho' }).getByRole('button', { name: 'GG' }).click();
    await dlg.getByRole('group', { name: 'Na frente de cada item' }).getByRole('button', { name: 'Número' }).click();
    // A prévia mostra o card como na tela.
    const prev = dlg.locator('.note-preview .eink-recado');
    await prev.locator('li', { hasText: '2.Garrafa' }).waitFor();
    assert((await prev.evaluate((el) => getComputedStyle(el).fontFamily)).includes('Atkinson'), 'a prévia não usa a fonte escolhida');
    await shot('recado-editor');
    await dlg.getByRole('button', { name: 'Salvar' }).click();
    const item = page.getByRole('article', { name: 'Escola E2E' });
    await item.getByText('Fora do display').waitFor();
    // Marcar um item, como uma tarefa.
    await item.getByLabel('Marcar Lanche').check();
    await item.getByRole('button', { name: 'Tirar marcados (1)' }).waitFor();
    await shot('recados');

    // Pôr no display: no lugar de um card (mesmo lugar e tamanho).
    await item.getByRole('button', { name: 'Pôr no display' }).click();
    const place = page.getByRole('dialog', { name: 'Onde mostrar o recado?' });
    const target = place.locator('.place-map button').last();
    const before = (await target.getAttribute('aria-label')).replace(/^Trocar (.*) por este recado$/, '$1');
    await target.click();
    const card = page.locator('.display-stage .eink-card[data-type="note"]');
    await card.locator('li', { hasText: 'Lanche' }).waitFor();
    assert((await card.locator('li.done').count()) === 1, 'o item marcado não aparece riscado na tela');
    // No editor do display, o card mostra qual recado e manda editar na aba.
    await page.locator('.display-stage .edit-box[aria-label^="Escola E2E:"]').click();
    const insp = page.locator('.display-inspector');
    assert((await insp.getByRole('radio', { name: 'Escola E2E' }).getAttribute('aria-checked')) === 'true', 'recado não está escolhido no card');
    await insp.getByRole('link', { name: 'Editar o texto e a letra' }).waitFor();
    await shot('recado-no-display');
    // Limpa: o card volta a ser o que era e os recados de teste saem.
    await insp.getByRole('button', { name: 'Tela', exact: true }).click();
    const swap = page.getByLabel('Trocar Escola E2E por');
    const opt = swap.locator('option', { hasText: before });
    if (await opt.count()) await swap.selectOption({ label: await opt.first().textContent() });
    await page.goto(`${BASE}#/tarefas/recados`);
    for (const name of ['Escola E2E', 'Bom dia! ☀']) {
      await page.getByRole('button', { name: `Apagar ${name}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Apagar recado' }).click();
      await page.getByRole('article', { name }).waitFor({ state: 'detached' });
    }
    return `card antigo virou recado; lista com 3 itens (1 marcado) no lugar de "${before}"`;
  });

  await step(`[${label}] 14i. emojis: botão no campo, busca em português e preto e branco na prévia da tela`, async () => {
    await page.goto(`${BASE}#/tarefas/recados`);
    await page.getByRole('heading', { name: 'Recados', exact: true }).waitFor();
    await page.getByRole('button', { name: /^(Novo recado|Escrever um recado)$/ }).first().click();
    const dlg = page.getByRole('dialog', { name: 'Novo recado' });
    const texto = dlg.getByLabel('Texto', { exact: true });
    await texto.fill('Hoje tem bolo');
    await texto.press('End');
    await texto.locator('xpath=..').getByRole('button', { name: 'Pôr emoji' }).click();
    const panel = dlg.getByRole('dialog', { name: 'Emojis' });
    // Aba "Casa" com os mais úteis; busca sem acento.
    await panel.getByRole('button', { name: 'sol', exact: true }).waitFor();
    await panel.getByLabel('Buscar emoji').fill('coracao vermelho');
    await panel.getByRole('button', { name: 'coração vermelho' }).click();
    await panel.getByLabel('Buscar emoji').fill('bolo');
    await panel.getByRole('button', { name: 'bolo de aniversário' }).click();
    // O painel fica aberto (dá para pôr vários) e fecha com Esc sem fechar o recado.
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });
    assert(await dlg.isVisible(), 'Esc no painel de emojis fechou o recado');
    const value = await texto.inputValue();
    assert(value === 'Hoje tem bolo❤️🎂', `texto: ${value}`);
    // Prévia da tela: sem o pedido de cor (U+FE0F) e com a fonte preto e branco carregada.
    const prev = dlg.locator('.note-preview .recado-text');
    await page.waitForFunction(() => document.querySelector('.note-preview .recado-text')?.textContent === 'Hoje tem bolo❤🎂');
    await page.waitForFunction(() => [...document.fonts].some((f) => f.family.includes('Noto Emoji') && f.status === 'loaded'));
    assert((await prev.evaluate((el) => getComputedStyle(el).fontFamily)).includes('Noto Emoji'), 'a tela não usa a fonte de emojis');
    // Usados por último: abrem primeiro na próxima vez.
    await texto.locator('xpath=..').getByRole('button', { name: 'Pôr emoji' }).click();
    const recentes = panel.getByRole('group', { name: 'Usados por último' });
    await recentes.getByRole('button').first().waitFor();
    const usados = (await recentes.getByRole('button').allTextContents()).slice(0, 2).join('');
    assert(usados === '🎂❤️', `recentes fora de ordem: ${usados}`);
    await shot('emojis');
    await panel.getByRole('button', { name: 'Fechar emojis' }).click();
    await dlg.getByRole('button', { name: 'Cancelar' }).click();
    await dlg.waitFor({ state: 'detached' });
    return 'texto com ❤️🎂; na tela sem o pedido de cor, fonte Noto Emoji';
  });

  await step(`[${label}] 14c. letras da tela: fonte, peso, aviso e prévia fiel`, async () => {
    await page.goto(`${BASE}#/display`);
    const insp = page.locator('.display-inspector');
    await insp.getByRole('heading', { name: 'Letras' }).waitFor();
    await insp.getByLabel('Fonte dos títulos').selectOption('lexend');
    await insp.getByLabel('Peso dos textos').selectOption('700');
    await insp.getByRole('tablist', { name: 'Tamanho dos textos' }).getByRole('tab', { name: 'P', exact: true }).click();
    // A tela usa a fonte escolhida (espera o redesenho; se a mudança se perdesse, nunca chegaria).
    await page
      .waitForFunction(() => getComputedStyle(document.querySelector('.display-stage .eink-title')).fontFamily.includes('Lexend'), null, { timeout: 5000 })
      .catch(() => {});
    const fam = await page.locator('.display-stage .eink-title').first().evaluate((el) => getComputedStyle(el).fontFamily);
    assert(fam.includes('Lexend'), `fonte do título: ${fam}`);
    await insp.locator('.type-warn').first().waitFor();
    await page.getByRole('button', { name: 'Prévia fiel' }).click();
    const filter = await page.locator('.display-stage .eink-frame').evaluate((el) => el.style.filter);
    assert(filter.includes('eink-1bit-150'), `filtro: ${filter}`);
    await shot('letras');
    await page.getByRole('button', { name: 'Prévia fiel' }).click();
    await insp.getByRole('button', { name: 'Voltar às letras padrão' }).click();
    await insp.getByRole('button', { name: 'Voltar às letras padrão' }).waitFor({ state: 'detached' });
    return 'Lexend nos títulos, aviso de negrito pequeno, prévia em preto e branco';
  });

  if (mobile) {
    await step(`[${label}] 15. navegação inferior não cobre o conteúdo`, async () => {
      await page.goto(`${BASE}#/compras`);
      // Espera a lista aparecer antes de rolar (vindo de outra tela, ela redesenha depois do goto).
      await page.locator('#conteudo .stock-col').first().waitFor();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const nav = document.querySelector('.bottom-nav').getBoundingClientRect();
        // Último bloco visível do conteúdo (cartões e seções)
        const blocks = [...document.querySelectorAll('#conteudo .card')].filter((el) => el.offsetParent);
        const lastBottom = Math.max(...blocks.map((el) => el.getBoundingClientRect().bottom));
        return { navTop: nav.top, lastBottom };
      });
      assert(r.lastBottom <= r.navTop, JSON.stringify(r));
      return `último controle termina em ${Math.round(r.lastBottom)}px, navegação começa em ${Math.round(r.navTop)}px`;
    });

    await step(`[${label}] 16. modal com teclado virtual (viewport reduzido)`, async () => {
      await page.goto(`${BASE}#/cardapio`);
      await page.getByRole('region', { name: 'Almoço' }).getByRole('button', { name: /Adicionar mais|Definir/ }).click();
      const search = page.getByRole('dialog').getByLabel('O que vai ter?');
      await search.focus();
      // Simula o teclado ocupando ~45% da tela (o layout é redimensionado: interactive-widget=resizes-content).
      const vp = page.viewportSize();
      await page.setViewportSize({ width: vp.width, height: Math.round(vp.height * 0.55) });
      await page.waitForTimeout(400);
      const box = await page.getByRole('dialog').getByRole('button', { name: /^Adicionar$/ }).boundingBox();
      const h = page.viewportSize().height;
      await shot('picker-keyboard');
      await page.setViewportSize(vp);
      assert(box && box.y + box.height <= h, `botão em ${box?.y}, viewport ${h}`);
      await page.keyboard.press('Escape');
    });

    await step(`[${label}] 17. orientação paisagem preserva estado`, async () => {
      await page.goto(`${BASE}#/compras`);
      const row = page.getByRole('checkbox', { name: 'Comprei Alface' });
      await row.check();
      const vp = page.viewportSize();
      await page.setViewportSize({ width: vp.height, height: vp.width });
      await page.waitForTimeout(300);
      const ov = await overflowX(page);
      const still = String(await page.getByRole('checkbox', { name: 'Comprei Alface' }).isChecked());
      await shot('landscape');
      await page.setViewportSize(vp);
      assert(ov <= 0 && still === 'true', `overflow ${ov}, marcado ${still}`);
    });

    await step(`[${label}] 18. gesto de deslizar troca o dia (complementar)`, async () => {
      await page.goto(`${BASE}#/cardapio`);
      await page.getByRole('tab', { name: /^Quarta/ }).click();
      const panel = page.getByRole('tabpanel');
      const b = await panel.boundingBox();
      await page.evaluate(({ x, y }) => {
        const el = document.querySelector('.day-view');
        const t = (cx) => new Touch({ identifier: 1, target: el, clientX: cx, clientY: y });
        el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(x + 150)], changedTouches: [t(x + 150)], bubbles: true }));
        el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(x)], bubbles: true }));
      }, { x: b.x + 50, y: b.y + 100 });
      const sel = await page.locator('.day-strip [aria-selected="true"]').getAttribute('aria-label');
      assert(sel.startsWith('Quinta'), sel);
    });
  } else {
    await step(`[${label}] 15. atalhos de teclado`, async () => {
      await page.goto(`${BASE}#/cardapio`);
      await page.locator('body').click({ position: { x: 5, y: 300 } });
      await page.keyboard.press('2');
      await page.getByRole('heading', { name: 'Compras', level: 1 }).waitFor();
      // Com a Montessori desligada são 4 módulos: o 4 vai para Tarefas e o 5 não faz nada.
      await page.keyboard.press('4');
      await page.getByRole('heading', { name: 'Tarefas', level: 1 }).waitFor();
      await page.locator('body').click({ position: { x: 5, y: 300 } });
      await page.keyboard.press('5');
      await page.waitForTimeout(200);
      assert((await page.getByRole('heading', { name: 'Montessori', level: 1 }).count()) === 0, 'o 5 abriu a Montessori desligada');
      await page.keyboard.press('3');
      await page.getByRole('heading', { name: 'Estoque', level: 1 }).waitFor();
      await page.locator('body').click({ position: { x: 5, y: 300 } });
      await page.keyboard.press('?');
      await page.getByRole('dialog', { name: 'Atalhos de teclado' }).getByText('Ir para Cardápio, Compras, Estoque e Tarefas').waitFor();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    });

    await step(`[${label}] 16. foco visível e navegação por Tab`, async () => {
      await page.goto(`${BASE}#/cardapio`);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      const shadow = await page.evaluate(() => getComputedStyle(document.activeElement).boxShadow);
      assert(shadow && shadow !== 'none', 'sem indicador de foco');
    });
  }

  record(`[${label}] sem erros no console`, page.errors.length === 0, page.errors.slice(0, 3).join(' | '));
  await ctx.close();
}

async function responsive(browser) {
  const widths = [360, 390, 430, 768, 960, 1024, 1200, 1440];
  const routes = ['cardapio', 'compras', 'estoque', 'tarefas', 'tarefas/calendario', 'ajustes'];
  for (const w of widths) {
    const touch = w < 900;
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 800 : 900 }, hasTouch: touch, isMobile: w < 600 });
    const page = await ctx.newPage();
    const bad = [];
    for (const r of routes) {
      await page.goto(`${BASE}#/${r}`);
      await page.waitForTimeout(350);
      const ov = await overflowX(page);
      if (ov > 0) bad.push(`${r}:+${ov}px`);
      if (['cardapio', 'compras', 'estoque'].includes(r)) {
        await page.screenshot({ path: path.join(outDir, `w${w}-${r.replace('/', '-')}.png`) });
      }
    }
    // Alvos de toque mínimos nos controles principais (telas de toque)
    let small = 0;
    if (touch) {
      await page.goto(`${BASE}#/compras`);
      await page.waitForTimeout(300);
      small = await page.evaluate(() =>
        [...document.querySelectorAll('.bottom-nav a, .buy-check, .week-selector .icon-btn')]
          .filter((el) => el.offsetParent)
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.height < 40 || r.width < 40).length,
      );
    }
    record(`[${w}px] sem rolagem horizontal em ${routes.length} telas${touch ? ' e alvos de toque ≥ 40px' : ''}`, bad.length === 0 && small === 0, [...bad, small ? `${small} alvos pequenos` : ''].filter(Boolean).join(', '));
    await ctx.close();
  }
}

async function offline(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const page = await ctx.newPage();
  await step('[pwa] funciona offline após o primeiro acesso', async () => {
    await page.goto(`${BASE}#/cardapio`);
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return !!reg.active;
    });
    await page.waitForTimeout(1000);
    await ctx.setOffline(true);
    await page.reload();
    await page.getByRole('heading', { name: 'Cardápio' }).waitFor({ timeout: 5000 });
    await page.goto(`${BASE}#/estoque`);
    await page.getByRole('heading', { name: 'Estoque', level: 1 }).waitFor();
    await page.screenshot({ path: path.join(outDir, 'offline.png') });
    await ctx.setOffline(false);
  });
  await step('[pwa] manifesto e ícones', async () => {
    const res = await page.request.get(`${BASE}manifest.webmanifest`);
    const m = await res.json();
    assert(m.name.startsWith('PanelAI') && m.icons.length >= 3, 'manifesto incompleto');
    for (const i of m.icons) {
      const r = await page.request.get(`${BASE}${i.src}`);
      assert(r.ok(), `${i.src} ${r.status()}`);
    }
  });
  await ctx.close();
}

await mkdir(outDir, { recursive: true });
const server = await startPreview({ port: PORT, url: BASE });
const browser = await chromium.launch();
try {
  await flows(browser, 'desktop', { viewport: { width: 1440, height: 900 } });
  await flows(browser, 'mobile', { ...devices['Pixel 7'] });
  await responsive(browser);
  await offline(browser);
} finally {
  await browser.close();
  server.stop();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} verificações passaram.`);
process.exit(failed.length ? 1 : 0);

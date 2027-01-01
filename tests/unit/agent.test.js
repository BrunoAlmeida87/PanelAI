import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENT_DEVICE, agentMayWrite, foodItems, parseDay, parseTime, slotFrom } from '../../src/agent/agent.js';
import { CommandError, runCommand } from '../../src/agent/commands.js';
import { flush, getState, loadFromChanges, setState, setWriter } from '../../src/storage/store.js';
import { Mirror, stable } from '../../src/cloud/layout.js';
import { emptyWeek } from '../../src/services/demand.js';
import { deviceWithAgentRequest } from '../../src/display/schedule.js';

// Quinta-feira, 17/12/2026.
const TODAY = '2026-12-17';
const MONDAY = '2026-12-14';

describe('assistente: datas, refeições e comidas', () => {
  it('entende datas em português', () => {
    expect(parseDay('hoje', TODAY)).toBe(TODAY);
    expect(parseDay('', TODAY)).toBe(TODAY);
    expect(parseDay('Amanhã', TODAY)).toBe('2026-12-18');
    expect(parseDay('ontem', TODAY)).toBe('2026-12-16');
    expect(parseDay('depois de amanhã', TODAY)).toBe('2026-12-19');
    expect(parseDay('2026-12-20', TODAY)).toBe('2026-12-20');
    expect(parseDay('20/12', TODAY)).toBe('2026-12-20');
    expect(parseDay('5/1/27', TODAY)).toBe('2027-01-05');
    // Dia da semana: o próximo a partir de hoje (hoje, se for o mesmo).
    expect(parseDay('quinta', TODAY)).toBe(TODAY);
    expect(parseDay('sexta-feira', TODAY)).toBe('2026-12-18');
    expect(parseDay('segunda', TODAY)).toBe('2026-12-21');
    expect(parseDay('domingo', TODAY)).toBe('2026-12-20');
    expect(parseDay('31/02', TODAY)).toBeNull();
    expect(parseDay('qualquer', TODAY)).toBeNull();
  });

  it('entende horas', () => {
    expect(parseTime('8')).toBe('08:00');
    expect(parseTime('15h')).toBe('15:00');
    expect(parseTime('8:30')).toBe('08:30');
    expect(parseTime('08h30')).toBe('08:30');
    expect(parseTime('25h')).toBeNull();
  });

  it('entende as refeições', () => {
    expect(slotFrom('Café')).toBe('lanche_manha');
    expect(slotFrom('café da manhã')).toBe('lanche_manha');
    expect(slotFrom('ALMOÇO')).toBe('almoco');
    expect(slotFrom('lanche')).toBe('lanche_tarde');
    expect(slotFrom('janta')).toBe('jantar');
    expect(slotFrom('ceia')).toBeNull();
  });

  it('separa uma comida por item (como no app)', () => {
    expect(foodItems(['batata', ' feijão  vermelho ', ''])).toEqual(['Batata', 'Feijão vermelho']);
    expect(foodItems('bolinho + mamão com aveia')).toEqual(['Bolinho', 'Mamão com aveia']);
    expect(foodItems('- arroz\n- \u2060feijão; salada')).toEqual(['Arroz', 'Feijão', 'Salada']);
    expect(foodItems('arroz+feijão')).toEqual(['Arroz+feijão']);
  });
});

describe('assistente: o que pode gravar (igual a firestore.rules)', () => {
  it('grava só as coleções liberadas', () => {
    for (const coll of ['weeks', 'tasks', 'taskTemplates', 'items', 'notes', 'events']) expect(agentMayWrite({ coll, id: 'x', raw: '{}' })).toBe(true);
    for (const coll of ['photos', 'children', 'montessoriLogs', 'weeksArchive', 'recipes']) expect(agentMayWrite({ coll, id: 'x', raw: '{}' })).toBe(false);
  });

  it('layouts do display: só altera os que existem (não cria nem apaga)', () => {
    expect(agentMayWrite({ coll: 'displayLayouts', id: 'x', raw: '{}', exists: true })).toBe(true);
    expect(agentMayWrite({ coll: 'displayLayouts', id: 'x', raw: '{}', exists: false })).toBe(false);
    expect(agentMayWrite({ coll: 'displayLayouts', id: 'x', raw: null })).toBe(false);
  });

  it('em meta, só o histórico de comidas e o pedido da tela', () => {
    expect(agentMayWrite({ coll: 'meta', id: 'mealTexts', raw: '{}' })).toBe(true);
    expect(agentMayWrite({ coll: 'meta', id: 'agentScreen', raw: '{}' })).toBe(true);
    for (const id of ['settings', 'github', 'calendars']) expect(agentMayWrite({ coll: 'meta', id, raw: '{}' })).toBe(false);
  });

  it('marcações: só as do próprio assistente', () => {
    expect(agentMayWrite({ coll: 'marks', id: `weeks~${MONDAY}~${AGENT_DEVICE}`, raw: '{}' })).toBe(true);
    expect(agentMayWrite({ coll: 'marks', id: `meta~mealTexts~${AGENT_DEVICE}`, raw: '{}' })).toBe(true);
    expect(agentMayWrite({ coll: 'marks', id: `weeks~${MONDAY}~abc123`, raw: '{}' })).toBe(false);
  });

  it('apaga só tarefas, itens, recados e compromissos', () => {
    for (const coll of ['tasks', 'items', 'notes', 'events']) expect(agentMayWrite({ coll, id: 'x', raw: null })).toBe(true);
    for (const coll of ['weeks', 'meta', 'marks', 'taskTemplates']) expect(agentMayWrite({ coll, id: 'x', raw: null })).toBe(false);
  });
});

describe('pedido "atualizar a tela" do assistente', () => {
  it('vale o mais recente entre o das pessoas e o do assistente', () => {
    expect(deviceWithAgentRequest({ requestedAt: 1000 }, 0).requestedAt).toBe(1000);
    expect(deviceWithAgentRequest({ requestedAt: 1000 }, 2000.7).requestedAt).toBe(2000);
    expect(deviceWithAgentRequest({ requestedAt: 3000 }, 2000).requestedAt).toBe(3000);
    expect(deviceWithAgentRequest(undefined, undefined).requestedAt).toBe(0);
  });
});

describe('comandos do assistente', () => {
  let written;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
    written = [];
    setWriter(async (ops) => {
      written.push(...ops);
    });
    loadFromChanges({});
    setState((s) => ({ ready: true, mode: 'cloud', cloud: { ...s.cloud, user: { email: 'claude@exemplo.com', name: 'Claude' }, serverSynced: true, readOnly: false } }));
  });
  afterEach(() => vi.useRealTimers());

  const day = () => getState().weeks[MONDAY].meals[TODAY];

  it('lança o cardápio do dia, com "jantar = almoço"', async () => {
    const r = runCommand('cardapio', {
      data: 'hoje',
      refeicoes: {
        café: 'bolinho + mamão com aveia',
        almoço: ['batata inglesa corada na air fryer', 'feijão vermelho (danda)', 'muffin de legumes', 'frango (danda)'],
        lanche: 'bolinho + laranja cortadinha',
        jantar: 'igual ao almoço',
      },
    });
    expect(r.changed).toBe(true);
    const d = day();
    expect(d.lanche_manha.map((e) => e.text)).toEqual(['Bolinho', 'Mamão com aveia']);
    expect(d.almoco.map((e) => e.text)).toEqual(['Batata inglesa corada na air fryer', 'Feijão vermelho (danda)', 'Muffin de legumes', 'Frango (danda)']);
    expect(d.almoco[0]).toMatchObject({ kind: 'text', composition: [], protein: null });
    expect(d.jantar.map((e) => e.text)).toEqual(d.almoco.map((e) => e.text));
    expect(d.jantar[0].id).not.toBe(d.almoco[0].id);
    expect(d.lanche_tarde.map((e) => e.text)).toEqual(['Bolinho', 'Laranja cortadinha']);
    // Gravou a semana e o histórico de comidas (sugestões do app).
    await flush();
    expect(written.some((o) => o.store === 'weeks')).toBe(true);
    expect(Object.values(getState().mealTexts).map((m) => m.text)).toContain('Laranja cortadinha');
    expect(r.text).toContain('Quinta');
  });

  it('substitui o que já estava (ou acrescenta, se pedir)', () => {
    runCommand('cardapio', { refeicoes: { almoço: 'arroz' } });
    runCommand('cardapio', { refeicoes: { almoço: 'macarrão' } });
    expect(day().almoco.map((e) => e.text)).toEqual(['Macarrão']);
    runCommand('cardapio', { refeicoes: { almoço: 'salada' }, modo: 'acrescentar' });
    expect(day().almoco.map((e) => e.text)).toEqual(['Macarrão', 'Salada']);
    runCommand('cardapio-limpar', { refeicao: 'almoço' });
    expect(day().almoco).toEqual([]);
  });

  it('usa as categorias já conhecidas da comida', () => {
    setState({ mealTexts: { arroz: { text: 'Arroz', n: 2, last: '2026-12-01', composition: ['carboidrato'], protein: null } } });
    runCommand('cardapio', { refeicoes: { almoço: 'arroz' } });
    expect(day().almoco[0].composition).toEqual(['carboidrato']);
  });

  it('recusa refeição ou data que não entende', () => {
    expect(() => runCommand('cardapio', { refeicoes: { ceia: 'pão' } })).toThrow(CommandError);
    expect(() => runCommand('cardapio', { data: 'semana que vem', refeicoes: { almoço: 'pão' } })).toThrow(/Não entendi a data/);
    expect(() => runCommand('nada', {})).toThrow(/não existe/);
  });

  it('cria, marca e muda tarefas de dia', () => {
    runCommand('tarefa', { titulo: 'Lavar roupa', data: 'hoje', categoria: 'Roupas' });
    const t = Object.values(getState().tasks)[0];
    expect(t).toMatchObject({ title: 'Lavar roupa', date: TODAY, category: 'roupas', createdBy: 'Claude' });
    runCommand('tarefa-feita', { titulo: 'lavar roupa' });
    expect(getState().tasks[t.id].status).toBe('done');
    runCommand('tarefa-feita', { id: t.id, feita: false });
    runCommand('tarefa-mudar-dia', { id: t.id, para: 'amanhã' });
    expect(getState().tasks[t.id].date).toBe('2026-12-18');
    expect(runCommand('ver-tarefas', { data: 'amanhã' }).text).toContain('Lavar roupa');
    expect(() => runCommand('tarefa-feita', { titulo: 'Passar roupa' })).toThrow(/Não achei/);
  });

  it('lista de compras e estoque', () => {
    runCommand('comprar', { itens: ['Leite', 'pão'] });
    runCommand('estoque', { itens: ['Arroz'], grupo: 'carboidratos' });
    expect(runCommand('ver-compras').text).toMatch(/Leite/);
    runCommand('comprei', { itens: ['leite'] });
    const leite = Object.values(getState().items).find((i) => i.name === 'Leite');
    expect(leite).toMatchObject({ inStock: true, toBuy: false });
    runCommand('acabou', { itens: ['arroz'] });
    expect(Object.values(getState().items).find((i) => i.name === 'Arroz')).toMatchObject({ group: 'carboidrato', inStock: false, toBuy: true });
    expect(() => runCommand('estoque', { itens: ['x'], grupo: 'Bebidas' })).toThrow(/Grupo "Bebidas" não existe/);
  });

  it('recados com lista e compromissos', () => {
    runCommand('recado', { titulo: 'Mercado', itens: ['ovos', 'café'] });
    const n = Object.values(getState().notes)[0];
    expect(n).toMatchObject({ title: 'Mercado', format: 'items' });
    expect(n.items.map((i) => i.text)).toEqual(['ovos', 'café']);
    runCommand('recado-item', { titulo: 'Mercado', item: 'ovos' });
    expect(getState().notes[n.id].items[0].done).toBe(true);
    runCommand('compromisso', { titulo: 'Pediatra', data: '20/12', hora: '15h' });
    expect(Object.values(getState().events)[0]).toMatchObject({ title: 'Pediatra', date: '2026-12-20', time: '15:00' });
    expect(runCommand('ver-calendario', {}).text).toContain('Pediatra');
  });

  it('"atualizar a tela" grava só meta/agentScreen', async () => {
    const r = runCommand('atualizar-tela');
    await flush();
    expect(r.screen).toBe('now');
    expect(written).toEqual([{ store: 'meta', type: 'put', value: { key: 'agentScreen', value: { requestedAt: Date.now() } } }]);
  });

  it('as gravações viram documentos que o assistente tem permissão de gravar', async () => {
    // Casa com a semana e o histórico de comidas já na nuvem (gravações viram marcações).
    const mirror = new Mirror();
    mirror.applyDoc('weeks', MONDAY, stable(emptyWeek(MONDAY)));
    mirror.applyDoc('meta', 'mealTexts', stable({ key: 'mealTexts', value: {} }));
    loadFromChanges(mirror.flush());
    setState((s) => ({ ready: true, mode: 'cloud', cloud: { ...s.cloud, user: { email: 'c@x.com', name: 'Claude' }, serverSynced: true } }));
    await flush();
    written = [];
    runCommand('cardapio', { refeicoes: { almoço: 'sopa' } });
    runCommand('tarefa', { titulo: 'Regar plantas' });
    runCommand('comprar', { itens: ['sabão'] });
    await flush();
    const { writes, errors } = mirror.plan(written, { device: AGENT_DEVICE, now: Date.now() });
    expect(errors).toEqual([]);
    expect(writes.length).toBeGreaterThan(0);
    expect(writes.filter((w) => !agentMayWrite(w))).toEqual([]);
    expect(writes.map((w) => w.coll)).toEqual(expect.arrayContaining(['weeks', 'tasks', 'taskTemplates', 'items', 'marks']));
    expect(writes.find((w) => w.coll === 'marks').id).toBe(`meta~mealTexts~${AGENT_DEVICE}`);
  });
});

describe('assistente: trocar um card do display por um recado', () => {
  const MENU = { id: 'card_menu', type: 'menuDay', x: 0, y: 1, w: 6, h: 4, title: '', showTitle: true, fontScale: 1.2, border: 'thick', invert: false, options: { day: 'today', foodStyle: 'list', labelStyle: 'band' } };
  const CLOCK = { id: 'card_clock', type: 'clock', x: 0, y: 0, w: 12, h: 1, title: '', showTitle: false, fontScale: 1, border: 'none', invert: false, options: {} };
  let written;
  beforeEach(() => {
    written = [];
    setWriter(async (ops) => {
      written.push(...ops);
    });
    loadFromChanges({});
    setState((s) => ({
      ready: true,
      mode: 'cloud',
      cloud: { ...s.cloud, user: { email: 'claude@exemplo.com', name: 'Claude' }, serverSynced: true, readOnly: false },
      settings: { ...s.settings, displayLayoutId: 'lay1' },
      displayLayouts: { lay1: { id: 'lay1', name: 'Cozinha', grid: { cols: 12, rows: 8 }, cards: [CLOCK, MENU] } },
    }));
    runCommand('recado', { titulo: 'Feliz Natal', texto: '🎄 Feliz Natal!' });
  });
  const card = () => getState().displayLayouts.lay1.cards.find((c) => c.id === 'card_menu');

  it('o card do cardápio passa a mostrar o recado, no mesmo lugar, e volta igual', async () => {
    expect(runCommand('ver-display', {}).text).toContain('Cardápio do dia');
    const r = runCommand('display-recado', { recado: 'Feliz Natal', card: 'cardápio' });
    expect(r.changed).toBe(true);
    const note = Object.values(getState().notes).find((n) => n.title === 'Feliz Natal');
    expect(card()).toMatchObject({ type: 'note', x: 0, y: 1, w: 6, h: 4, border: 'thick', fontScale: 1.2, options: { noteId: note.id } });
    expect(card().before).toEqual(MENU);
    expect(runCommand('ver-display', {}).text).toContain('no lugar de: Cardápio do dia');
    await flush();
    expect(written.some((o) => o.store === 'displayLayouts')).toBe(true);

    runCommand('display-voltar', { card: 'card_menu' });
    expect(card()).toEqual(MENU);
  });

  it('trocar de novo guarda o card original (não o recado)', () => {
    runCommand('recado', { titulo: 'Outro', texto: 'oi' });
    runCommand('display-recado', { recado: 'Feliz Natal', card: 'cardápio' });
    runCommand('display-recado', { recado: 'Outro', card: 'card_menu' });
    expect(card().before).toEqual(MENU);
  });

  it('recusa card que não existe e "voltar" de card que não foi trocado', () => {
    expect(() => runCommand('display-recado', { recado: 'Feliz Natal', card: 'clima' })).toThrow(/Não achei o card/);
    expect(() => runCommand('display-voltar', { card: 'card_clock' })).toThrow(/não foi trocado/);
  });
});

describe('assistente: contagem regressiva no display', () => {
  const IMG = { id: 'card_img', type: 'photo', x: 8, y: 1, w: 8, h: 11, title: '', showTitle: false, fontScale: 1, border: 'line', invert: false, options: { photoId: 'f1', fit: 'cover' } };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-29T12:00:00'));
    setWriter(async () => {});
    loadFromChanges({});
    setState((s) => ({
      ready: true,
      mode: 'cloud',
      cloud: { ...s.cloud, user: { email: 'claude@exemplo.com', name: 'Claude' }, serverSynced: true, readOnly: false },
      settings: { ...s.settings, displayLayoutId: 'lay1' },
      displayLayouts: { lay1: { id: 'lay1', name: 'Cozinha', grid: { cols: 16, rows: 12 }, cards: [IMG] } },
    }));
  });
  afterEach(() => vi.useRealTimers());
  const card = () => getState().displayLayouts.lay1.cards[0];

  it('troca o card por uma contagem até 01/01 do ano que vem e volta igual', () => {
    runCommand('display-contagem', { card: 'imagem', data: '01/01', texto: 'para 2027', no_dia: 'Feliz 2027! 🎆' });
    expect(card()).toMatchObject({ type: 'countdown', x: 8, w: 8, h: 11, showTitle: false, options: { target: '2027-01-01', text: 'para 2027', todayText: 'Feliz 2027! 🎆', yearly: false } });
    expect(card().before).toEqual(IMG);
    runCommand('display-contagem', { card: 'card_img', texto: 'para o Ano Novo' });
    expect(card().options).toMatchObject({ target: '2027-01-01', text: 'para o Ano Novo' });
    runCommand('display-voltar', { card: 'card_img' });
    expect(card()).toEqual(IMG);
  });

  it('pede a data', () => {
    expect(() => runCommand('display-contagem', { card: 'imagem' })).toThrow(/Diga a data/);
  });
});

describe('assistente: contagem embaixo de um card (abre espaço)', () => {
  const IMG = { id: 'card_img', type: 'photo', x: 8, y: 1, w: 8, h: 11, title: '', showTitle: false, fontScale: 1, border: 'thick', invert: false, options: { photoId: 'f1' } };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-29T12:00:00'));
    setWriter(async () => {});
    loadFromChanges({});
    setState((s) => ({
      ready: true,
      mode: 'cloud',
      cloud: { ...s.cloud, user: { email: 'claude@exemplo.com', name: 'Claude' }, serverSynced: true, readOnly: false },
      settings: { ...s.settings, displayLayoutId: 'lay1' },
      displayLayouts: { lay1: { id: 'lay1', name: 'Cozinha', grid: { cols: 16, rows: 12 }, cards: [IMG] } },
    }));
  });
  afterEach(() => vi.useRealTimers());
  const cards = () => getState().displayLayouts.lay1.cards;

  it('a imagem diminui, a contagem entra embaixo, e volta tudo igual', () => {
    runCommand('display-contagem', { card: 'imagem', data: '01/01', texto: 'para 2027', embaixo: 4 });
    const [img, cd] = cards();
    expect(img).toMatchObject({ id: 'card_img', y: 1, h: 7 });
    expect(cd).toMatchObject({ type: 'countdown', x: 8, y: 8, w: 8, h: 4, border: 'thick', options: { target: '2027-01-01', text: 'para 2027' } });
    runCommand('display-voltar', { card: cd.id });
    expect(cards()).toEqual([IMG]);
  });

  it('recusa tirar o card inteiro', () => {
    expect(() => runCommand('display-contagem', { card: 'imagem', data: '01/01', embaixo: 11 })).toThrow(/de 1 a 10 linhas/);
  });
});

describe('assistente: só a contagem na tela', () => {
  const DATE = { id: 'card_data', type: 'date', x: 0, y: 0, w: 16, h: 1, title: '', showTitle: false, fontScale: 1, border: 'none', invert: false, options: {} };
  const CD = { id: 'card_cd', type: 'countdown', x: 0, y: 1, w: 8, h: 11, title: '', showTitle: false, fontScale: 1, border: 'thick', invert: false, options: { target: '2027-01-01' } };
  const IMG = { id: 'card_img', type: 'photo', x: 8, y: 1, w: 8, h: 11, title: '', showTitle: false, fontScale: 1, border: 'thick', invert: false, options: { photoId: 'f1' } };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T21:00:00'));
    setWriter(async () => {});
    loadFromChanges({});
    setState((s) => ({
      ready: true,
      mode: 'cloud',
      cloud: { ...s.cloud, user: { email: 'claude@exemplo.com', name: 'Claude' }, serverSynced: true, readOnly: false },
      settings: { ...s.settings, displayLayoutId: 'lay1' },
      displayLayouts: { lay1: { id: 'lay1', name: 'Cozinha', grid: { cols: 16, rows: 12 }, cards: [DATE, CD, IMG] } },
    }));
  });
  afterEach(() => vi.useRealTimers());
  const cards = () => getState().displayLayouts.lay1.cards;

  it('a contagem ocupa a tela toda e display-voltar devolve tudo', () => {
    runCommand('display-contagem', { card: 'card_cd', sozinho: true });
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toMatchObject({ id: 'card_cd', x: 0, y: 0, w: 16, h: 12 });
    runCommand('display-voltar', { card: 'card_cd' });
    expect(cards()).toEqual([DATE, IMG, CD]);
  });
});

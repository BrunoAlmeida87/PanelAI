import { describe, expect, it } from 'vitest';
import {
  LEGACY_NOTE_STYLE,
  MAX_NOTE_ITEMS,
  addNoteItem,
  adoptCardNotes,
  clearDoneItems,
  editNote,
  editNoteItem,
  isLegacyNoteCard,
  legacyNoteId,
  moveNoteItem,
  newNote,
  normalizeNote,
  noteList,
  noteName,
  noteUses,
  noteView,
  setNoteItemDone,
  switchFormat,
} from '../../src/models/notes.js';
import { buildBackup, validateBackup } from '../../src/services/backup.js';
import { touchesDisplay } from '../../src/display/github.js';

const ana = { name: 'Ana' };
const t0 = new Date('2026-12-08T10:00:00Z');

describe('recados: formato guardado', () => {
  it('recado novo vem com a letra que se ajusta ao card e carimbo de quem fez', () => {
    const n = newNote({ text: 'Bom dia!' }, ana, t0, 'rec_a');
    expect(n).toMatchObject({ id: 'rec_a', format: 'text', text: 'Bom dia!', items: [], marker: 'box', columns: 1, hideDone: false, createdBy: 'Ana' });
    expect(n.style).toEqual({ font: 'layout', size: 'auto', weight: 'layout', italic: false, align: 'center', valign: 'center' });
  });

  it('dados estranhos viram valores válidos; sem id não é recado', () => {
    expect(normalizeNote({ text: 'x' })).toBeNull();
    const n = normalizeNote({
      id: 'r',
      format: 'xx',
      title: '  Lembretes   da casa ',
      columns: 9,
      style: { font: 'comic', size: '1.3', weight: '700', italic: 'sim', align: 'right', valign: 'meio' },
      items: [{ id: 'a', text: '  Leite  ' }, { id: 'a', text: 'repetido' }, { text: '' }, null],
    });
    expect(n.format).toBe('text');
    expect(n.title).toBe('Lembretes da casa');
    expect(n.columns).toBe(1);
    expect(n.style).toEqual({ font: 'layout', size: 1.3, weight: 700, italic: false, align: 'right', valign: 'center' });
    expect(n.items).toEqual([{ id: 'a', text: 'Leite', done: false, doneAt: null }]);
  });

  it('nome para as listas: título, primeira linha ou primeiro item', () => {
    expect(noteName({ title: 'Escola', text: 'x' })).toBe('Escola');
    expect(noteName({ text: '\n  Bom dia!\nSegunda linha' })).toBe('Bom dia!');
    expect(noteName({ format: 'items', text: '', items: [{ text: 'Mochila' }] })).toBe('Mochila');
    expect(noteName({ text: '' })).toBe('Recado');
    expect(noteName({ text: 'a'.repeat(80) })).toHaveLength(40);
  });

  it('lista: os mudados por último primeiro', () => {
    const a = { ...newNote({ text: 'a' }, ana, t0, 'a') };
    const b = { ...newNote({ text: 'b' }, ana, new Date('2026-12-09T00:00:00Z'), 'b') };
    expect(noteList({ a, b, ruim: { text: 'sem id' } }).map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('editar limpa o texto, mistura a letra e carimba', () => {
    const n = newNote({ text: 'a' }, ana, t0, 'r');
    const e = editNote(n, { text: 'b'.repeat(900), style: { size: 1.7 } }, { name: 'Bruno' }, new Date('2026-12-09T00:00:00Z'));
    expect(e.text).toHaveLength(600);
    expect(e.style).toMatchObject({ size: 1.7, align: 'center', font: 'layout' });
    expect(e).toMatchObject({ updatedBy: 'Bruno', createdBy: 'Ana', updatedAt: '2026-12-09T00:00:00.000Z' });
  });
});

describe('recados: lista de itens (como tarefas)', () => {
  it('texto com várias linhas vira itens e volta a ser texto sem perder nada', () => {
    const n = newNote({ text: '- Mochila\n• Lanche\n3. Garrafa\n\n' }, ana, t0, 'r');
    const list = switchFormat(n, 'items');
    expect(list.format).toBe('items');
    expect(list.text).toBe('');
    expect(list.items.map((i) => i.text)).toEqual(['Mochila', 'Lanche', 'Garrafa']);
    const back = switchFormat(list, 'text');
    expect(back.text).toBe('Mochila\nLanche\nGarrafa');
    // Uma linha só: fica como texto acima da lista.
    expect(switchFormat(newNote({ text: 'Levar:' }, ana, t0, 'x'), 'items')).toMatchObject({ format: 'items', text: 'Levar:', items: [] });
  });

  it('texto que não cabe em itens não é cortado ao virar lista', () => {
    // Linha maior que um item (120 letras): o texto inteiro fica acima da lista.
    const long = `${'a'.repeat(200)}\n${'b'.repeat(200)}`;
    expect(switchFormat(newNote({ text: long }, ana, t0, 'x'), 'items')).toMatchObject({ format: 'items', text: long, items: [] });
    // Mais linhas do que cabem numa lista (30): também fica como texto.
    const many = Array.from({ length: 31 }, (_, i) => `L${i}`).join('\n');
    expect(switchFormat(newNote({ text: many }, ana, t0, 'y'), 'items')).toMatchObject({ text: many, items: [] });
    // No limite (30 linhas curtas) ainda vira lista.
    const ok = Array.from({ length: 30 }, (_, i) => `I${i}`).join('\n');
    expect(switchFormat(newNote({ text: ok }, ana, t0, 'z'), 'items').items).toHaveLength(30);
  });

  it('adicionar, editar, mover, marcar e limpar', () => {
    let n = newNote({ format: 'items' }, ana, t0, 'r');
    n = addNoteItem(addNoteItem(addNoteItem(n, ' Leite '), 'Pão'), '   ');
    expect(n.items.map((i) => i.text)).toEqual(['Leite', 'Pão']);
    const [leite, pao] = n.items;
    n = moveNoteItem(n, pao.id, -1);
    expect(n.items.map((i) => i.text)).toEqual(['Pão', 'Leite']);
    expect(moveNoteItem(n, pao.id, -1)).toBe(n);
    n = setNoteItemDone(n, leite.id, true, t0);
    expect(n.items[1]).toMatchObject({ done: true, doneAt: t0.toISOString() });
    n = editNoteItem(n, pao.id, 'Pão de forma');
    expect(n.items[0].text).toBe('Pão de forma');
    expect(editNoteItem(n, pao.id, '  ').items.map((i) => i.text)).toEqual(['Leite']);
    expect(clearDoneItems(n).items.map((i) => i.text)).toEqual(['Pão de forma']);
  });

  it(`no máximo ${MAX_NOTE_ITEMS} itens`, () => {
    let n = newNote({ format: 'items' }, ana, t0, 'r');
    for (let i = 0; i < MAX_NOTE_ITEMS + 5; i++) n = addNoteItem(n, `item ${i}`);
    expect(n.items).toHaveLength(MAX_NOTE_ITEMS);
  });

  it('a tela mostra os marcados com ✓ ou esconde, como escolhido', () => {
    let n = newNote({ format: 'items', text: 'Levar:\n' }, ana, t0, 'r');
    n = addNoteItem(addNoteItem(n, 'Mochila'), 'Lanche');
    n = setNoteItemDone(n, n.items[0].id, true, t0);
    expect(noteView(n)).toMatchObject({ text: 'Levar:', isList: true, marker: 'box' });
    expect(noteView(n).items.map((i) => [i.text, i.done])).toEqual([
      ['Mochila', true],
      ['Lanche', false],
    ]);
    expect(noteView({ ...n, hideDone: true }).items.map((i) => i.text)).toEqual(['Lanche']);
    // Texto não mostra itens guardados de quando era lista.
    expect(noteView({ ...n, format: 'text' }).items).toEqual([]);
  });
});

describe('recados: cards do display', () => {
  const legacy = { id: 'card_x', type: 'note', options: { text: 'Bom dia! ☀', align: 'left' } };
  const linked = { id: 'card_y', type: 'note', options: { noteId: 'rec_1' } };
  const other = { id: 'card_z', type: 'clock', options: {} };

  it('card antigo (texto dentro do card) vira recado com a mesma aparência e fica ligado', () => {
    expect(isLegacyNoteCard(legacy)).toBe(true);
    expect(isLegacyNoteCard(linked)).toBe(false);
    const layouts = { l1: { id: 'l1', cards: [legacy, other] }, l2: { id: 'l2', cards: [linked] } };
    const r = adoptCardNotes(layouts, {}, ana, t0);
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]).toMatchObject({ id: legacyNoteId('card_x'), text: 'Bom dia! ☀', format: 'text', createdBy: 'Ana' });
    expect(r.notes[0].style).toEqual({ ...LEGACY_NOTE_STYLE, align: 'left' });
    // Só o layout com card antigo muda; o texto sai do card.
    expect(r.layouts.map((l) => l.id)).toEqual(['l1']);
    expect(r.layouts[0].cards[0].options).toEqual({ noteId: 'rec_card_x' });
    expect(r.layouts[0].cards[1]).toBe(other);
    // Nada a fazer depois disso.
    const after = { ...layouts, l1: r.layouts[0] };
    expect(adoptCardNotes(after, { rec_card_x: r.notes[0] })).toEqual({ notes: [], layouts: [] });
  });

  it('outro aparelho já criou o recado (mesmo id): só liga o card', () => {
    const existing = newNote({ text: 'editado' }, ana, t0, legacyNoteId('card_x'));
    const r = adoptCardNotes({ l1: { id: 'l1', cards: [legacy] } }, { [existing.id]: existing }, ana, t0);
    expect(r.notes).toEqual([]);
    expect(r.layouts[0].cards[0].options.noteId).toBe(existing.id);
  });

  it('em quais cards o recado está', () => {
    const layouts = { l1: { id: 'l1', cards: [linked, other] }, l2: { id: 'l2', cards: [{ ...linked, id: 'c2' }] } };
    expect(noteUses('rec_1', layouts).map((u) => [u.layout.id, u.card.id])).toEqual([
      ['l1', 'card_y'],
      ['l2', 'c2'],
    ]);
    expect(noteUses('rec_2', layouts)).toEqual([]);
  });

  it('só pede imagem nova ao GitHub quando o recado está num card', () => {
    const layouts = { l1: { id: 'l1', cards: [linked] } };
    expect(touchesDisplay([{ store: 'notes', type: 'put', value: { id: 'rec_1' } }], layouts)).toBe(true);
    expect(touchesDisplay([{ store: 'notes', type: 'delete', key: 'rec_1' }], layouts)).toBe(true);
    expect(touchesDisplay([{ store: 'notes', type: 'put', value: { id: 'rec_2' } }], layouts)).toBe(false);
  });

  it('backup leva os recados; backup antigo sem eles mantém os atuais', () => {
    const n = newNote({ format: 'items', items: [{ id: 'i1', text: 'Leite', done: true, doneAt: t0.toISOString() }] }, ana, t0, 'rec_b');
    const file = buildBackup({ notes: { [n.id]: n } });
    const r = validateBackup(JSON.stringify(file));
    expect(r.ok).toBe(true);
    expect(r.data.notes.rec_b).toMatchObject({ format: 'items', items: [{ id: 'i1', text: 'Leite', done: true }] });
    delete file.data.notes;
    expect(validateBackup(JSON.stringify(file)).data.notes).toBeUndefined();
    file.data.notes = [{ text: 'sem id' }];
    expect(validateBackup(JSON.stringify(file)).ok).toBe(false);
  });
});

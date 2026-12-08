// Recados (aba Tarefas → Recados): textos e listas para mostrar na tela e-ink, num card "Recado".
// Regras puras, testadas em tests/unit/notes.test.js.
//
// Coleção `notes`: { id, title, format, text, items, marker, columns, hideDone, style,
//                    createdAt, createdBy, updatedAt, updatedBy }
//  - format 'text'  = texto livre (com quebras de linha);
//  - format 'items' = lista de itens, como tarefas ({ id, text, done, doneAt }), com um texto
//    opcional acima. Marcar um item (no app) mostra ✓ na tela, ou esconde (hideDone).
//  - style = a letra DESTE recado (independente das Letras do layout): fonte, tamanho (ou
//    "ajustar ao card"), peso, itálico e alinhamento.
//
// O card "Recado" guarda só o id (options.noteId). Cards antigos tinham o texto dentro do card
// (options.text / options.align): continuam aparecendo iguais até a aba Recados ser aberta,
// quando o texto vira um recado (adoptCardNotes) com a mesma aparência de antes.

import { DISPLAY_FONTS, FONT_WEIGHTS } from '../display/model.js';
import { uid } from '../utils/id.js';
import { clip } from '../utils/emoji.js';

export const MAX_NOTES = 30;
export const MAX_NOTE_TITLE = 40;
export const MAX_NOTE_TEXT = 600;
export const MAX_NOTE_ITEMS = 30;
export const MAX_ITEM_TEXT = 120;

export const NOTE_FORMATS = [
  { id: 'text', label: 'Texto' },
  { id: 'items', label: 'Lista de itens' },
];
/** Como cada item aparece na tela. 'box' = quadradinho como as tarefas (✓ quando marcado). */
export const NOTE_MARKERS = [
  { id: 'box', label: 'Quadradinho' },
  { id: 'bullet', label: 'Bolinha' },
  { id: 'number', label: 'Número' },
  { id: 'none', label: 'Nada' },
];
export const NOTE_COLUMNS = [1, 2, 3];

/** Tamanho da letra: 'auto' = a maior que cabe no card; números = multiplicam o tamanho de antes. */
export const NOTE_SIZES = [
  { id: 'auto', label: 'Ajustar ao card' },
  { id: 0.85, label: 'P' },
  { id: 1, label: 'M' },
  { id: 1.3, label: 'G' },
  { id: 1.7, label: 'GG' },
  { id: 2.3, label: 'XG' },
];
/** 'layout' = a fonte escolhida em Letras do layout (texto). */
export const NOTE_FONTS = [{ id: 'layout', label: 'Igual às letras do layout' }, ...DISPLAY_FONTS.map((f) => ({ id: f.id, label: f.label }))];
/** 'layout' = um pouco mais forte que o texto do layout (o negrito de sempre do recado). */
export const NOTE_WEIGHTS = [{ id: 'layout', label: 'Padrão (destaque do layout)' }, ...FONT_WEIGHTS];
export const NOTE_ALIGNS = [
  { id: 'left', label: 'Esquerda' },
  { id: 'center', label: 'Centro' },
  { id: 'right', label: 'Direita' },
];
export const NOTE_VALIGNS = [
  { id: 'top', label: 'Em cima' },
  { id: 'center', label: 'No meio' },
  { id: 'bottom', label: 'Embaixo' },
];

/** Letra de um recado novo: a maior que cabe no card. */
export const DEFAULT_NOTE_STYLE = { font: 'layout', size: 'auto', weight: 'layout', italic: false, align: 'center', valign: 'center' };
/** Letra que reproduz o card de recado antigo (texto dentro do card): tamanho fixo, como era. */
export const LEGACY_NOTE_STYLE = { ...DEFAULT_NOTE_STYLE, size: 1 };

const pick = (list, v, fallback) => (list.some((x) => x.id === v) ? v : fallback);
// Cortes sem partir um emoji ao meio (clip).
const str = (v, max) => clip(String(v ?? '').replace(/\r\n?/g, '\n'), max);
const line = (v, max) =>
  clip(
    String(v ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
    max,
  );

export function normalizeNoteStyle(st) {
  const d = DEFAULT_NOTE_STYLE;
  const size = st?.size === 'auto' ? 'auto' : Number(st?.size);
  const weight = st?.weight === 'layout' ? 'layout' : Number(st?.weight);
  return {
    font: pick(NOTE_FONTS, st?.font, d.font),
    size: pick(NOTE_SIZES, size, d.size),
    weight: pick(NOTE_WEIGHTS, weight, d.weight),
    italic: typeof st?.italic === 'boolean' ? st.italic : d.italic,
    align: pick(NOTE_ALIGNS, st?.align, d.align),
    valign: pick(NOTE_VALIGNS, st?.valign, d.valign),
  };
}

function normalizeItem(it) {
  const text = line(it?.text, MAX_ITEM_TEXT);
  if (!text) return null;
  const done = !!it.done;
  return { id: typeof it.id === 'string' && it.id ? it.id : uid('it'), text, done, doneAt: done && typeof it.doneAt === 'string' ? it.doneAt : null };
}

/** Recado com valores válidos (dados antigos, de backup ou incompletos). null = não é um recado. */
export function normalizeNote(n) {
  if (!n || typeof n !== 'object' || typeof n.id !== 'string' || !n.id) return null;
  const seen = new Set();
  const items = (Array.isArray(n.items) ? n.items : [])
    .map(normalizeItem)
    .filter((it) => it && !seen.has(it.id) && seen.add(it.id))
    .slice(0, MAX_NOTE_ITEMS);
  return {
    ...n,
    title: line(n.title, MAX_NOTE_TITLE),
    format: pick(NOTE_FORMATS, n.format, 'text'),
    text: str(n.text, MAX_NOTE_TEXT),
    items,
    marker: pick(NOTE_MARKERS, n.marker, 'box'),
    columns: NOTE_COLUMNS.includes(Number(n.columns)) ? Number(n.columns) : 1,
    hideDone: !!n.hideDone,
    style: normalizeNoteStyle(n.style),
  };
}

export const isValidNote = (n) => normalizeNote(n) != null;

/** Nome para mostrar nas listas: o título, a primeira linha do texto ou o primeiro item. */
export function noteName(note) {
  if (!note) return 'Recado';
  if (note.title?.trim()) return note.title.trim();
  const first = String(note.text ?? '')
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean);
  const name = first ?? (note.format === 'items' ? note.items?.[0]?.text : null);
  if (!name) return 'Recado';
  return name.length > MAX_NOTE_TITLE ? `${clip(name, MAX_NOTE_TITLE - 1).trimEnd()}…` : name;
}

/** Recados para listar: os mudados por último primeiro. */
export const noteList = (notes) =>
  Object.values(notes ?? {})
    .map(normalizeNote)
    .filter(Boolean)
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? '').localeCompare(String(a.updatedAt ?? a.createdAt ?? '')));

const stamp = (note, actor, now) => ({ ...note, updatedAt: now.toISOString(), updatedBy: actor?.name ?? '' });

/** Recado novo (vazio ou com o que vier em `input`). */
export function newNote(input = {}, actor = {}, now = new Date(), id = uid('rec')) {
  const base = normalizeNote({ format: 'text', text: '', items: [], ...input, id });
  return { ...base, createdAt: now.toISOString(), createdBy: actor?.name ?? '', updatedAt: now.toISOString(), updatedBy: actor?.name ?? '' };
}

/** Grava as mudanças vindas do editor (valores limpos; carimba quem mudou). */
export function editNote(note, patch, actor = {}, now = new Date()) {
  const next = normalizeNote({ ...note, ...patch, id: note.id, style: { ...note.style, ...(patch.style ?? {}) } });
  return stamp(next, actor, now);
}

/**
 * Troca entre texto e lista. Texto com várias linhas → cada linha vira um item (lista vazia);
 * lista → texto com um item por linha (se o texto estava vazio). Nada se perde: se alguma
 * linha não cabe num item (ou são linhas demais), o texto fica como "texto acima da lista".
 */
export function switchFormat(note, format) {
  if (format === note.format || !NOTE_FORMATS.some((f) => f.id === format)) return note;
  if (format === 'items' && !note.items.length) {
    const lines = note.text
      .split('\n')
      .map((l) => line(l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, ''), Infinity))
      .filter(Boolean);
    const fits = lines.length >= 2 && lines.length <= MAX_NOTE_ITEMS && lines.every((l) => l.length <= MAX_ITEM_TEXT);
    if (fits) return { ...note, format, text: '', items: lines.map((text) => ({ id: uid('it'), text, done: false, doneAt: null })) };
  }
  if (format === 'text' && !note.text.trim() && note.items.length) {
    return { ...note, format, text: str(note.items.map((i) => i.text).join('\n'), MAX_NOTE_TEXT) };
  }
  return { ...note, format };
}

// ---------- Itens (como tarefas) ----------

export function addNoteItem(note, text) {
  const t = line(text, MAX_ITEM_TEXT);
  if (!t || note.items.length >= MAX_NOTE_ITEMS) return note;
  return { ...note, items: [...note.items, { id: uid('it'), text: t, done: false, doneAt: null }] };
}

export function editNoteItem(note, itemId, text) {
  const t = line(text, MAX_ITEM_TEXT);
  if (!t) return removeNoteItem(note, itemId);
  return { ...note, items: note.items.map((i) => (i.id === itemId ? { ...i, text: t } : i)) };
}

export function removeNoteItem(note, itemId) {
  return { ...note, items: note.items.filter((i) => i.id !== itemId) };
}

/** Sobe (-1) ou desce (+1) um item. */
export function moveNoteItem(note, itemId, delta) {
  const i = note.items.findIndex((x) => x.id === itemId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= note.items.length) return note;
  const items = [...note.items];
  [items[i], items[j]] = [items[j], items[i]];
  return { ...note, items };
}

export function setNoteItemDone(note, itemId, done, now = new Date()) {
  return { ...note, items: note.items.map((i) => (i.id === itemId ? { ...i, done: !!done, doneAt: done ? now.toISOString() : null } : i)) };
}

/** Tira os itens marcados. */
export const clearDoneItems = (note) => ({ ...note, items: note.items.filter((i) => !i.done) });

/** O que o card mostra: texto e itens (sem os marcados, se escolhido esconder). */
export function noteView(note) {
  const n = normalizeNote(note);
  if (!n) return null;
  const items = n.format === 'items' ? n.items.filter((i) => !(n.hideDone && i.done)) : [];
  return { text: n.text.trim() ? n.text.replace(/^\n+|\s+$/g, '') : '', items, isList: n.format === 'items', marker: n.marker, columns: n.columns, style: n.style };
}

// ---------- Cards ----------

/** Cards "Recado" (em todos os layouts) que mostram este recado: [{ layout, card }]. */
export function noteUses(id, layouts) {
  return Object.values(layouts ?? {}).flatMap((layout) =>
    (layout.cards ?? []).filter((c) => c.type === 'note' && c.options?.noteId === id).map((card) => ({ layout, card })),
  );
}

/** Card de recado antigo: tem o texto dentro do próprio card (sem recado ligado). */
export const isLegacyNoteCard = (c) => c?.type === 'note' && !c.options?.noteId && typeof c.options?.text === 'string';

/** Id do recado criado a partir de um card antigo: fixo, para dois aparelhos não criarem dois. */
export const legacyNoteId = (cardId) => `rec_${cardId}`;

/** Recado com o texto e a aparência de um card antigo. */
export function noteFromCard(card, actor = {}, now = new Date()) {
  const o = card.options ?? {};
  return newNote({ text: o.text ?? '', style: { ...LEGACY_NOTE_STYLE, align: o.align === 'left' ? 'left' : 'center' } }, actor, now, legacyNoteId(card.id));
}

/**
 * Leva o texto dos cards antigos para a coleção de recados e liga os cards a eles (o texto antigo
 * sai do card). Devolve só o que mudou: { notes: [recados novos], layouts: [layouts mudados] }.
 * Se outro aparelho já criou o recado (mesmo id), só liga o card.
 */
export function adoptCardNotes(layouts, notes = {}, actor = {}, now = new Date()) {
  const created = {};
  const changed = [];
  for (const layout of Object.values(layouts ?? {})) {
    if (!(layout.cards ?? []).some(isLegacyNoteCard)) continue;
    const cards = layout.cards.map((c) => {
      if (!isLegacyNoteCard(c)) return c;
      const id = legacyNoteId(c.id);
      if (!notes[id] && !created[id]) created[id] = noteFromCard(c, actor, now);
      const { text: _text, align: _align, ...rest } = c.options;
      return { ...c, options: { ...rest, noteId: id } };
    });
    changed.push({ ...layout, cards });
  }
  return { notes: Object.values(created), layouts: changed };
}

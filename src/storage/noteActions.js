// Ações dos recados (aba Tarefas → Recados). Regras em src/models/notes.js.

import { getState, persist, setState } from './store.js';
import { currentActor } from './actor.js';
import { MAX_NOTES, adoptCardNotes, editNote, newNote, noteList, setNoteItemDone } from '../models/notes.js';
import { addCardShowing, showInCard } from './cardPlacement.js';

function save(note) {
  setState((s) => ({ notes: { ...s.notes, [note.id]: note } }));
  persist([{ store: 'notes', type: 'put', value: note }]);
}

/** Recado novo (já guardado). Erro com mensagem se passou do limite. */
export function createNote(input = {}) {
  if (noteList(getState().notes).length >= MAX_NOTES) throw new Error(`Cabem até ${MAX_NOTES} recados. Apague algum para escrever outro.`);
  const note = newNote(input, currentActor());
  save(note);
  return note;
}

/** Grava o que mudou no editor (texto, itens, letra…). */
export function updateNote(id, patch) {
  const n = getState().notes[id];
  if (!n) return null;
  const next = editNote(n, patch, currentActor());
  save(next);
  return next;
}

/** Marca ou desmarca um item da lista (como uma tarefa). */
export function setNoteItem(id, itemId, done) {
  const n = getState().notes[id];
  if (!n) return;
  save(editNote(setNoteItemDone(n, itemId, done), {}, currentActor()));
}

/** Apaga o recado. Devolve o "Desfazer" (os cards continuam apontando para ele). */
export function deleteNote(id) {
  const n = getState().notes[id];
  if (!n) return () => {};
  setState((s) => {
    const notes = { ...s.notes };
    delete notes[id];
    return { notes };
  });
  persist([{ store: 'notes', type: 'delete', key: id }]);
  return () => save(n);
}

/**
 * Cards de recado antigos (texto dentro do card): o texto vira um recado desta aba, com a mesma
 * aparência, e o card passa a mostrar o recado. Só quem pode gravar; nada a fazer = não grava.
 * Devolve quantos recados foram trazidos.
 */
export function adoptLegacyNotes() {
  const s = getState();
  if (s.cloud?.readOnly || !['local', 'cloud', 'demo'].includes(s.mode)) return 0;
  const r = adoptCardNotes(s.displayLayouts, s.notes, currentActor());
  if (!r.layouts.length) return 0;
  setState((st) => ({
    notes: { ...st.notes, ...Object.fromEntries(r.notes.map((n) => [n.id, n])) },
    displayLayouts: { ...st.displayLayouts, ...Object.fromEntries(r.layouts.map((l) => [l.id, l])) },
  }));
  persist([...r.notes.map((value) => ({ store: 'notes', type: 'put', value })), ...r.layouts.map((value) => ({ store: 'displayLayouts', type: 'put', value }))]);
  return r.notes.length;
}

/** Recado num card novo, num espaço livre do layout do display. null = tela cheia. */
export const addNoteCard = (noteId) => addCardShowing('note', { noteId });

/** Recado num card que já existe (mesmo lugar e tamanho; outro card vira "Recado"). */
export const putNoteInCard = (layoutId, cardId, noteId) => showInCard(layoutId, cardId, 'note', { noteId });

// Tarefas → Recados (#/tarefas/recados): textos e listas para a tela e-ink.
// Pedido do dono (08/12/2026): escrever o recado aqui (não no editor do display), escolher a letra
// de cada recado e poder fazer o recado como lista de itens, como tarefas.
// Regras em src/models/notes.js; o card "Recado" do display mostra o recado escolhido.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ArrowDown, ArrowUp, MonitorUp, Pencil, Plus, StickyNote, Trash2 } from 'lucide-preact';
import { useStore } from '../../storage/store.js';
import { adoptLegacyNotes, addNoteCard, createNote, deleteNote, putNoteInCard, setNoteItem, updateNote } from '../../storage/noteActions.js';
import { screenLayout } from '../../storage/cardPlacement.js';
import {
  MAX_ITEM_TEXT,
  MAX_NOTE_ITEMS,
  MAX_NOTE_TEXT,
  MAX_NOTE_TITLE,
  NOTE_ALIGNS,
  NOTE_COLUMNS,
  NOTE_FONTS,
  NOTE_FORMATS,
  NOTE_MARKERS,
  NOTE_SIZES,
  NOTE_VALIGNS,
  NOTE_WEIGHTS,
  addNoteItem,
  clearDoneItems,
  moveNoteItem,
  normalizeNote,
  noteList,
  noteName,
  noteUses,
  removeNoteItem,
  setNoteItemDone,
  switchFormat,
} from '../../models/notes.js';
import { cardPixelSize, newCard, newLayout, screenBase } from '../../display/model.js';
import { DisplayRender, cardTitle } from '../../display/DisplayRender.jsx';
import { Chip, EmptyState, Modal, Segmented, confirmDialog, toast } from '../../components/ui.jsx';
import { PlaceModal } from '../display/PlaceModal.jsx';
import { navigate } from '../../utils/router.js';

const cardsLabel = (n) => (n === 1 ? '1 card' : `${n} cards`);

export function NotesPage({ tabs = null, openId = null }) {
  const s = useStore();
  const readOnly = !!s.cloud?.readOnly;
  const list = noteList(s.notes);
  const [editing, setEditing] = useState(null); // recado (ou rascunho de um novo)
  const [placing, setPlacing] = useState(null);

  // Cards de recado antigos (texto escrito dentro do card) vêm para esta aba, com a mesma aparência.
  useEffect(() => {
    const n = adoptLegacyNotes();
    if (n) toast(n === 1 ? 'O recado que estava escrito no display veio para cá' : `${n} recados que estavam escritos no display vieram para cá`);
  }, []);

  // Vindo do editor do display (?id=…): abre o recado.
  const target = openId ? s.notes?.[openId] : null;
  useEffect(() => {
    if (target && !readOnly) setEditing(normalizeNote(target));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, !!target]);

  const closeEditor = () => {
    setEditing(null);
    if (openId) navigate('/tarefas/recados', { replace: true });
  };
  const startNew = () => setEditing({ id: null });

  return (
    <div>
      <div class="page-head">
        <div class="grow">
          <h1>Recados</h1>
          <p class="sub">Avisos, lembretes e listas para a tela e-ink. Escreva aqui e ponha num card do display.</p>
        </div>
        {!readOnly && list.length > 0 && (
          <button type="button" class="btn btn-primary" onClick={startNew}>
            <Plus size={18} /> Novo recado
          </button>
        )}
      </div>
      {tabs}

      {list.length ? (
        <div class="note-grid">
          {list.map((n) => (
            <NoteItem key={n.id} note={n} layouts={s.displayLayouts} readOnly={readOnly} onEdit={() => setEditing(n)} onPlace={() => setPlacing(n)} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={StickyNote}
          title="Nenhum recado ainda"
          action={
            !readOnly && (
              <button type="button" class="btn btn-primary" onClick={startNew}>
                <Plus size={18} /> Escrever um recado
              </button>
            )
          }
        >
          Um aviso, um lembrete, a frase do dia ou uma lista com itens para marcar, como as tarefas. Depois é só pôr num card da tela e-ink.
        </EmptyState>
      )}
      {editing && <NoteEditor note={editing} onClose={closeEditor} />}
      {placing && <PlaceNote note={placing} onClose={() => setPlacing(null)} />}
    </div>
  );
}

/** Um recado na lista: o texto e, se for lista, os itens para marcar (como tarefas). */
function NoteItem({ note, layouts, readOnly, onEdit, onPlace }) {
  const uses = noteUses(note.id, layouts).length;
  const name = noteName(note);
  const isList = note.format === 'items';
  const done = isList ? note.items.filter((i) => i.done).length : 0;
  const remove = async () => {
    const ok = await confirmDialog({
      title: `Apagar "${name}"?`,
      message: uses ? `Ele está em ${cardsLabel(uses)} do display, que ficarão sem recado.` : 'O recado sai do PanelAI.',
      confirmLabel: 'Apagar recado',
      danger: true,
    });
    if (!ok) return;
    const undo = deleteNote(note.id);
    toast('Recado apagado', { action: { label: 'Desfazer', onClick: undo } });
  };
  return (
    <article class="card note-item" aria-label={name}>
      <header class="note-item-head">
        <strong class="note-item-name">{name}</strong>
        <span class="muted small">{uses ? `Em ${cardsLabel(uses)}` : 'Fora do display'}</span>
      </header>
      {note.text.trim() && <p class="note-item-text">{note.text}</p>}
      {isList &&
        (note.items.length ? (
          <ul class="note-checklist">
            {note.items.map((it) => (
              <li key={it.id} class={it.done ? 'done' : ''}>
                <label class="buy-check">
                  <input type="checkbox" checked={it.done} disabled={readOnly} aria-label={`Marcar ${it.text}`} onChange={(e) => setNoteItem(note.id, it.id, e.currentTarget.checked)} />
                  <span class="buy-name">{it.text}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p class="muted small">Lista vazia.</p>
        ))}
      {!isList && !note.text.trim() && <p class="muted small">Em branco.</p>}
      {!readOnly && (
        <div class="note-actions">
          <button type="button" class="btn btn-secondary btn-sm" onClick={onEdit}>
            <Pencil size={15} /> Editar
          </button>
          <button type="button" class="btn btn-secondary btn-sm" onClick={onPlace}>
            <MonitorUp size={15} /> Pôr no display
          </button>
          {done > 0 && (
            <button type="button" class="btn btn-ghost btn-sm" onClick={() => updateNote(note.id, clearDoneItems(note))}>
              Tirar marcados ({done})
            </button>
          )}
          <button type="button" class="icon-btn" aria-label={`Apagar ${name}`} onClick={remove}>
            <Trash2 size={16} />
          </button>
        </div>
      )}
    </article>
  );
}

/** "Pôr no display": card novo ou no lugar de um card do layout do display. */
function PlaceNote({ note, onClose }) {
  const s = useStore();
  const labelFor = (c) => cardTitle(c, (id) => s.notes?.[id]);
  return (
    <PlaceModal
      type="note"
      itemId={note.id}
      labelFor={labelFor}
      onAdd={() => addNoteCard(note.id)}
      onPut={(layoutId, cardId) => putNoteInCard(layoutId, cardId, note.id)}
      onClose={onClose}
    />
  );
}

/** Escolha entre poucas opções, em botões que quebram a linha (cabe no celular). */
function Choices({ label, options, value, onChange }) {
  return (
    <div class="field">
      <span class="label">{label}</span>
      <div class="chip-row" role="group" aria-label={label}>
        {options.map((o) => (
          <Chip key={String(o.id)} pressed={o.id === value} onClick={() => onChange(o.id)}>
            {o.label}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/** Editar (ou escrever) um recado: texto ou lista, letra e prévia de como fica na tela. */
function NoteEditor({ note, onClose }) {
  const isNew = !note.id;
  const [draft, setDraft] = useState(() => normalizeNote({ ...note, id: note.id ?? 'novo' }));
  const [item, setItem] = useState('');
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setStyle = (patch) => setDraft((d) => ({ ...d, style: { ...d.style, ...patch } }));
  const isList = draft.format === 'items';

  const save = () => {
    // O que está escrito em "Novo item" e não foi adicionado também entra.
    const d = item.trim() ? addNoteItem(draft, item) : draft;
    const { title, format, text, items, marker, columns, hideDone, style } = d;
    const fields = { title, format, text, items, marker, columns, hideDone, style };
    try {
      if (isNew) createNote(fields);
      else updateNote(note.id, fields);
      toast(isNew ? 'Recado guardado' : 'Recado atualizado');
      onClose();
    } catch (err) {
      toast(err.message, { type: 'error' });
    }
  };
  const addItem = (e) => {
    e.preventDefault();
    if (!item.trim()) return;
    if (draft.items.length >= MAX_NOTE_ITEMS) return toast(`Cabem até ${MAX_NOTE_ITEMS} itens.`);
    setDraft((d) => addNoteItem(d, item));
    setItem('');
  };

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={isNew ? 'Novo recado' : 'Editar recado'}
      footer={
        <>
          <button type="button" class="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" class="btn btn-primary" onClick={save}>
            Salvar
          </button>
        </>
      }
    >
      <div class="note-editor">
        <div class="note-editor-preview">
          <span class="label">Como fica na tela</span>
          <NotePreview note={draft} id={note.id} />
        </div>
        <div class="form-section note-editor-fields">
          <label class="field">
            <span class="label">Nome (opcional, para achar na lista)</span>
            <input class="input" value={draft.title} maxLength={MAX_NOTE_TITLE} placeholder="Ex.: Recado da semana" onInput={(e) => set({ title: e.currentTarget.value })} />
          </label>
          <Segmented options={NOTE_FORMATS} value={draft.format} onChange={(f) => setDraft((d) => switchFormat(d, f))} label="Texto ou lista de itens" block />
          <label class="field">
            <span class="label">{isList ? 'Texto acima da lista (opcional)' : 'Texto'}</span>
            <textarea
              class="input"
              rows={isList ? 2 : 5}
              maxLength={MAX_NOTE_TEXT}
              value={draft.text}
              placeholder={isList ? 'Ex.: Levar amanhã:' : 'Ex.: Bom dia! Hoje tem reunião na escola às 18h.'}
              onInput={(e) => set({ text: e.currentTarget.value })}
            />
          </label>

          {isList && (
            <div class="field">
              <span class="label">Itens</span>
              {draft.items.length > 0 && (
                <ul class="note-edit-items">
                  {draft.items.map((it, i) => (
                    <li key={it.id}>
                      <input
                        type="checkbox"
                        class="note-edit-check"
                        checked={it.done}
                        aria-label={`Marcar ${it.text}`}
                        onChange={(e) => {
                          const on = e.currentTarget.checked;
                          setDraft((d) => setNoteItemDone(d, it.id, on));
                        }}
                      />
                      <input
                        class="input"
                        value={it.text}
                        maxLength={MAX_ITEM_TEXT}
                        aria-label={`Item ${i + 1}`}
                        onInput={(e) => {
                          // Como está escrito; espaços sobrando e itens vazios saem ao salvar.
                          const v = e.currentTarget.value;
                          setDraft((d) => ({ ...d, items: d.items.map((x) => (x.id === it.id ? { ...x, text: v } : x)) }));
                        }}
                      />
                      <button type="button" class="icon-btn" aria-label={`Subir ${it.text}`} disabled={i === 0} onClick={() => setDraft((d) => moveNoteItem(d, it.id, -1))}>
                        <ArrowUp size={16} />
                      </button>
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label={`Descer ${it.text}`}
                        disabled={i === draft.items.length - 1}
                        onClick={() => setDraft((d) => moveNoteItem(d, it.id, 1))}
                      >
                        <ArrowDown size={16} />
                      </button>
                      <button type="button" class="icon-btn" aria-label={`Tirar ${it.text}`} onClick={() => setDraft((d) => removeNoteItem(d, it.id))}>
                        <Trash2 size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form class="note-add" onSubmit={addItem}>
                <input class="input" value={item} maxLength={MAX_ITEM_TEXT} placeholder="Novo item" aria-label="Novo item" onInput={(e) => setItem(e.currentTarget.value)} />
                <button type="submit" class="btn btn-secondary">
                  <Plus size={16} /> Adicionar
                </button>
              </form>
              <span class="hint">Marque aqui ou na lista de recados: na tela aparece com ✓ (ou some, se escolher abaixo).</span>
            </div>
          )}

          {isList && (
            <>
              <Choices label="Na frente de cada item" options={NOTE_MARKERS} value={draft.marker} onChange={(marker) => set({ marker })} />
              <Choices label="Colunas" options={NOTE_COLUMNS.map((n) => ({ id: n, label: String(n) }))} value={draft.columns} onChange={(columns) => set({ columns })} />
              <label class="switch">
                <input type="checkbox" checked={draft.hideDone} onChange={(e) => set({ hideDone: e.currentTarget.checked })} />
                <span>Tirar da tela os itens marcados</span>
              </label>
            </>
          )}

          <h3 class="note-editor-sub">Letra deste recado</h3>
          <label class="field">
            <span class="label">Fonte</span>
            <select class="input" value={draft.style.font} onChange={(e) => setStyle({ font: e.currentTarget.value })}>
              {NOTE_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <Choices label="Tamanho" options={NOTE_SIZES} value={draft.style.size} onChange={(size) => setStyle({ size })} />
          <label class="field">
            <span class="label">Peso (grossura)</span>
            <select class="input" value={String(draft.style.weight)} onChange={(e) => setStyle({ weight: e.currentTarget.value === 'layout' ? 'layout' : Number(e.currentTarget.value) })}>
              {NOTE_WEIGHTS.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {w.label}
                </option>
              ))}
            </select>
          </label>
          <label class="switch">
            <input type="checkbox" checked={draft.style.italic} onChange={(e) => setStyle({ italic: e.currentTarget.checked })} />
            <span>Itálico (letra inclinada)</span>
          </label>
          <Choices label="Alinhamento" options={NOTE_ALIGNS} value={draft.style.align} onChange={(align) => setStyle({ align })} />
          <Choices label="Posição no card" options={NOTE_VALIGNS} value={draft.style.valign} onChange={(valign) => setStyle({ valign })} />
          <span class="hint">"Ajustar ao card" usa a maior letra em que tudo cabe. A letra vale só para este recado; a dos outros cards fica em Letras, no editor do display.</span>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Como o recado fica na tela: o card de verdade (tamanho do card em que ele está no display, ou
 * um card médio), com as letras do layout do display. Em preto e branco, como na tela.
 */
function NotePreview({ note, id }) {
  const s = useStore();
  const box = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const on = () => setWidth(el.clientWidth);
    on();
    const ro = new ResizeObserver(on);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const screen = screenLayout(s) ?? newLayout({ name: 'Cozinha' });
  const use = (id && (noteUses(id, { [screen.id]: screen })[0] ?? noteUses(id, s.displayLayouts)[0])) || null;
  const layout = use?.layout ?? screen;
  const card = use?.card ?? { ...newCard('note'), w: Math.round(layout.grid.cols / 2), h: Math.max(2, Math.round(layout.grid.rows / 4)) };
  const size = cardPixelSize(layout, card);
  const mini = {
    ...layout,
    orientation: size.w >= size.h ? 'landscape' : 'portrait',
    screen: { w: size.w, h: size.h },
    grid: { cols: 1, rows: 1, gap: 0, padding: 0 },
    cards: [{ ...card, x: 0, y: 0, w: 1, h: 1, options: { noteId: note.id } }],
  };
  // Cabe na largura da janela; no celular, baixinha, para continuar à vista enquanto mexe na letra.
  const maxH = typeof window !== 'undefined' && window.innerWidth < 900 ? 150 : 320;
  const scale = width ? Math.min(1, width / size.w, maxH / size.h) : 0.5;
  const data = { note: (nid) => (nid === note.id ? note : null) };
  // Letra fixa grande demais para o card: avisa (na tela, o que sobra fica cortado).
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const el = box.current?.querySelector('.eink-recado');
    const content = el?.querySelector('.recado-content');
    const over = !!content && (content.scrollHeight > el.clientHeight + 1 || content.scrollWidth > content.clientWidth + 1);
    if (over !== overflow) setOverflow(over);
  }, [note, size.w, size.h, scale, overflow]);
  return (
    <div class="note-preview">
      <div class="note-preview-stage" ref={box}>
        {width > 0 && <DisplayRender layout={mini} data={data} scale={scale} base={screenBase(layout)} />}
      </div>
      {overflow && (
        <span class="note-overflow" role="status">
          Não cabe tudo no card: o que sobra fica cortado. Diminua a letra ou escolha "Ajustar ao card".
        </span>
      )}
      <span class="muted xsmall">{use ? `Tamanho do card no display (${size.w} × ${size.h})` : `Card médio (${size.w} × ${size.h}); no display, o tamanho é o do card`}</span>
    </div>
  );
}

// Estoque: o que tem em casa (comida, limpeza e higiene), só com o nome, por grupo.
// "Acabou" manda o item para a lista de compras. Regras em src/models/items.js.

import { useState } from 'preact/hooks';
import { Eraser, PackageX, Plus, Trash2 } from 'lucide-preact';
import { useStore } from '../storage/store.js';
import { emptyStockItems, itemEdit, itemRanOut, itemRemove, itemRestore, restoreItems, stockAdd } from '../storage/itemActions.js';
import { ITEM_GROUPS, itemGroupLabel, stockBoard } from '../models/items.js';
import { Modal, confirmDialog, toast } from '../components/ui.jsx';

export function StockPage() {
  const s = useStore();
  const board = stockBoard(s.items);
  const total = board.reduce((n, g) => n + g.items.length, 0);
  const [editing, setEditing] = useState(null);
  const readOnly = !!s.cloud?.readOnly;

  const empty = async () => {
    const ok = await confirmDialog({
      title: 'Zerar o estoque?',
      message: `Os ${total} itens saem do estoque. A lista de compras continua como está.`,
      confirmLabel: 'Zerar estoque',
      danger: true,
    });
    if (!ok) return;
    const before = emptyStockItems();
    toast('Estoque zerado', { action: { label: 'Desfazer', onClick: () => restoreItems(before) } });
  };

  return (
    <div>
      <div class="page-head">
        <div class="grow">
          <h1>Estoque</h1>
          <p class="sub">
            O que tem em casa. Escreva no grupo e toque em <strong>Acabou</strong> quando terminar: o item vai para a lista de compras.
          </p>
        </div>
        {total > 0 && !readOnly && (
          <button type="button" class="btn btn-secondary" onClick={empty}>
            <Eraser size={16} /> Zerar estoque
          </button>
        )}
      </div>
      <div class="stock-board">
        {board.map((g) => (
          <StockGroup key={g.id} group={g} readOnly={readOnly} onEdit={setEditing} />
        ))}
      </div>
      {editing && <ItemModal item={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function StockGroup({ group, readOnly, onEdit }) {
  const [text, setText] = useState('');
  const add = (e) => {
    e.preventDefault();
    const r = stockAdd(text, group.id);
    if (!r) return;
    setText('');
    if (r.already) toast(`${r.item.name} já está no estoque${r.item.group !== group.id ? ` (em ${itemGroupLabel(r.item.group)})` : ''}`);
  };
  return (
    <section class="card stock-col" aria-label={group.label}>
      <h2 class="stock-col-title">
        <i class="dot" style={`background:${group.color}`} /> {group.label}
        <span class="muted">{group.items.length || ''}</span>
      </h2>
      <ul class="stock-col-list">
        {group.items.map((i) => (
          <li key={i.id}>
            <button type="button" class="sc-name" disabled={readOnly} onClick={() => onEdit(i)} aria-label={`Editar ${i.name}`}>
              {i.name}
            </button>
            {!readOnly && (
              <button
                type="button"
                class="btn btn-ghost btn-sm stock-out"
                aria-label={`${i.name} acabou`}
                title="Acabou: vai para a lista de compras"
                onClick={() => {
                  itemRanOut(i.id);
                  toast(`${i.name} foi para a lista de compras`, { action: { label: 'Desfazer', onClick: () => itemRestore(i) } });
                }}
              >
                <PackageX size={15} /> Acabou
              </button>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <form class="stock-col-add" onSubmit={add}>
          <input
            class="input"
            value={text}
            maxLength={60}
            placeholder="Adicionar…"
            aria-label={`Novo item em ${group.label}`}
            onInput={(e) => setText(e.currentTarget.value)}
          />
          <button type="submit" class="icon-btn" aria-label={`Adicionar em ${group.label}`} disabled={!text.trim()}>
            <Plus size={18} />
          </button>
        </form>
      )}
    </section>
  );
}

/** Mudar o nome ou o grupo de um item, ou tirar do estoque (escrito por engano). */
export function ItemModal({ item, onClose, where = 'stock' }) {
  const [name, setName] = useState(item.name);
  const [group, setGroup] = useState(item.group);
  const save = (e) => {
    e?.preventDefault();
    if (!name.trim()) return;
    itemEdit(item.id, { name: name.replace(/\s+/g, ' ').trim().slice(0, 60), group });
    onClose();
  };
  const remove = () => {
    const before = itemRemove(item.id, where);
    toast(`${item.name} tirado ${where === 'stock' ? 'do estoque' : 'da lista'}`, { action: { label: 'Desfazer', onClick: () => itemRestore(before) } });
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={item.name}
      footer={
        <>
          <button type="button" class="btn btn-danger-ghost" onClick={remove} style="margin-right:auto">
            <Trash2 size={16} /> Tirar {where === 'stock' ? 'do estoque' : 'da lista'}
          </button>
          <button type="button" class="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" class="btn btn-primary" onClick={save}>
            Salvar
          </button>
        </>
      }
    >
      <form class="form-section" onSubmit={save}>
        <label class="field">
          <span class="label">Nome</span>
          <input class="input" value={name} maxLength={60} onInput={(e) => setName(e.currentTarget.value)} autoFocus />
        </label>
        <label class="field">
          <span class="label">Grupo</span>
          <select class="input" value={group} onChange={(e) => setGroup(e.currentTarget.value)}>
            {ITEM_GROUPS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
      </form>
    </Modal>
  );
}

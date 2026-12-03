// Compras: lista simples do que falta comprar, por grupo (os mesmos do estoque), só com o nome.
// Marcar "comprei" devolve o item ao estoque; ele fica riscado aqui até "Limpar comprados".
// Regras em src/models/items.js.

import { useState } from 'preact/hooks';
import { Copy, Eraser, MessageCircle, MoreHorizontal, Plus } from 'lucide-preact';
import { useStore } from '../storage/store.js';
import { buyAdd, clearBoughtItems, itemBought } from '../storage/itemActions.js';
import { findItemByName, itemGroups, itemGroupLabel, shoppingBoard, shoppingText, toBuyCount } from '../models/items.js';
import { Menu, toast } from '../components/ui.jsx';
import { copyText, whatsappUrl } from '../services/share.js';
import { ItemModal } from './StockPage.jsx';

export function ShoppingListPage() {
  const s = useStore();
  // Grupos criados pela casa (lidos aqui para redesenhar quando mudam).
  const groups = itemGroups(s.settings?.customCategories);
  const board = shoppingBoard(s.items, groups);
  const missing = toBuyCount(s.items);
  const bought = board.reduce((n, g) => n + g.items.filter((i) => !i.toBuy).length, 0);
  const [editing, setEditing] = useState(null);
  const readOnly = !!s.cloud?.readOnly;

  return (
    <div>
      <div class="page-head">
        <div class="grow">
          <h1>Compras</h1>
          <p class="sub">{missing ? `${missing} ${missing === 1 ? 'item' : 'itens'} para comprar` : 'Nada para comprar'}. Marque o que comprou: ele volta para o estoque.</p>
        </div>
        <div class="toolbar">
          {bought > 0 && !readOnly && (
            <button
              type="button"
              class="btn btn-secondary"
              onClick={() => {
                const n = clearBoughtItems();
                toast(`${n} ${n === 1 ? 'comprado saiu' : 'comprados saíram'} da lista`);
              }}
            >
              <Eraser size={16} /> Limpar comprados
            </button>
          )}
          <Menu
            trigger={(p) => (
              <button type="button" class="btn btn-secondary" aria-label={p.label} aria-expanded={p.open} onClick={p.toggle}>
                <MoreHorizontal size={16} /> <span class="hide-mobile">Mais</span>
              </button>
            )}
          >
            <button type="button" role="menuitem" onClick={() => window.open(whatsappUrl(shoppingText(s.items, groups)), '_blank', 'noopener')}>
              <MessageCircle size={16} /> Enviar no WhatsApp
            </button>
            <button type="button" role="menuitem" onClick={async () => toast((await copyText(shoppingText(s.items, groups))) ? 'Lista copiada' : 'Não foi possível copiar')}>
              <Copy size={16} /> Copiar texto
            </button>
          </Menu>
        </div>
      </div>

      {!readOnly && <AddToList items={s.items} groups={groups} />}

      {board.length ? (
        <div class="stock-board">
          {board.map((g) => (
            <section key={g.id} class="card stock-col" aria-label={g.label}>
              <h2 class="stock-col-title">
                <i class="dot" style={`background:${g.color}`} /> {g.label}
                <span class="muted">{g.items.filter((i) => i.toBuy).length || ''}</span>
              </h2>
              <ul class="stock-col-list buy-list">
                {g.items.map((i) => (
                  <li key={i.id} class={i.toBuy ? '' : 'bought'}>
                    <label class="buy-check">
                      <input
                        type="checkbox"
                        checked={!i.toBuy}
                        disabled={readOnly}
                        aria-label={`Comprei ${i.name}`}
                        onChange={(e) => {
                          itemBought(i.id, e.currentTarget.checked);
                          if (e.currentTarget.checked) toast(`${i.name} voltou para o estoque`);
                        }}
                      />
                      <span class="buy-name">{i.name}</span>
                    </label>
                    {!readOnly && (
                      <button type="button" class="btn btn-ghost btn-sm stock-out" aria-label={`Editar ${i.name}`} onClick={() => setEditing(i)}>
                        Editar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p class="small muted">A lista está vazia. Escreva acima ou toque em "Acabou" no estoque.</p>
      )}
      {editing && <ItemModal item={editing} groups={groups} where="buy" onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Escrever um item na lista. Se ele já existe (no estoque, por exemplo), usa o grupo dele. */
function AddToList({ items, groups }) {
  const [text, setText] = useState('');
  const [group, setGroup] = useState('outros');
  const known = findItemByName(items, text);
  const add = (e) => {
    e.preventDefault();
    const r = buyAdd(text, known?.group ?? group);
    if (!r) return;
    setText('');
    if (r.already) toast(`${r.item.name} já está na lista`);
  };
  return (
    <form class="card card-pad buy-add" onSubmit={add}>
      <label class="field grow-input">
        <span class="label">Item</span>
        <input class="input" list="itens-da-casa" value={text} maxLength={60} placeholder="Ex.: Detergente, Banana" onInput={(e) => setText(e.currentTarget.value)} />
        <datalist id="itens-da-casa">
          {Object.values(items ?? {}).map((i) => (
            <option key={i.id} value={i.name} />
          ))}
        </datalist>
      </label>
      <label class="field group-select">
        <span class="label">Grupo</span>
        {known ? (
          <input class="input" value={itemGroupLabel(known.group, groups)} disabled aria-label="Grupo" />
        ) : (
          <select class="input" value={group} onChange={(e) => setGroup(e.currentTarget.value)}>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        )}
      </label>
      <button type="submit" class="btn btn-primary" disabled={!text.trim()}>
        <Plus size={16} /> Pôr na lista
      </button>
    </form>
  );
}

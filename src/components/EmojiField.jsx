// Campo de texto com o botão "Pôr emoji" (carinha no canto do campo). O painel abre logo
// abaixo, com busca em português, abas por tipo, "Casa" (os mais úteis) e os recentes do
// aparelho. O emoji entra onde está o cursor; o painel fica aberto para pôr vários.
// Só aparecem emojis que a tela e-ink consegue desenhar (lista em src/data/emojis.json).

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Loader2, Search, Smile, X } from 'lucide-preact';
import { insertText, prepareEmojis, pushRecent, recentItems, searchEmojis } from '../utils/emoji.js';

const RECENT_KEY = 'panelai.emojis.recentes';

// A lista (~130 KB) só é baixada na primeira vez que alguém abre o painel.
let loading = null;
const loadEmojis = () =>
  (loading ??= import('../data/emojis.json')
    .then((m) => prepareEmojis(m.default ?? m))
    .catch((err) => {
      loading = null;
      throw err;
    }));

function readRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function saveRecent(list) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* sem espaço no aparelho: só não lembra */
  }
}

/**
 * Campo de texto (input ou, com `multiline`, textarea) com o botão de emoji.
 * `onValue(texto)` recebe o valor a cada mudança (digitando ou pondo emoji).
 * Com `label`, monta o campo inteiro (rótulo + campo + `children`, ex.: dica ou erro).
 * `onEmoji(texto)`: depois de pôr um emoji (para campos que só gravam ao sair do campo).
 */
export function EmojiField({ label, labelClass = 'label', children, multiline = false, value, onValue, onEmoji, maxLength, inputRef, class: cls = 'input', fieldClass = '', ...rest }) {
  const autoId = useId();
  const own = useRef(null);
  const ref = inputRef ?? own;
  const wrap = useRef(null);
  const caret = useRef(null);
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const id = rest.id ?? (label ? autoId : undefined);
  const Tag = multiline ? 'textarea' : 'input';

  // Depois de pôr um emoji, o cursor fica logo depois dele (o próximo entra em seguida).
  useLayoutEffect(() => {
    const c = caret.current;
    caret.current = null;
    if (c == null || !ref.current) return;
    try {
      ref.current.setSelectionRange(c, c);
    } catch {
      /* campo que não aceita seleção */
    }
  });

  const pick = (emoji) => {
    const el = ref.current;
    const r = insertText(value, el?.selectionStart, el?.selectionEnd, emoji, maxLength ?? Infinity);
    if (!r) {
      setFull(true);
      return false;
    }
    setFull(false);
    caret.current = r.caret;
    onValue(r.value);
    onEmoji?.(r.value);
    return true;
  };
  const close = () => {
    setOpen(false);
    setFull(false);
  };

  const field = (
    <div class={`emoji-field ${multiline ? 'multi' : ''}`} ref={wrap}>
      <Tag ref={ref} class={cls} value={value} maxLength={maxLength} onInput={(e) => onValue(e.currentTarget.value)} {...rest} id={id} />
      <button
        type="button"
        class="emoji-btn"
        aria-label="Pôr emoji"
        title="Pôr emoji"
        aria-expanded={open ? 'true' : 'false'}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Smile size={19} />
      </button>
      {open && <EmojiPanel anchor={wrap} onPick={pick} full={full} onClose={close} />}
    </div>
  );
  if (!label) return field;
  return (
    <div class={`field ${fieldClass}`}>
      <label class={labelClass} for={id}>
        {label}
      </label>
      {field}
      {children}
    </div>
  );
}

function EmojiPanel({ anchor, onPick, onClose, full }) {
  const panel = useRef(null);
  const [groups, setGroups] = useState(null);
  const [failed, setFailed] = useState(false);
  // Os recentes da abertura: tocar num emoji não reordena a aba enquanto ela está aberta.
  const [shownRecent] = useState(readRecent);
  const recent = useRef(shownRecent);
  const [tab, setTab] = useState(shownRecent.length ? 'recentes' : 'casa');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let alive = true;
    loadEmojis()
      .then((g) => alive && setGroups(g))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  // Fecha ao tocar fora do campo ou com Esc (sem fechar a janela em volta).
  useEffect(() => {
    const onDoc = (e) => {
      if (!anchor.current?.contains(e.target)) onClose();
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDoc);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [anchor, onClose]);

  // Numa janela (Modal) só o corpo rola, e ele tem a altura do que está nele: o painel, por cima dos
  // campos, ficaria cortado numa janela curta (ex.: "Nome do grupo"). Enquanto ele está aberto, o corpo
  // ganha espaço embaixo do tamanho que falta, cresce e mostra o campo e o painel inteiros.
  const room = useRef(null);
  const makeRoom = () => {
    const el = panel.current;
    const body = el?.closest('.dialog-body');
    if (!body) return;
    if (!room.current) room.current = { body, pad: body.style.paddingBottom };
    body.style.paddingBottom = room.current.pad;
    const base = parseFloat(getComputedStyle(body).paddingBottom) || 0;
    const flow = Math.max(...[...body.children].map((c) => c.getBoundingClientRect().bottom));
    const need = el.getBoundingClientRect().bottom + 12 - flow;
    if (need > base) body.style.paddingBottom = `${Math.ceil(need)}px`;
  };
  // Ao fechar, a janela volta ao tamanho normal na hora (o useEffect limparia só depois de desenhar).
  useLayoutEffect(
    () => () => {
      if (room.current) room.current.body.style.paddingBottom = room.current.pad;
    },
    [],
  );

  // Cabe na tela: alinhado à direita do campo, sem sair pelas beiradas.
  useLayoutEffect(() => {
    const box = anchor.current;
    const el = panel.current;
    if (!box || !el) return;
    const r = box.getBoundingClientRect();
    const width = Math.min(360, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.right - width, window.innerWidth - 8 - width));
    el.style.width = `${width}px`;
    el.style.left = `${left - r.left}px`;
    makeRoom();
    el.scrollIntoView?.({ block: 'nearest' });
  }, [anchor]);

  // Depois que a lista chega (ou aparece o aviso de que não cabe mais) o painel cresce: abre mais
  // espaço e rola de novo para ele aparecer inteiro.
  useLayoutEffect(() => {
    if (!groups) return;
    makeRoom();
    panel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [groups, full]);

  const choose = (e) => {
    if (!onPick(e)) return;
    recent.current = pushRecent(recent.current, e);
    saveRecent(recent.current);
  };

  const searching = query.trim().length > 0;
  let items = [];
  let title = '';
  if (groups) {
    if (searching) {
      items = searchEmojis(groups, query);
      title = `Emojis com "${query.trim()}"`;
    } else if (tab === 'recentes') {
      items = recentItems(groups, shownRecent);
      title = 'Usados por último';
    } else {
      const g = groups.find((x) => x.id === tab) ?? groups[0];
      items = g.items;
      title = g.label;
    }
  }
  const tabs = groups ? [...(shownRecent.length ? [{ id: 'recentes', label: 'Usados por último', icon: '🕘' }] : []), ...groups] : [];

  return (
    <div class="emoji-panel" ref={panel} role="dialog" aria-label="Emojis">
      <div class="emoji-head">
        <label class="emoji-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" class="input" value={query} placeholder="Buscar: bolo, sol, coração" aria-label="Buscar emoji" onInput={(e) => setQuery(e.currentTarget.value)}
            onKeyDown={(e) => {
              // Enter na busca não envia o formulário em volta.
              if (e.key === 'Enter') e.preventDefault();
            }}
          />
        </label>
        <button type="button" class="icon-btn" aria-label="Fechar emojis" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {groups && (
        <div class={`emoji-tabs ${searching ? 'off' : ''}`} role="group" aria-label="Tipos de emoji">
          {tabs.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-label={g.label}
              title={g.label}
              aria-pressed={!searching && tab === g.id ? 'true' : 'false'}
              onClick={() => {
                setQuery('');
                setTab(g.id);
              }}
            >
              {g.icon}
            </button>
          ))}
        </div>
      )}
      {failed ? (
        <p class="emoji-note">Não foi possível abrir os emojis. Feche e tente de novo.</p>
      ) : !groups ? (
        <p class="emoji-note">
          <Loader2 size={16} class="spin" /> Abrindo os emojis…
        </p>
      ) : items.length ? (
        <div class="emoji-grid" role="group" aria-label={title}>
          {items.map((it) => (
            <button key={it.e} type="button" class="emoji-cell" aria-label={it.label} title={it.label} onClick={() => choose(it.e)}>
              {it.e}
            </button>
          ))}
        </div>
      ) : (
        <p class="emoji-note">{searching ? `Nenhum emoji com "${query.trim()}".` : 'Nenhum emoji aqui ainda.'}</p>
      )}
      {full && (
        <p class="emoji-note emoji-full" role="status">
          Não cabe mais nada neste campo.
        </p>
      )}
    </div>
  );
}

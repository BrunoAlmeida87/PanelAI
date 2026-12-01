// Arrastar e soltar que funciona com mouse e com o dedo (celular e tablet).
//
// O "arrastar" nativo do navegador não funciona no toque do Android, então aqui
// é feito com eventos de ponteiro:
// - mouse: arrasta depois de mover uns pixels com o botão apertado;
// - dedo: segura o item ~0,4 s (vibra, se o aparelho deixar) e então arrasta;
//   mexer o dedo antes disso continua rolando a página normalmente.
// Lugares que aceitam o item têm o atributo `data-drop="<chave>"`; ao soltar,
// `onDrop(dado, chave)` é chamado. Esc cancela. Perto da borda da tela, a página rola.

import { useEffect, useRef, useState } from 'preact/hooks';

const HOLD_MS = 400; // segurar o dedo para começar a arrastar
const MOUSE_SLOP = 6; // px que o mouse anda antes de virar arrastar
const TOUCH_SLOP = 10; // px que o dedo pode tremer enquanto segura
const EDGE = 70; // px da borda da tela em que a página rola sozinha

/** Chave do lugar sob o ponto (x, y), ou null. */
function dropKeyAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest?.('[data-drop]');
  return el ? el.getAttribute('data-drop') : null;
}

/**
 * @param {{ onDrop: (data: any, key: string) => void, canDrop?: (data: any, key: string) => boolean }} opts
 * @returns {{ dragging: any, over: string|null, dragProps: (data: any, label: string) => object }}
 */
export function useDragDrop({ onDrop, canDrop = () => true }) {
  const cb = useRef({ onDrop, canDrop });
  cb.current = { onDrop, canDrop };
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
  const g = useRef(null); // gesto em andamento

  const finish = (drop) => {
    const s = g.current;
    if (!s) return;
    g.current = null;
    clearTimeout(s.timer);
    cancelAnimationFrame(s.raf);
    s.cleanup();
    s.ghost?.remove();
    document.documentElement.classList.remove('is-dragging');
    if (s.active) {
      // O clique que o navegador manda depois de soltar não pode abrir o item.
      const stop = (e) => {
        e.stopPropagation();
        e.preventDefault();
      };
      window.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
      setDragging(null);
      setOver(null);
      if (drop && s.over && cb.current.canDrop(s.data, s.over)) cb.current.onDrop(s.data, s.over);
    }
  };

  // Saiu da tela no meio do gesto: limpa tudo.
  useEffect(() => () => finish(false), []);

  const activate = () => {
    const s = g.current;
    if (!s || s.active) return;
    s.active = true;
    navigator.vibrate?.(15);
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.textContent = s.label;
    ghost.setAttribute('aria-hidden', 'true');
    document.body.appendChild(ghost);
    s.ghost = ghost;
    document.documentElement.classList.add('is-dragging');
    window.getSelection?.()?.removeAllRanges?.();
    setDragging(s.data);
    move(s.x, s.y);
    const tick = () => {
      const st = g.current;
      if (!st) return;
      const h = window.innerHeight;
      const dy = st.y < EDGE ? -Math.ceil((EDGE - st.y) / 6) : st.y > h - EDGE ? Math.ceil((st.y - (h - EDGE)) / 6) : 0;
      if (dy) {
        window.scrollBy(0, dy);
        updateOver();
      }
      st.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
  };

  const updateOver = () => {
    const s = g.current;
    if (!s?.active) return;
    let key = dropKeyAt(s.x, s.y);
    if (key && !cb.current.canDrop(s.data, key)) key = null;
    if (key !== s.over) {
      s.over = key;
      setOver(key);
    }
  };

  const move = (x, y) => {
    const s = g.current;
    s.x = x;
    s.y = y;
    if (s.ghost) s.ghost.style.transform = `translate(${x + 12}px, ${y + 8}px)`;
    updateOver();
  };

  const start = (e, data, label) => {
    if (g.current || (e.pointerType === 'mouse' && e.button !== 0) || !e.isPrimary) return;
    const touch = e.pointerType !== 'mouse';
    const s = { data, label, active: false, over: null, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, id: e.pointerId, touch };
    const onMove = (ev) => {
      if (ev.pointerId !== s.id) return;
      if (!s.active) {
        const d = Math.hypot(ev.clientX - s.x0, ev.clientY - s.y0);
        if (touch && d > TOUCH_SLOP) return finish(false); // está rolando a página
        if (!touch && d > MOUSE_SLOP) {
          s.x = ev.clientX;
          s.y = ev.clientY;
          activate();
        }
        return;
      }
      ev.preventDefault();
      move(ev.clientX, ev.clientY);
    };
    const onUp = (ev) => ev.pointerId === s.id && finish(true);
    const onCancel = (ev) => ev.pointerId === s.id && finish(false);
    const onKey = (ev) => ev.key === 'Escape' && finish(false);
    // Enquanto arrasta com o dedo, a página não pode rolar nem abrir o menu de toque longo.
    const onTouchMove = (ev) => s.active && ev.cancelable && ev.preventDefault();
    const onContext = (ev) => ev.preventDefault();
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('contextmenu', onContext);
    s.cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('contextmenu', onContext);
    };
    if (touch) s.timer = setTimeout(activate, HOLD_MS);
    g.current = s;
  };

  const dragProps = (data, label) => ({
    onPointerDown: (e) => start(e, data, label),
    // Ouvinte no próprio item (não passivo): é o que garante, no Chrome do celular,
    // que a página para de rolar quando o arrastar começa.
    onTouchMove: (e) => g.current?.active && e.cancelable && e.preventDefault(),
    'data-draggable': '',
  });

  return { dragging, over, dragProps };
}

// Card "Recado" na tela e-ink: texto ou lista de itens com a letra do próprio recado
// (aba Tarefas → Recados; regras em src/models/notes.js). Também é a prévia da aba Recados.

import { useLayoutEffect, useRef } from 'preact/hooks';
import { displayFont } from './model.js';
import { noteView } from '../models/notes.js';
import { monoEmoji } from '../utils/emoji.js';

/** Tamanho do recado antigo ("M"): 1,15 do texto do card. */
const BASE_EM = 1.15;

/**
 * "Ajustar ao card": a maior letra em que tudo cabe no card, sem quebrar palavras no meio.
 * Mede no tamanho real (clientWidth/Height ignoram a escala do editor) e grava direto no
 * elemento, sem redesenhar a página.
 */
function fitText(box, inner) {
  const W = inner.clientWidth;
  const H = box.clientHeight;
  if (!W || !H) return;
  const fits = (px) => {
    box.style.fontSize = `${px}px`;
    return inner.scrollHeight <= H + 0.5 && inner.scrollWidth <= W + 0.5;
  };
  let lo = 6;
  let hi = Math.max(lo, Math.min(H, 600));
  if (fits(hi)) return;
  for (let i = 0; i < 16 && hi - lo > 0.25; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  box.style.fontSize = `${Math.floor(lo * 4) / 4}px`;
}

function weightOf(style) {
  if (style.weight === 'layout') return 'min(900, calc(var(--text-weight) + 250))';
  if (style.font === 'layout') return String(style.weight);
  const f = displayFont(style.font);
  return String(Math.max(f.min, Math.min(f.max, style.weight)));
}

export function NoteBody({ note }) {
  const box = useRef(null);
  const inner = useRef(null);
  const v = noteView(note);
  const st = v?.style;
  const auto = st?.size === 'auto';
  // Refaz o ajuste quando muda o que aparece ou a letra.
  const key = v ? JSON.stringify([v.text, v.items.map((i) => [i.text, i.done]), v.marker, v.columns, v.isList, st]) : '';
  useLayoutEffect(() => {
    const el = box.current;
    const content = inner.current;
    if (!auto || !el || !content) return undefined;
    let alive = true;
    const fit = () => alive && fitText(el, content);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    // As letras embutidas podem chegar depois do primeiro desenho: ajusta de novo.
    const fonts = document.fonts;
    fonts?.addEventListener?.('loadingdone', fit);
    fonts?.ready?.then(fit);
    return () => {
      alive = false;
      ro.disconnect();
      fonts?.removeEventListener?.('loadingdone', fit);
    };
  }, [auto, key]);
  if (!v) return null;
  const style = {
    fontFamily: st.font === 'layout' ? undefined : displayFont(st.font).css,
    fontWeight: weightOf(st),
    fontStyle: st.italic ? 'italic' : undefined,
    textAlign: st.align,
    // Tamanho fixo aqui; no "ajustar ao card", quem põe o tamanho é o fitText.
    fontSize: auto ? undefined : `${BASE_EM * st.size}em`,
  };
  const empty = !v.text && !v.items.length;
  const rows = Math.ceil(v.items.length / v.columns);
  return (
    <div ref={box} class={`eink-recado v-${st.valign} a-${st.align} ${auto ? 'auto' : ''}`} style={style}>
      <div ref={inner} class="recado-content">
        {/* Emojis sem o pedido de cor já aqui: o "ajustar ao card" mede com o desenho certo. */}
        {v.text && <p class="recado-text">{monoEmoji(v.text)}</p>}
        {v.items.length > 0 && (
          <ul
            class={`recado-items m-${v.marker} ${v.columns > 1 ? 'cols' : ''}`}
            style={v.columns > 1 ? { gridTemplateColumns: `repeat(${v.columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, auto)` } : undefined}
          >
            {v.items.map((it, i) => (
              <li key={it.id} class={it.done ? 'done' : ''}>
                {v.marker === 'box' && <span class={`eink-box ${it.done ? 'on' : ''}`} aria-hidden="true" />}
                {v.marker === 'bullet' && (
                  <span class="recado-mark" aria-hidden="true">
                    •
                  </span>
                )}
                {v.marker === 'number' && <span class="recado-mark">{i + 1}.</span>}
                <span class="recado-item-text">{monoEmoji(it.text)}</span>
              </li>
            ))}
          </ul>
        )}
        {empty && <p class="recado-text recado-empty">{v.isList ? 'Lista vazia' : 'Recado em branco'}</p>}
      </div>
    </div>
  );
}

/** Card "Recado": o recado escolhido; card antigo (texto dentro do card) aparece como antes. */
export function NoteCard({ o, data }) {
  if (!o.noteId) {
    if (typeof o.text === 'string') return <p class="eink-note" style={{ textAlign: o.align ?? 'center' }}>{o.text}</p>;
    return <p class="eink-empty">Escolha o recado nas opções do card (ou escreva um em Tarefas → Recados).</p>;
  }
  const note = data.note?.(o.noteId);
  if (!note) return <p class="eink-empty">Recado apagado. Escolha outro nas opções do card.</p>;
  return <NoteBody note={note} />;
}

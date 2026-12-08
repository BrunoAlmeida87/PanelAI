// "Pôr no display" (Display → Imagens e Tarefas → Recados): a pessoa escolhe ONDE o conteúdo
// aparece no layout do display — num card novo (num espaço livre) ou no lugar de um card que já
// está lá (mesmo lugar e tamanho). Depois abre o editor, onde o card se move e muda de tamanho
// como os outros.

import { Plus } from 'lucide-preact';
import { useStore } from '../../storage/store.js';
import { screenLayout } from '../../storage/cardPlacement.js';
import { hasRoomFor, screenSize } from '../../display/model.js';
import { cardTitle } from '../../display/DisplayRender.jsx';
import { Modal, toast } from '../../components/ui.jsx';
import { navigate } from '../../utils/router.js';

/** Palavras de cada tipo de conteúdo (o resto da janela é igual). */
export const PLACE_WORDS = {
  photo: {
    title: 'Onde mostrar a imagem?',
    the: 'a imagem',
    this: 'esta imagem',
    card: 'Imagem',
    swapped: 'Imagem trocada no card',
    became: 'virou a imagem',
    after: 'Depois, no editor, você move o card e muda o tamanho: a imagem se ajusta sozinha.',
  },
  note: {
    title: 'Onde mostrar o recado?',
    the: 'o recado',
    this: 'este recado',
    card: 'Recado',
    swapped: 'Recado trocado no card',
    became: 'virou o recado',
    after: 'Depois, no editor, você move o card e muda o tamanho. Com a letra em "Ajustar ao card", o texto acompanha.',
  },
};

/**
 * @param type     tipo do card ('photo' | 'note')
 * @param itemId   id do conteúdo (imagem ou recado)
 * @param labelFor (card) → nome do card no mapa
 * @param onAdd    () → id do layout (card novo) ou null
 * @param onPut    (layoutId, cardId) → id do layout
 */
export function PlaceModal({ type, itemId, labelFor, onAdd, onPut, onClose }) {
  const s = useStore();
  const words = PLACE_WORDS[type];
  const layout = screenLayout(s);
  const cards = layout?.cards ?? [];
  const room = !layout || hasRoomFor(cards, layout.grid, type);
  const optionKey = type === 'photo' ? 'photoId' : 'noteId';
  const done = (layoutId, msg) => {
    onClose();
    if (!layoutId) return;
    toast(msg);
    navigate(`/display?id=${layoutId}`);
  };
  const label = (c) => (c.type === type && c.options?.[optionKey] === itemId ? `${words.card} (${type === 'photo' ? 'esta' : 'este'})` : labelFor(c));
  return (
    <Modal open onClose={onClose} title={words.title} subtitle={layout ? `Layout do display: ${layout.name}` : undefined}>
      <div class="form-section">
        {room ? (
          <button type="button" class="btn btn-secondary" onClick={() => done(onAdd(), `Card "${words.card}" colocado. Mova e mude o tamanho no editor.`)}>
            <Plus size={16} /> Card novo num espaço livre
          </button>
        ) : (
          <p class="muted small" style="margin:0">
            A tela está cheia. Toque num card para mostrar {words.the} no lugar dele.
          </p>
        )}
        {cards.length > 0 && (
          <>
            {room && (
              <p class="muted small" style="margin:0">
                Ou toque num card para mostrar {words.the} no lugar dele (mesmo lugar e tamanho):
              </p>
            )}
            <div class="place-map" style={`aspect-ratio:${screenSize(layout).w} / ${screenSize(layout).h}`}>
              {cards.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  class={c.type === type ? 'is-same' : ''}
                  style={`left:${(c.x / layout.grid.cols) * 100}%;top:${(c.y / layout.grid.rows) * 100}%;width:${(c.w / layout.grid.cols) * 100}%;height:${(c.h / layout.grid.rows) * 100}%`}
                  aria-label={c.type === type ? `Mostrar no card ${label(c)}` : `Trocar ${cardTitle(c)} por ${words.this}`}
                  onClick={() => done(onPut(layout.id, c.id), c.type === type ? words.swapped : `"${cardTitle(c)}" ${words.became}, no mesmo lugar e tamanho`)}
                >
                  <span>{label(c)}</span>
                </button>
              ))}
            </div>
            <p class="muted small" style="margin:0">
              {words.after}
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}

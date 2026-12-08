// "Pôr no display" (abas Display → Imagens e Tarefas → Recados): pôr um conteúdo guardado à parte
// (imagem, recado) num card do layout que está no display.

import { getState } from './store.js';
import { createLayout, saveLayout } from './displayActions.js';
import { changeCardType, hasRoomFor, placeNewCard } from '../display/model.js';

/** Layout que está no display. */
export function screenLayout(s = getState()) {
  return s.displayLayouts[s.settings.displayLayoutId] ?? Object.values(s.displayLayouts)[0] ?? null;
}

/**
 * Card novo do tipo `type`, num espaço livre do layout do display (tamanho padrão do card;
 * depois a pessoa move e muda o tamanho no editor), com estas opções. Devolve o id do layout,
 * ou null se a tela está cheia.
 */
export function addCardShowing(type, options) {
  // Sem layout nenhum: cria um vazio (o padrão já vem cheio de cards e não teria espaço).
  const layout = screenLayout() ?? { ...createLayout({ name: 'Cozinha' }), cards: [] };
  if (!hasRoomFor(layout.cards, layout.grid, type)) return null;
  const card = placeNewCard(layout.cards, layout.grid, type);
  saveLayout({ ...layout, cards: [...layout.cards, { ...card, options: { ...card.options, ...options } }] });
  return layout.id;
}

/**
 * Mostra o conteúdo num card que já existe, no mesmo lugar e tamanho. Card do mesmo tipo só troca
 * o conteúdo (mantém as outras opções); outro card vira desse tipo (mantém borda e fundo).
 * Devolve o id do layout.
 */
export function showInCard(layoutId, cardId, type, options) {
  const layout = getState().displayLayouts[layoutId];
  if (!layout?.cards?.some((c) => c.id === cardId)) return null;
  const cards = layout.cards.map((c) => {
    if (c.id !== cardId) return c;
    const card = c.type === type ? c : changeCardType(c, type);
    return { ...card, options: { ...card.options, ...options } };
  });
  saveLayout({ ...layout, cards });
  return layout.id;
}

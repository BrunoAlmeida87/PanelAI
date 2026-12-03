// Ações das imagens do display (aba Display → Imagens). Regras em src/display/photo.js.

import { getState, persist, setState } from './store.js';
import { currentActor } from './actor.js';
import { MAX_PHOTOS, cleanPhotoName, photoList } from '../display/photo.js';
import { preparePhoto } from '../display/photoCanvas.js';
import { uid } from '../utils/id.js';
import { createLayout, saveLayout } from './displayActions.js';
import { changeCardType, hasRoomFor, placeNewCard } from '../display/model.js';

function save(photo) {
  setState((s) => ({ photos: { ...s.photos, [photo.id]: photo } }));
  persist([{ store: 'photos', type: 'put', value: photo }]);
}

/** Envia uma imagem (arquivo do celular/computador). Devolve a foto guardada; erro com mensagem. */
export async function addPhoto(file) {
  if (photoList(getState().photos).length >= MAX_PHOTOS) throw new Error(`Cabem até ${MAX_PHOTOS} imagens. Apague alguma para enviar outra.`);
  const { image, w, h } = await preparePhoto(file);
  const now = new Date().toISOString();
  const actor = currentActor().name ?? '';
  const photo = { id: uid('foto'), name: cleanPhotoName(file.name), image, w, h, createdAt: now, createdBy: actor, updatedAt: now, updatedBy: actor };
  save(photo);
  return photo;
}

export function renamePhoto(id, name) {
  const p = getState().photos[id];
  if (!p) return;
  save({ ...p, name: cleanPhotoName(name), updatedAt: new Date().toISOString(), updatedBy: currentActor().name ?? '' });
}

/** Cards "Imagem" (em todos os layouts) que mostram esta foto: [{ layout, card }]. */
export function photoUses(id, layouts = getState().displayLayouts) {
  return Object.values(layouts ?? {}).flatMap((layout) =>
    (layout.cards ?? []).filter((c) => c.type === 'photo' && c.options?.photoId === id).map((card) => ({ layout, card })),
  );
}

/** Apaga a imagem. Devolve o "Desfazer" (volta a imagem; os cards continuam apontando para ela). */
export function deletePhoto(id) {
  const p = getState().photos[id];
  if (!p) return () => {};
  setState((s) => {
    const photos = { ...s.photos };
    delete photos[id];
    return { photos };
  });
  persist([{ store: 'photos', type: 'delete', key: id }]);
  return () => save(p);
}

/** Layout que está no display (o que a aba Imagens usa para "Pôr no display"). */
export function screenLayout(s = getState()) {
  return s.displayLayouts[s.settings.displayLayoutId] ?? Object.values(s.displayLayouts)[0] ?? null;
}

/**
 * Põe a imagem num card novo, num espaço livre do layout do display (tamanho padrão do card;
 * depois a pessoa move e muda o tamanho no editor). Devolve o id do layout, ou null se a tela
 * está cheia.
 */
export function addPhotoCard(photoId) {
  // Sem layout nenhum: cria um vazio (o padrão já vem cheio de cards e não teria espaço).
  const layout = screenLayout() ?? { ...createLayout({ name: 'Cozinha' }), cards: [] };
  if (!hasRoomFor(layout.cards, layout.grid, 'photo')) return null;
  const card = placeNewCard(layout.cards, layout.grid, 'photo');
  saveLayout({ ...layout, cards: [...layout.cards, { ...card, options: { ...card.options, photoId } }] });
  return layout.id;
}

/**
 * Mostra a imagem num card que já existe, no mesmo lugar e tamanho. Card "Imagem" só troca a
 * foto (mantém as opções); outro card vira "Imagem" (mantém borda e fundo). Devolve o id do layout.
 */
export function putPhotoInCard(layoutId, cardId, photoId) {
  const layout = getState().displayLayouts[layoutId];
  if (!layout?.cards?.some((c) => c.id === cardId)) return null;
  const cards = layout.cards.map((c) => {
    if (c.id !== cardId) return c;
    const card = c.type === 'photo' ? c : changeCardType(c, 'photo');
    return { ...card, options: { ...card.options, photoId } };
  });
  saveLayout({ ...layout, cards });
  return layout.id;
}

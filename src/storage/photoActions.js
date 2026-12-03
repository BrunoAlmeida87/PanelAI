// Ações das imagens do display (aba Display → Imagens). Regras em src/display/photo.js.

import { getState, persist, setState } from './store.js';
import { currentActor } from './actor.js';
import { MAX_PHOTOS, cleanPhotoName, photoList } from '../display/photo.js';
import { preparePhoto } from '../display/photoCanvas.js';
import { uid } from '../utils/id.js';
import { createLayout, saveLayout } from './displayActions.js';
import { hasRoomFor, newCard, placeNewCard } from '../display/model.js';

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

/**
 * Põe a imagem num card novo do layout que está no display. Devolve false se a tela está
 * cheia (aí a pessoa troca um card pelo editor).
 */
export function addPhotoCard(photoId) {
  const s = getState();
  const layout = s.displayLayouts[s.settings.displayLayoutId] ?? Object.values(s.displayLayouts)[0] ?? createLayout({ name: 'Cozinha' });
  if (!hasRoomFor(layout.cards, layout.grid, 'photo')) return false;
  const card = placeNewCard(layout.cards, layout.grid, 'photo');
  saveLayout({ ...layout, cards: [...layout.cards, { ...card, options: { ...card.options, photoId } }] });
  return true;
}

/**
 * Layout novo só com a imagem, ocupando a tela inteira (sem borda). Não vira o do display
 * sozinho: a pessoa escolhe no editor (ou põe num botão do aparelho). Devolve o id.
 */
export function createPhotoLayout(photoId) {
  const photo = getState().photos[photoId];
  const layout = createLayout({ name: photo?.name ?? 'Imagem' });
  const card = newCard('photo', { x: 0, y: 0, w: layout.grid.cols, h: layout.grid.rows });
  saveLayout({ ...layout, cards: [{ ...card, border: 'none', options: { ...card.options, photoId } }] });
  return layout.id;
}

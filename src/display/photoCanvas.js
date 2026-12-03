// Parte das imagens que precisa do navegador (canvas). As regras ficam em photo.js.

import { useEffect, useState } from 'preact/hooks';
import { MAX_PHOTO_CHARS, fitRect, photoToEink, storedSize, toGray } from './photo.js';

/**
 * Prepara a foto enviada para guardar: gira conforme a câmera (EXIF), diminui para no máximo
 * PHOTO_MAX_SIDE, passa para tons de cinza e comprime em JPEG. Devolve { image, w, h }.
 */
export async function preparePhoto(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Escolha um arquivo de imagem (JPG, PNG, WEBP…).');
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Não foi possível abrir esta imagem. Tente uma foto JPG ou PNG.');
  }
  const { w, h } = storedSize(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  // Tons de cinza (a cor não vai para a tela; guardar sem ela deixa o registro menor).
  const img = ctx.getImageData(0, 0, w, h);
  const gray = toGray(img.data);
  for (let i = 0; i < gray.length; i++) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = gray[i];
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  for (const q of [0.85, 0.75, 0.6, 0.45]) {
    const image = canvas.toDataURL('image/jpeg', q);
    if (image.length <= MAX_PHOTO_CHARS) return { image, w, h };
  }
  throw new Error('Imagem detalhada demais para guardar. Tente outra foto.');
}

const loaded = new Map();
/** Carrega (uma vez) a imagem guardada. */
export function loadImage(src) {
  if (!loaded.has(src)) {
    const p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Imagem com defeito'));
      img.src = src;
    });
    p.catch(() => loaded.delete(src));
    loaded.set(src, p);
    if (loaded.size > 40) loaded.delete(loaded.keys().next().value);
  }
  return loaded.get(src);
}

/** Desenha a foto em preto e branco puro num canvas de w × h pontos. */
export async function drawEink(canvas, src, w, h, { fit = 'cover', style = 'dither', light = 0, contrast = 0 } = {}) {
  const img = await loadImage(src);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  const r = fitRect(img.naturalWidth, img.naturalHeight, w, h, fit);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
  const data = ctx.getImageData(0, 0, w, h);
  data.data.set(photoToEink(data.data, w, h, { style, light, contrast }));
  ctx.putImageData(data, 0, 0);
}

// ---------- "Já desenhou?" (para o gerador não fotografar a tela antes) ----------
const drawn = new Set();
const listeners = new Set();
export function markDrawn(cardId, ok = true) {
  if (ok) drawn.add(cardId);
  else drawn.delete(cardId);
  for (const l of listeners) l();
}

/** true quando todos os cards de imagem da lista já desenharam (ou depois de 15 s). */
export function usePhotosDrawn(cardIds) {
  const key = cardIds.join(',');
  const check = () => cardIds.every((id) => drawn.has(id));
  // Começa "não pronto": um card com o mesmo id pode ter sido desenhado antes em outra tela
  // (ex.: o editor), e essa marca antiga não vale para esta.
  const [ready, setReady] = useState(() => !cardIds.length);
  useEffect(() => {
    if (!cardIds.length) return setReady(true);
    const on = () => setReady(check());
    listeners.add(on);
    on();
    const t = setTimeout(() => setReady(true), 15_000);
    return () => {
      listeners.delete(on);
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return ready;
}

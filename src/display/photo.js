// Imagens da casa no display e-ink: regras puras (testadas em tests/unit/photo.test.js).
//
// Como funciona:
//  1. Na aba Display → Imagens a pessoa envia uma foto (colorida). O navegador diminui para no
//     máximo PHOTO_MAX_SIDE pixels, passa para tons de cinza e guarda como JPEG (coleção `photos`:
//     { id, name, image: 'data:image/jpeg;base64,…', w, h, createdAt, createdBy }). Assim cada foto
//     fica bem abaixo do limite de ~1 MB por registro do Firestore e as regras não mudam.
//  2. O card "Imagem" desenha a foto no tamanho exato do card e converte para PRETO E BRANCO PURO
//     (cada ponto é 0 ou 255). A tela só tem preto e branco: para parecer cinza, usa pontilhado
//     (dithering), como num jornal. Como o desenho já sai em preto e branco, o gerador da imagem no
//     GitHub (que corta em um limiar) não estraga o pontilhado.

export const PHOTO_MAX_SIDE = 1000;
export const MAX_PHOTOS = 30;
export const MAX_PHOTO_NAME = 40;
/** Tamanho máximo do texto da imagem guardada (o Firestore aceita ~1 MB por registro). */
export const MAX_PHOTO_CHARS = 600_000;

/** Como transformar em preto e branco. */
export const PHOTO_STYLES = [
  { id: 'dither', label: 'Pontilhado (fotos)' },
  { id: 'atkinson', label: 'Pontilhado forte (mais contraste)' },
  { id: 'threshold', label: 'Só preto e branco (desenhos, textos)' },
];
export const PHOTO_FITS = [
  { id: 'cover', label: 'Preencher o card (corta as sobras)' },
  { id: 'contain', label: 'Imagem inteira (sobra espaço em branco)' },
];

/** Nome limpo; vazio = "Imagem". */
export function cleanPhotoName(name) {
  const t = String(name ?? '')
    .replace(/\.[a-z0-9]{2,5}$/i, '') // tira a extensão do arquivo (foto.jpg → foto)
    .replace(/[_\s]+/g, ' ')
    .trim()
    .slice(0, MAX_PHOTO_NAME);
  return t || 'Imagem';
}

/** Tamanho para guardar: cabe em max × max, sem aumentar. */
export function storedSize(w, h, max = PHOTO_MAX_SIDE) {
  if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Registro guardado é usável? */
export const isValidPhoto = (p) =>
  !!p && typeof p.id === 'string' && typeof p.image === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(p.image) && p.image.length <= MAX_PHOTO_CHARS;

/** Fotos para listar: as mais novas primeiro. */
export const photoList = (photos) =>
  Object.values(photos ?? {})
    .filter(isValidPhoto)
    .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));

/**
 * Onde desenhar a foto (sw × sh) num card (dw × dh).
 * Devolve { sx, sy, sw, sh, dx, dy, dw, dh } para ctx.drawImage.
 *  - cover: preenche o card e corta o que sobra (centralizado);
 *  - contain: a foto inteira, centralizada, com sobra em branco.
 */
export function fitRect(srcW, srcH, dstW, dstH, fit = 'cover') {
  const src = srcW / srcH;
  const dst = dstW / dstH;
  if (fit === 'contain') {
    const k = Math.min(dstW / srcW, dstH / srcH);
    const w = Math.round(srcW * k);
    const h = Math.round(srcH * k);
    return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx: Math.round((dstW - w) / 2), dy: Math.round((dstH - h) / 2), dw: w, dh: h };
  }
  if (src > dst) {
    const sw = srcH * dst;
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH, dx: 0, dy: 0, dw: dstW, dh: dstH };
  }
  const sh = srcW / dst;
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh, dx: 0, dy: 0, dw: dstW, dh: dstH };
}

/** Luminância (0–255) de cada ponto de um RGBA. Transparente = branco. */
export function toGray(rgba) {
  const n = rgba.length / 4;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3] / 255;
    const y = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    out[i] = y * a + 255 * (1 - a);
  }
  return out;
}

/**
 * Clarear/escurecer e contraste, de -5 a 5 (0 = como está). Cada passo de clarear soma ~16
 * no brilho; cada passo de contraste aumenta ~15%.
 */
export function adjustGray(gray, { light = 0, contrast = 0 } = {}) {
  const l = clampStep(light) * 16;
  const c = 1 + clampStep(contrast) * 0.15;
  if (!l && c === 1) return gray;
  const out = new Float32Array(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = Math.min(255, Math.max(0, (gray[i] - 128) * c + 128 + l));
  return out;
}
const clampStep = (v) => Math.max(-5, Math.min(5, Math.round(Number(v) || 0)));

/**
 * Preto e branco puro (0 ou 255 por ponto), w × h.
 *  - threshold: limiar 128 (bom para desenhos e textos);
 *  - dither: Floyd–Steinberg (o erro de cada ponto vai para os vizinhos; parece cinza de longe);
 *  - atkinson: espalha só 3/4 do erro (mais contraste, claros e escuros mais limpos).
 */
export function toBlackWhite(gray, w, h, style = 'dither') {
  const out = new Uint8ClampedArray(w * h);
  if (style === 'threshold') {
    for (let i = 0; i < out.length; i++) out[i] = gray[i] < 128 ? 0 : 255;
    return out;
  }
  const buf = Float32Array.from(gray);
  const spread =
    style === 'atkinson'
      ? [
          [1, 0, 1 / 8],
          [2, 0, 1 / 8],
          [-1, 1, 1 / 8],
          [0, 1, 1 / 8],
          [1, 1, 1 / 8],
          [0, 2, 1 / 8],
        ]
      : [
          [1, 0, 7 / 16],
          [-1, 1, 3 / 16],
          [0, 1, 5 / 16],
          [1, 1, 1 / 16],
        ];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = buf[i] < 128 ? 0 : 255;
      out[i] = v;
      const err = buf[i] - v;
      for (const [ox, oy, k] of spread) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx >= 0 && nx < w && ny < h) buf[ny * w + nx] += err * k;
      }
    }
  }
  return out;
}

/** Preto e branco de volta para RGBA (para pôr num canvas). */
export function bwToRGBA(bw) {
  const out = new Uint8ClampedArray(bw.length * 4);
  for (let i = 0; i < bw.length; i++) {
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = bw[i];
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** Tudo junto: RGBA do canvas → RGBA em preto e branco puro. */
export function photoToEink(rgba, w, h, { style = 'dither', light = 0, contrast = 0 } = {}) {
  return bwToRGBA(toBlackWhite(adjustGray(toGray(rgba), { light, contrast }), w, h, style));
}

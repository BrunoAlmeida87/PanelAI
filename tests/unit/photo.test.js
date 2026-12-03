import { describe, expect, it } from 'vitest';
import { adjustGray, cleanPhotoName, fitRect, isValidPhoto, photoList, photoToEink, storedSize, toBlackWhite, toGray } from '../../src/display/photo.js';
import { validateBackup, buildBackup } from '../../src/services/backup.js';

const gray = (w, h, v) => new Float32Array(w * h).fill(v);
const blackShare = (bw) => bw.filter((v) => v === 0).length / bw.length;

describe('imagens do display (preto e branco)', () => {
  it('nome a partir do arquivo e tamanho para guardar', () => {
    expect(cleanPhotoName('IMG_2034.JPG')).toBe('IMG 2034');
    expect(cleanPhotoName('  ')).toBe('Imagem');
    expect(storedSize(4000, 3000)).toEqual({ w: 1000, h: 750 });
    expect(storedSize(600, 900)).toEqual({ w: 600, h: 900 }); // pequena não aumenta
  });

  it('encaixe: preencher corta as sobras; inteira deixa espaço em branco', () => {
    // Foto larga (2:1) num card quadrado.
    expect(fitRect(200, 100, 50, 50, 'cover')).toEqual({ sx: 50, sy: 0, sw: 100, sh: 100, dx: 0, dy: 0, dw: 50, dh: 50 });
    expect(fitRect(200, 100, 50, 50, 'contain')).toEqual({ sx: 0, sy: 0, sw: 200, sh: 100, dx: 0, dy: 13, dw: 50, dh: 25 });
    // Foto alta num card largo.
    expect(fitRect(100, 200, 100, 50, 'cover')).toMatchObject({ sx: 0, sw: 100, sh: 50, sy: 75 });
  });

  it('só sobra preto ou branco, e o pontilhado imita o cinza', () => {
    const w = 40;
    const h = 40;
    for (const style of ['dither', 'atkinson', 'threshold']) {
      const bw = toBlackWhite(gray(w, h, 100), w, h, style);
      expect(bw.every((v) => v === 0 || v === 255)).toBe(true);
    }
    // Cinza médio-escuro (100 ≈ 61% de preto): o pontilhado chega perto; o limiar pinta tudo de preto.
    expect(blackShare(toBlackWhite(gray(w, h, 100), w, h, 'dither'))).toBeCloseTo(1 - 100 / 255, 1);
    expect(blackShare(toBlackWhite(gray(w, h, 100), w, h, 'threshold'))).toBe(1);
    expect(blackShare(toBlackWhite(gray(w, h, 255), w, h, 'dither'))).toBe(0);
    expect(blackShare(toBlackWhite(gray(w, h, 0), w, h, 'atkinson'))).toBe(1);
  });

  it('cor vira cinza (transparente = branco) e clarear/contraste mudam o cinza', () => {
    const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]);
    const g = toGray(px);
    expect(Math.round(g[0])).toBe(76);
    expect(g[1]).toBe(255);
    expect(adjustGray(Float32Array.of(100), { light: 2 })[0]).toBe(132);
    expect(adjustGray(Float32Array.of(100), { contrast: 2 })[0]).toBeCloseTo(91.6);
    expect(adjustGray(Float32Array.of(250), { light: 5 })[0]).toBe(255);
    const rgba = photoToEink(new Uint8ClampedArray(4 * 4).fill(255), 2, 2);
    expect([...rgba]).toEqual(new Array(16).fill(255));
  });

  it('registro válido, lista das mais novas e backup', () => {
    const img = 'data:image/jpeg;base64,AAAA';
    const a = { id: 'foto_a', name: 'A', image: img, w: 10, h: 10, createdAt: '2026-12-01T10:00:00Z' };
    const b = { id: 'foto_b', name: 'B', image: img, w: 10, h: 10, createdAt: '2026-12-02T10:00:00Z' };
    expect(isValidPhoto({ ...a, image: 'javascript:alert(1)' })).toBe(false);
    expect(isValidPhoto({ ...a, image: `data:image/jpeg;base64,${'A'.repeat(700_000)}` })).toBe(false);
    expect(photoList({ a, b, c: { id: 'c' } }).map((p) => p.id)).toEqual(['foto_b', 'foto_a']);
    const file = buildBackup({ photos: { [a.id]: a } });
    const r = validateBackup(JSON.stringify(file));
    expect(r.ok).toBe(true);
    expect(r.data.photos).toEqual({ foto_a: a });
    // Backup antigo (sem imagens): undefined = mantém as atuais.
    delete file.data.photos;
    expect(validateBackup(JSON.stringify(file)).data.photos).toBeUndefined();
    file.data.photos = [{ id: 'x', image: 'nada' }];
    expect(validateBackup(JSON.stringify(file)).ok).toBe(false);
  });
});

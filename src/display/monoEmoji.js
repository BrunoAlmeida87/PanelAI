// Emojis da tela e-ink em preto e branco. O teclado do celular põe, depois de muitos emojis,
// o "pedido de cor" (U+FE0F); com ele o navegador desenha com a fonte colorida do sistema,
// que vira borrão no preto e branco. Aqui o pedido sai de todo texto desenhado na tela, e o
// emoji sai da fonte Noto Emoji (preto e branco), que vem logo depois da letra do layout.
// Os dados guardados não mudam: no app o emoji continua colorido.

import { useLayoutEffect } from 'preact/hooks';
import { monoEmoji } from '../utils/emoji.js';

/** Tira o pedido de cor dos textos dentro de `root`. */
export function stripEmojiColor(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.data.includes('️')) n.data = monoEmoji(n.data);
  }
}

/** Mantém os textos de `ref` sem o pedido de cor, também quando mudam depois. */
export function useMonoEmoji(ref) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    stripEmojiColor(el);
    // Roda antes de a tela ser pintada (microtarefa depois de cada mudança).
    const mo = new MutationObserver(() => stripEmojiColor(el));
    mo.observe(el, { subtree: true, childList: true, characterData: true });
    return () => mo.disconnect();
  }, [ref]);
}

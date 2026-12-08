// Fontes que a tela e-ink pode usar (Configurações do layout → Letras).
// Inter já vem de src/main.jsx (fonte do app).
// Embutidas no app: o gerador da imagem no GitHub não tem essas fontes instaladas.
// Só a faixa "latin" (português) é baixada pelo navegador, e só quando a fonte é usada.
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource-variable/lexend/wght.css';
import '@fontsource-variable/roboto-condensed/wght.css';
import '@fontsource-variable/nunito/wght.css';
import '@fontsource-variable/source-serif-4/index.css';
// Emojis em preto e branco (a tela não tem cor): vem depois da letra escolhida em todas as
// fontes da tela (DISPLAY_FONTS). Cada pedaço só é baixado quando aparece um emoji dele.
import '@fontsource-variable/noto-emoji/wght.css';

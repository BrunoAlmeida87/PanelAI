import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// O site é publicado em https://brunoalmeida87.github.io/PanelAI/,
// por isso todos os caminhos partem de /PanelAI/.
const base = process.env.PANELAI_BASE ?? '/PanelAI/';

export default defineConfig({
  base,
  // Versão mostrada em Configurações (vem do package.json).
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    preact(),
    VitePWA({
      // A versão nova fica esperando até a pessoa tocar em "Atualizar" (ou até a próxima abertura),
      // para não trocar os arquivos no meio do uso.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'logo.svg', 'logo-horizontal.svg', 'apple-touch-icon.png'],
      manifest: false, // usamos public/manifest.webmanifest
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        // Só os subconjuntos latinos da fonte (português) entram no cache offline.
        // Os emojis da tela (Noto Emoji, ~1,2 MB em 11 pedaços) ficam fora: cada pedaço é
        // guardado na primeira vez que aparece um emoji dele (runtimeCaching abaixo).
        globIgnores: ['**/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2', '**/noto-emoji-*.woff2'],
        runtimeCaching: [
          {
            urlPattern: /\/noto-emoji-[^/]*\.woff2$/,
            handler: 'CacheFirst',
            options: { cacheName: 'panelai-emojis', expiration: { maxEntries: 30 } },
          },
        ],
        navigateFallback: `${base}index.html`,
        // Não são telas do app: imagem da tela e-ink (abre em nova aba) e instalador do aparelho.
        navigateFallbackDenylist: [/\/tela\//, /\/instalar-tela\.html$/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2020',
    sourcemap: false,
    // O SDK do Firebase fica num pedaço separado, baixado só com a nuvem ativa.
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.js'],
  },
});

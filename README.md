<p align="center">
  <img src="public/logo-horizontal.svg" alt="PanelAI" width="300" />
</p>

# PanelAI

Organização alimentar e doméstica em um só lugar: **cardápio da semana, receitas, lista de compras, despensa e mercado do mês** — integrados — além das **tarefas da casa**, de um **guia Montessori de atividades para a criança (0 a 3 anos)** e da **tela e-ink** da cozinha. Ao escolher uma receita, o PanelAI ajusta as porções, soma os ingredientes repetidos, compara com o estoque e atualiza a lista de compras automaticamente.

**Site publicado:** https://brunoalmeida87.github.io/PanelAI/

Funciona no computador e no celular (layouts diferentes para cada um), pode ser instalado como aplicativo (PWA) e funciona offline depois do primeiro acesso. Com o Firebase configurado, os dados ficam **numa casa compartilhada na nuvem**, sincronizada em tempo real, e **só quem entra com um e-mail cadastrado na casa usa o app** ([passo a passo](docs/FIREBASE.md)). Sem o Firebase, os dados ficam no próprio navegador, sem login.

---

## Módulos

| Módulo | O que faz |
|---|---|
| **Cardápio** | Semana de segunda a domingo com café da manhã, almoço, lanche da tarde e jantar. Cada refeição pode ser receita (uma ou várias), marmita, refeição fora de casa ou texto livre, com porções e observações. Duplicar, transferir, substituir, marcar como preparada, repetir em outros dias. Indicadores de planejamento, equilíbrio alimentar e tarefas de preparo antecipado. Duplicar a semana anterior, salvar semanas favoritas, reaproveitar semanas, copiar para o WhatsApp e imprimir. |
| **Lista da semana** | Dois jeitos (chave **Puxar ingredientes do cardápio**): **manual** — você escreve o que quer comprar, um item por linha, e escolhe o dia ("2 kg de batata" já entende a quantidade); ou **automática** — gerada do cardápio: ingredientes somados, convertidos e comparados com o estoque. Agrupada por dia de mercado e categoria. Marcação com um toque, itens avulsos, ajuste manual de quantidade, "já tenho em casa", rastreio de quais receitas geraram cada item, registro da compra no estoque, WhatsApp e impressão. |
| **Mercado do mês** | **Estoque** (quantidade, mínimo, desejado, última atualização), **Contagem** (inventário da despensa com rascunho salvo) e **No mercado** (compras recorrentes com reposição calculada e finalização única). |
| **Tarefas** | Tarefas da casa por dia da semana: marcar como feita, registrar pendência com recado, adiar para outra data (a nova data mostra de onde veio e a antiga mostra para onde foi), recados e histórico completo de quem fez cada alteração. Toda tarefa fica salva para usar de novo; tarefas fixas se repetem sozinhas (semanal, quinzenal ou mensal). Filtros por situação e pessoa, cópia da semana anterior e envio pelo WhatsApp. Aba **Calendário**: o mês inteiro com compromissos (com horário ou de vários dias), aniversários (todo ano, com a idade) e as tarefas da casa; agendas do Google podem ser ligadas pelo endereço secreto iCal (aparecem no calendário da tela e-ink). |
| **Montessori** | Guia de atividades de 0 a 3 anos personalizado pela idade da criança (calculada pela data de nascimento, com idade corrigida para prematuros até os 2 anos). Mostra a fase atual (0–3, 3–6, 6–9, 9–12, 12–18, 18–24 e 24–36 meses), **três sugestões por dia** (variando as categorias, com pelo menos uma da rotina da casa, preferindo as ainda não apresentadas e as feitas há mais tempo, e levando em conta o interesse), botões "Novas sugestões", "Trocar" e "Incluir nas de hoje", biblioteca com busca e filtros por faixa, categoria e status, detalhe completo de cada atividade (materiais, passo a passo, duração, segurança e referências), registro simples (data, interesse, autonomia e observações) e histórico. Sem notas, metas nem comparações: as sugestões são convites. Um card "Montessori hoje" aparece no Cardápio e o card "Montessori de hoje" pode ir para a tela e-ink. A biblioteca fica em `src/data/montessori_activities.json`. |
| **Display e-ink** | Editor visual do que aparece na tela e-ink: modelo e posição da tela, cores, grade, cards arrastáveis e redimensionáveis (data, **clima** — tempo agora, "vai chover?", chance de chuva hora a hora e previsão de 1 a 7 dias, pelo Open-Meteo, grátis e sem cadastro —, cardápio do dia/semana, tarefas, pendências, lista de compras da semana ou só de hoje/amanhã, despensa, marmitas, preparos, resumo, Montessori de hoje, **calendário do mês**, recado), tamanho do texto, borda e destaque por card, layouts sugeridos e vários layouts salvos. A tela pronta fica em `#/display/tela`. A tela física da casa (**kit TRMNL 7,5" DIY da Seeed, com o programa do PanelAI**, sem o serviço pago do TRMNL) se atualiza sozinha pela internet nos horários de Configurações → Tela e-ink, sem computador ligado: o GitHub gera a imagem (uma para cada horário, com os dados do seu dia) com uma conta de tela só de leitura e publica num endereço secreto; o botão **Atualizar a tela agora** pede a imagem na hora (com uma chave do GitHub da casa) e o site pede sozinho depois de mudanças; os botões **KEY1 e KEY2** do aparelho mostram outros layouts por alguns minutos (ex.: KEY2 = calendário do mês); a tela manda a bateria para Configurações → Tela e-ink e se atualiza sozinha quando sai versão nova do programa; o programa é instalado pelo navegador na primeira vez ([como funciona e como configurar](docs/DISPLAY.md)). |
| **Receitas** | Pratos e lanches com ingredientes estruturados, porções, tempo, dificuldade, proteína, composição, modo de preparo, marmita, congelamento, preparo antecipado e imagem opcional. Busca, filtros, favoritas, duplicar, excluir e **"Com o que tenho"** (sugestões pelo estoque). |
| **Configurações e histórico** | Pessoas na casa, dias de mercado, exportar/importar JSON, restaurar demonstração, compras concluídas, movimentações de estoque e semanas anteriores. |

## Regras de cálculo

- **Porções:** quantidades são escaladas proporcionalmente; a receita original não muda.
- **Consolidação:** cada ingrediente tem um ID canônico e uma unidade-base. Ex.: 300 g + 500 g + 400 g de frango = **1,2 kg**. Unidades da mesma grandeza sempre convertem (kg↔g, L↔ml, colheres↔ml); entre grandezas só com dado confiável do ingrediente (densidade, peso por unidade, "1 dente de alho = 5 g"). Sem dado confiável, as quantidades ficam separadas.
- **Estoque:** `comprar = máximo(0, necessário − estoque)`, arredondado para quantidade prática. Planejar uma receita **não** desconta estoque; só "marcar como preparada" com confirmação.
- **Refeições preparadas** saem da demanda (não são compradas de novo).
- **Marmitas:** os ingredientes contam uma única vez, no lote (semana do preparo), não em cada dia em que a marmita é servida. Status: planejada → preparada → armazenada → consumida.
- **Mercado do mês:** `reposição = máximo(0, desejado + uso do cardápio da semana − estoque)`. Itens marcados como compra recorrente não entram na lista da semana, evitando compra em dobro.
- **Registrar compra:** apenas itens marcados entram no estoque, com movimentação no histórico. Como a lista é recalculada contra o estoque atualizado, um item lançado passa a "coberto" e não pode ser lançado de novo. A compra mensal é finalizada uma vez por sessão.
- **Dias de mercado:** cada item vai para o último dia de mercado antes da primeira refeição que o usa (inclui "domingo antes da semana").

## Celular e computador

- **Computador (≥ 900 px):** navegação superior, calendário com 7 colunas (4 em telas médias), indicadores lado a lado, lista em colunas por categoria, despensa em tabela editável, filtros laterais nas receitas, modais centralizados e atalhos de teclado (`1`–`6` módulos, `←`/`→` semanas, `T` semana atual, `/` buscar, `N` nova receita, `?` ajuda).
- **Celular (< 600 px):** barra inferior fixa (Cardápio, Compras, Despensa, Receitas, Tarefas, Montessori) respeitando áreas seguras, cardápio **um dia por vez** com seletor de dias e gesto de deslizar (ou resumo da semana), seletores em tela cheia com rodapé fixo, lista de compras com linhas grandes (tocar marca), categorias recolhíveis, contagem de restantes fixa no topo, estoque em cartões com botões − / +, filtros em painel.
- **Tablet (600–899 px):** barra inferior e calendário em 2 colunas.
- Alvos de toque ≥ 44 px, foco visível, rótulos acessíveis, respeito a "reduzir movimento", retrato e paisagem.

## Armazenamento, backup e sincronização

- Dados estruturados em **IndexedDB**; preferências simples de interface em `localStorage`.
- **Exportar:** Configurações → *Exportar (JSON)*. **Importar:** Configurações → *Importar*. O arquivo é validado antes de qualquer alteração; arquivos inválidos são recusados sem mexer nos dados.
- **Sincronização na nuvem (opcional):** com o Firebase configurado em `src/cloud/firebase-config.js`, as pessoas da casa entram com Google ou e-mail e senha e compartilham os mesmos dados no Firestore, com atualização em tempo real e funcionamento offline (as alterações são enviadas quando a conexão volta). Regras de segurança em `firestore.rules`. Configuração completa em [docs/FIREBASE.md](docs/FIREBASE.md).
  - Duas pessoas marcando a lista (ou contando a despensa, ou no mercado do mês) ao mesmo tempo não apagam as marcações uma da outra: cada item vale pela alteração mais recente.
  - Registros antigos (histórico, compras, tarefas concluídas, semanas passadas, registros Montessori) são agrupados por mês na nuvem, para a abertura do app não ficar mais cara com o tempo.
  - Num aparelho novo sem internet, o app espera os dados da casa em vez de abrir vazio.
  - **Login obrigatório:** sem login aparece só a tela de entrar (também em `#/display/tela`). Nela, **"Experimentar sem conta"** abre o **modo de teste**: qualquer pessoa com o link conhece o app com os dados de exemplo, guardados só naquele navegador (banco separado, sem Firebase e sem nada na nuvem). Uma faixa no topo lembra que é teste e tem o botão "Entrar na conta". Cada alteração fica registrada com o e-mail de quem a fez. Importar, restaurar demonstração e começar do zero ficam só com o responsável pela casa, e as regras do Firestore bloqueiam a criação de casas novas.
- Sem Firebase configurado, não há sincronização entre aparelhos: exporte e importe para levar os dados.

## Instalar como aplicativo

- **Android / Chrome / Edge:** menu do navegador → *Instalar app* (ou botão em Configurações).
- **iPhone / iPad:** Safari → Compartilhar → *Adicionar à Tela de Início*.

## Desenvolvimento

Requisitos: Node.js 20+.

```bash
npm install
npm run dev        # servidor local em http://localhost:5173/PanelAI/
npm test           # testes das regras de negócio (Vitest)
npm run lint       # verificação do código (ESLint)
npm run build      # gera dist/
npm run preview    # serve o build em http://localhost:4173/PanelAI/
```

Testes da sincronização na nuvem, das regras do Firestore (inclusive a conta de tela, só leitura), do login no navegador e da publicação da imagem do display, nos emuladores do Firebase (precisa de Java 11+ e Playwright; nada toca o projeto real):

```bash
npm run test:cloud
```

Testes de ponta a ponta e responsividade (Playwright com Chromium instalado no ambiente):

```bash
npm run build:e2e && npm run test:e2e
```

O `build:e2e` gera o app sem a nuvem (arquivo `.env.e2e`), para os testes de tela não precisarem de login nem tocarem o projeto real do Firebase. O login é testado em `npm run test:cloud`.

Cobrem os fluxos em desktop (1440 px) e celular (Pixel 7): criar receita, selecionar refeição, alterar porções, navegar entre semanas, gerar lista, rastrear ingrediente, marcar comprados, registrar compra, atualizar estoque, contagem, compra mensal, exportar, importar, persistência após recarregar, barra inferior sem sobrepor conteúdo, modal com teclado virtual, orientação paisagem, gesto de deslizar, atalhos e foco; ausência de rolagem horizontal em 360, 390, 430, 768, 1024 e 1440 px; e funcionamento offline. Capturas ficam em `tests/e2e/output/`.

Ícones PNG são gerados a partir dos SVGs com `npm run icons`.

### Display e-ink como imagem

**Tela da casa (kit TRMNL 7,5" DIY):** a imagem é gerada pelo GitHub e baixada pela internet; nada fica ligado em casa. Passo a passo completo em [docs/DISPLAY.md](docs/DISPLAY.md): conta de tela (só leitura), segredos do GitHub, horários e instalação do programa no aparelho pelo navegador (`instalar-tela.html`, firmware ESPHome em `esphome/panelai-tela.yaml`).

**Outras telas na rede de casa** (Kindle, Inkplate, TRMNL…): um computador da casa que fica ligado (ex.: Raspberry Pi) gera a imagem da tela e a serve na rede local. Precisa de Node.js 20+ e Playwright (`npm i -g playwright && npx playwright install chromium`).

```bash
npm run display:png -- --entrar                     # uma vez: abre o navegador para entrar na conta da casa
npm run display:png -- --saida tela.png             # gera uma imagem
npm run display:png -- --servir 8080 --a-cada 15    # gera a cada 15 min em http://<ip>:8080/tela.png
```

Opções: `--layout ID`, `--cinza`, `--pb` (preto e branco puro, 1 bit), `--limiar N` (claridade do preto e branco), `--girar 90|180|270`, `--site URL`. Em `http://<ip>:8080/` há uma página só com a imagem, que se atualiza sozinha (para o navegador de e-readers). A página fica aberta entre uma imagem e outra, então cada atualização só lê o que mudou na nuvem.

## Publicação (GitHub Pages)

O workflow `.github/workflows/deploy.yml` roda em todo push: verifica o código (ESLint), roda os testes de unidade, os de ponta a ponta (Playwright) e os da nuvem (emuladores) e gera o build. Em pushes na branch `main` ele publica no GitHub Pages, só se tudo passar.

Outros workflows:

- `.github/workflows/display.yml` (**Imagem do display**): quando o site pede (botão "Atualizar a tela agora" e depois de mudanças), logo depois de cada publicação e a cada 30 minutos como reserva, gera as imagens da tela e-ink e publica o mesmo site com elas no endereço secreto ([docs/DISPLAY.md](docs/DISPLAY.md)).
- `.github/workflows/esphome.yml` (**Firmware da tela**): quando `esphome/` muda, testa as regras do aparelho, valida e compila o firmware; na `main`, publica o firmware para o instalador pelo navegador (branch `firmware`).

Quando sai uma versão nova, o app mostra **"Nova versão do PanelAI disponível — Atualizar"** (ou atualiza sozinho na próxima abertura). A tela do display se atualiza sem precisar tocar.

Configuração única no GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

O caminho-base `/PanelAI/` está em `vite.config.js` (pode ser trocado pela variável `PANELAI_BASE`). As rotas usam `#/`, compatíveis com hospedagem estática.

## Estrutura

```text
PanelAI/
├── index.html
├── vite.config.js            # base /PanelAI/, PWA (service worker)
├── public/                   # logo.svg, logo-horizontal.svg, favicon.svg, ícones, manifest, instalar-tela.html (instalador da tela e-ink)
├── src/
│   ├── main.jsx, App.jsx     # entrada, cabeçalho, navegação, atalhos
│   ├── components/           # modal/bottom sheet, toasts, confirmação, stepper, seletor de semana
│   ├── pages/                # Cardápio, Lista, Mercado do mês, Receitas, Tarefas, Montessori, Display, Configurações, Histórico
│   ├── services/             # regras: demanda, lista, estoque, indicadores, sugestões, backup
│   ├── models/               # constantes, unidades e conversões, receitas, tarefas, calendário, Montessori (idade, sugestões)
│   ├── storage/              # IndexedDB, estado global, ações
│   ├── cloud/                # Firebase: configuração, login, casa, sincronização e formato na nuvem (layout.js)
│   ├── display/              # display e-ink: modelos, cards, layouts, renderização e agenda da tela (schedule.js)
│   ├── data/                 # catálogo de ingredientes, receitas, demonstração e biblioteca Montessori (montessori_activities.json)
│   ├── utils/                # datas, roteador, hooks
│   └── styles/               # tokens, componentes, layout e telas
├── tests/unit/               # Vitest
├── tests/e2e/                # Playwright
├── tests/cloud/              # sincronização e regras nos emuladores do Firebase
├── firestore.rules           # regras de segurança do Firestore
├── firebase.json             # emuladores locais (testes)
├── scripts/                  # generate-icons.mjs, display-png.mjs (imagem do display), lib/png.mjs (PNG 1 bit)
├── esphome/                  # programa da tela e-ink (ESPHome), regras em C++ (panelai_tela.h) e testes
├── .github/workflows/        # deploy.yml (testes e site), display.yml (imagem da tela), esphome.yml (firmware)
├── CLAUDE.md                 # contexto do projeto para sessões futuras com o Claude
└── docs/                     # FIREBASE.md, DISPLAY.md e referências visuais (não publicadas)
```

## Identidade visual

Panela minimalista verde-sálvia (`#789582`) sobre fundo verde muito claro (`#E7EFE8`), cantos arredondados. Paleta: fundo `#FAF9F6`, cartões `#FFFFFF`, verde escuro `#52765D`, coral `#DCA49B`, texto `#30332F` / `#747874`, bordas `#E8E7E2`. Tipografia Inter (incluída no build, funciona offline) e ícones Lucide.

## Limitações conhecidas

- Sem Firebase, não há login nem sincronização automática entre aparelhos (use exportar/importar).
- Sem Firebase, os dados ficam no navegador: limpar os dados do site apaga o PanelAI. Faça backups.
- Na nuvem, marcações da lista, contagem e mercado do mês se somam item a item; já o cardápio da semana, as receitas e os itens da despensa são gravados inteiros: se duas pessoas alterarem o mesmo registro no mesmo instante, vale a última gravação.
- Sugestões usam regras locais (sem IA externa).
- Montessori: o conteúdo do livro de referência (Maria Stampfer, *Montessori – O guia para bebês e crianças de 0 a 3 anos*) não estava disponível para consulta, então nenhuma atividade foi atribuída a ele: as 78 atividades são complementares, baseadas na metodologia Montessori e nas referências citadas em cada uma. As idades são aproximadas. Atividades do livro podem ser acrescentadas ao JSON com `"origem": "livro"` e a página.
- Conversões entre massa, volume e unidades dependem dos dados do ingrediente; sem eles, as quantidades aparecem separadas na lista.
- Imagens de receitas são reduzidas e guardadas localmente; muitas imagens aumentam o tamanho do backup.
- A tela e-ink mostra a última imagem publicada para aquele horário (refeita logo depois de mudanças, se a chave do GitHub estiver salva; sem ela, depende do agendamento do GitHub, que atrasa); quem tiver o endereço secreto vê a imagem (não o sistema). Detalhes em [docs/DISPLAY.md](docs/DISPLAY.md).

# CLAUDE.md — contexto do PanelAI para sessões futuras

PanelAI é o app de organização da casa do dono do repositório: cardápio da semana (escrito à mão), lista de
compras e estoque (só nomes, por grupo), tarefas da casa e calendário, guia **Montessori** (atividades para a criança de 0 a 3 anos;
**desligado desde a 1.14**, ver abaixo) e um **display e-ink** (tela física na cozinha).
Publicado em https://brunoalmeida87.github.io/PanelAI/ (GitHub Pages), com dados na nuvem
(Firebase Auth + Firestore, projeto `house-management-2c5a9`). Repositório **público**.

## Como trabalhar aqui

- **Idioma:** interface, textos, comentários, commits e documentação em **português do Brasil**, em
  linguagem simples (o dono não é programador). Explique decisões em termos práticos.
- **Stack:** Preact 11 + Vite 8 (JS puro, sem TypeScript), PWA (vite-plugin-pwa), roteamento por hash
  (`#/rota`), estado global próprio (`src/storage/store.js`), IndexedDB local ou Firestore na nuvem.
  Ícones lucide-preact. Node 22 (`.nvmrc`; o Vitest pede 22.12+, `engines` no package.json).
- **Regras de negócio são funções puras** em `src/services`, `src/models`, `src/display` (testadas em
  `tests/unit`). Componentes só chamam ações (`src/storage/*Actions.js`).
- **Não quebre dados salvos:** IDs e formatos persistidos são estáveis; dados antigos passam por
  normalização (ex.: `normalizeDisplayDevice`). `settings` é um registro só (`meta/settings`), mesclado
  com `DEFAULT_SETTINGS` (`src/models/constants.js`).
- **Depois de mudar código, rode:** `npm run lint` (deve ficar em **0 erros e 0 avisos**), `npm test`, e conforme o caso `npm run build:e2e && npm run test:e2e` e `npm run test:cloud`
  (emuladores do Firebase; precisa de Java; baixa o emulador de storage.googleapis.com).
- **Commits/PR:** só quando o dono pedir. Mensagens em português.

## Comandos

| Comando | O quê |
|---|---|
| `npm run dev` | servidor local (http://localhost:5173/PanelAI/) |
| `npm test` | testes de unidade (Vitest) |
| `npm run lint` | ESLint |
| `npm run build` / `build:e2e` | build de produção / sem nuvem (para os testes de tela) |
| `npm run test:e2e` | ponta a ponta no Chromium (precisa do `build:e2e`) |
| `npm run test:cloud` | nuvem, regras, login e publicação do display nos emuladores |
| `npm run display:png -- …` | imagem do display (modo local ou `--publicar`) |

## Mapa do código

- `src/App.jsx` — cabeçalho, navegação, portão de login (`mode === 'gate'`), conta de tela
  (`cloud.readOnly` → `ViewerNotice`), rota `#/display/tela` sem menus, tarefas fixas (`RecurringTasks`).
- `src/storage/store.js` — estado, persistência (`persist`), modos `local | cloud | gate | demo`.
- `src/cloud/` — `cloud.js` (Firebase: login, casa, sync em tempo real, manutenção), `session.js`
  (liga estado ↔ nuvem; cache da casa e do papel no localStorage), `layout.js` (formato no Firestore).
- `src/models/montessori.js` — faixas, categorias, idade (corrigida p/ prematuros), registros e sugestões do
  dia (funções puras, `tests/unit/montessori.test.js`); biblioteca em `src/data/montessori_activities.json`
  (lida por `src/data/montessoriLibrary.js`); ações em `src/storage/montessoriActions.js`; tela em
  `src/pages/MontessoriPage.jsx` + `src/pages/montessori/`.
- `src/display/` — `model.js` (telas, cards, layouts), `data.js` (dados dos cards), `DisplayRender.jsx`,
  `schedule.js` (agenda da tela física, contrato do `config.json` e hora do despertador), `github.js` (pedido
  da imagem ao GitHub e regras da geração automática). `src/components/ScreenAutoUpdate.jsx` pede a imagem sozinho
  depois de mudanças (montado no `App.jsx`).
- `src/pages/` — telas; `settings/CloudSection.jsx` (login, pessoas e contas de tela),
  `settings/DisplayDeviceSection.jsx` (Configurações → Tela e-ink), `tasks/NotesPage.jsx` (Tarefas → Recados),
  `display/PlaceModal.jsx` ("Pôr no display" de imagens e recados).
- `firestore.rules` — segurança. **Mudou? O dono precisa publicar no console do Firebase**
  (avise e documente em `docs/FIREBASE.md`, seção "Ao atualizar o PanelAI").
- `scripts/display-png.mjs` + `scripts/lib/png.mjs` — gera a imagem do display (PNG 1 bit sem deps).
- `esphome/panelai-tela.yaml` — programa (firmware ESPHome) da tela e-ink; regras em C++ em
  `esphome/panelai_tela.h` (testes `esphome/testes/`); instalador pelo navegador em
  `public/instalar-tela.html`.
- Docs: `README.md`, `docs/FIREBASE.md` (nuvem), `docs/DISPLAY.md` (tela e-ink, passo a passo).

## Nuvem (Firebase)

- `households/{casa}`: `name`, `ownerEmail`, `memberEmails[]` (pessoas: leem e gravam),
  `viewerEmails[]` (**contas de tela: só leitura**, até 3), `agentEmails[]` (**assistente**, acesso limitado, até 2;
  seção "Assistente" abaixo), `createdAt`. Dados em
  `households/{casa}/{coleção}/{id}` com `{ v: JSON, t, by }`. Detalhes em `src/cloud/layout.js`.
- Login obrigatório quando a nuvem está configurada; e-mail precisa estar confirmado.
- Criação de casas bloqueada nas regras (`allow create: if false`).
- Conta de tela: `findMyHousehold` devolve `role` (`member`/`viewer`); com `viewer` o app fica em
  `cloud.readOnly`: não grava (writer recusa), não roda manutenção nem cria tarefas fixas, e fora de
  `#/display/tela` mostra só o aviso `ViewerNotice`.

## Display e-ink (decisões já tomadas — não refazer sem o dono pedir)

- **Aparelho (confirmado por foto em 24/11/2026):** **kit TRMNL 7,5" (OG) DIY da Seeed** — XIAO
  ESP32-S3 Plus + "XIAO ePaper Display Board" + tela 7,5" 800 × 480 preto e branco (UC8179) +
  bateria 2000 mAh. **Não** é o reTerminal E1001 (o dono chamava de "reTerminal"; a primeira versão
  do firmware foi feita para o E1001 por engano e foi substituída).
- **Programa próprio, não o do TRMNL:** o kit vem com o firmware do TRMNL, que pede licença paga
  (BYOD, ~US$ 50) ou servidor próprio. O dono **recusou o TRMNL** ("quero o meu programa"). Usamos
  **ESPHome** (suporte oficial da Seeed para o kit), firmware genérico **sem segredos**:
  Wi-Fi por Improv (no instalador) ou pela rede `PanelAI-Tela` (senha `panelai123`, captive portal);
  endereço da imagem colado na página do aparelho (entidade `text` "Endereço da imagem",
  `restore_value`). Pinos: SPI CLK 7 / MOSI 9; tela CS 44, DC 10, RST 38, BUSY 4 (invertido),
  `epaper_spi` modelo `waveshare-7.5in-v2`; botões na lateral KEY1 = D1 GPIO2, KEY2 = D2 GPIO3, **KEY3 = D4 GPIO5 (acorda, ext0)** e RESET;
  bateria ADC GPIO1 com ADC_EN GPIO6. KEY3: apertar = atualizar; segurar 5 s = modo de configuração
  (fica acordado até 15 min com instruções na tela). KEY1/KEY2: cada um mostra o seu layout (1.8.0).
- **Instalação:** `public/instalar-tela.html` (ESP Web Tools 10.4.0 via unpkg) lê
  `https://raw.githubusercontent.com/BrunoAlmeida87/PanelAI/firmware/manifest.json` (raw tem CORS).
  O branch `firmware` (um commit só) é publicado pelo `esphome.yml` a cada mudança em `esphome/` na
  main. Voltar ao TRMNL: trmnl.com/flash.
- **Sem computador ligado em casa.** A tela atualiza **nos horários escolhidos em Configurações →
  Tela e-ink** (um ou mais, ex.: 06:00 e 18:00) buscando a imagem **pela internet**.
- **Programas de fábrica descartados:** SenseCraft HMI (Seeed) e TRMNL só atualizam por intervalo e
  não passam do login do PanelAI; o TRMNL ainda é pago.
- **Quem gera a imagem:** GitHub Actions (`.github/workflows/display.yml`) roda
  `node scripts/display-png.mjs --publicar dist`: entra no site publicado com a **conta de tela**
  (segredos `PANELAI_TELA_EMAIL`/`PANELAI_TELA_SENHA`), abre
  `#/display/tela?exato=1&publicar=1&momento=<epoch>`, tira a foto, converte para 1 bit e grava
  `dist/tela/<código>/tela.png`, **`tela-<horário>.png` para cada item de `proximas`** (cada uma com o
  `momento` do seu horário, ou seja, os dados do seu dia) e `config.json`; depois republica o **mesmo**
  site (build da última publicação bem-sucedida da main; o build é determinístico, então o service
  worker não muda) com as imagens, e apaga o artefato da execução. Concorrência sem cancelar a que está
  rodando (só o pedido mais novo fica na fila).
- **Despertador (1.10.2, 08/12/2026, queixa do dono: "altero algo e a tela não reflete no horário"):**
  `.github/workflows/despertador.yml` espera (`sleep` numa máquina do GitHub, até 5h30 por vez; grátis só
  porque o repositório é **público** — confere pela API e não espera se for privado) e dispara o `display.yml`
  **10 min antes de cada horário** (`PREPARE_LEAD_MS`, regra pura `nextPrepareTime` em `schedule.js`). Cada
  geração termina com o job `despertador` do `display.yml`, que lê a saída `despertar` do gerador e marca o
  próximo (concorrência `despertador-do-display` com `cancel-in-progress`: o novo troca o antigo; não remarca se
  já há um esperando com o mesmo `run-name`). Falhou a geração: tenta de novo em 20 min, até 3 vezes
  (input `tentativa` passa entre os dois workflows). `workflow_dispatch` pelo `GITHUB_TOKEN` cria execução nova
  (as outras ações com esse token não criam). Diagnóstico que motivou: em 07/12 o agendamento rodou às 06:03 e
  depois só às 20:00 (~3 vezes por dia, até 13 h de intervalo), e o app deixava de pedir quando a pessoa
  mudava algo < 10 min depois de outro pedido e fechava o app (o celular congela o `setTimeout`).
- **Quando roda (1.7.0):** o agendamento do GitHub (`17,47 * * * *`) é **só reserva**: na prática ele
  atrasa horas ou é pulado (em 24/11/2026 rodou 1 de ~34 vezes; em dez/2026, ~3 por dia). O caminho principal é o **site pedir**
  (`workflow_dispatch` via `POST /repos/{repo}/actions/workflows/display.yml/dispatches`, ref `main`)
  com a **chave do GitHub da casa** (token fine-grained, só "Actions: Read and write" no repositório),
  guardada em **`meta/github` (`{ token }`)**, fora de `settings` para não ir aos backups
  (`seedOps` preserva a chave em importar/restaurar demonstração/começar do zero). Pedidos:
  (1) botão **Atualizar a tela agora** (Configurações → Tela e-ink) grava `displayDevice.requestedAt`,
  espera a gravação chegar ao servidor (`cloudSaved`: `writeOps` não espera o servidor) e só então
  dispara; (2) **geração automática** (`src/components/ScreenAutoUpdate.jsx`, `onPersist` do store):
  depois de gravações deste aparelho que aparecem na tela (`touchesDisplay`), espera 60 s parado e no
  mínimo 5 min entre pedidos com o app aberto (`nextAutoRequest`, `AUTO_MIN_GAP_MS`; era 10 até a 1.10.1).
  Ao esconder/fechar o app (`visibilitychange` e `pagehide`) com mudança pendente, pede **já**, sem o intervalo
  mínimo, com `keepalive`, **na hora, sem esperar nada antes** (a página pode congelar a qualquer momento e o
  `keepalive` só protege um pedido que já começou; o GitHub lê os dados ~1 min depois); se havia gravação pendente
  (`cloudPendingWrites`), a mudança continua pendente e o pedido se repete quando o app voltar. Com o app aberto
  e sem conexão com a nuvem, não pede (tenta de novo em 1 min). Pedido em andamento conta como feito
  (`lastScreenRequest` em displayActions.js): "Atualizar a tela agora" + sair do app não pede em dobro. Regras
  puras em `src/display/github.js`. Viewer/readOnly nunca pede. O gerador espera até 20 s os dados serem
  confirmados pelo servidor (`synced` no `#panelai-publicacao`) antes da foto. Link de criação da chave já
  preenchido (`tokenCreationUrl`: `name`, `description`, `expires_in=none`, `actions=write`; o
  repositório não dá para preencher).
- **Endereço secreto:** `settings.displayDevice.code` (32 caracteres, gerado no app). O script mascara
  o código nos logs (`::add-mask::`). Nunca imprima o código nem o caminho completo.
- **Momento da imagem:** perto de um horário (≤ 60 min), a imagem é gerada "para" ele
  (`renderMoment`), então meia-noite mostra o dia novo. O fuso da casa vem de `displayDevice.timeZone`
  (o script ajusta o fuso do navegador via CDP).
  O "Atualizado às" do card de data usa a hora **real** da geração (`data.updatedAt`, terceiro
  argumento de `buildDisplayData`), não o momento — antes mostrava sempre o horário agendado (ex.: 00:00).
- **Contrato `config.json` v3** (`buildDeviceConfig`): `versao, gerado, referencia, horarios, fuso,
  proximas[] (epoch UTC, até 24), pedido (requestedAt em s; 0 = nunca), conferir_cada (s; 0 = não
  confere), conferir[] (pares início/fim das 06:00–23:00 no fuso da casa, 8 dias), botao1, botao2 (1 = tela-botao1.png /
  tela-botao2.png publicada), botao_por (s), relatorio, relatorio_doc (para onde a tela manda a bateria; vazio = não manda),
  largura, altura`. Mudar campos exige mudar o firmware e subir `DEVICE_CONFIG_VERSION`. `displayDevice`
  ganhou `checkMinutes` (5/10/15/30/0, padrão 10), `autoGenerate` (padrão true), `requestedAt`,
  `key1LayoutId`, `key2LayoutId` (null), `buttonMinutes` (5/10/15/30, padrão 10) e `showBattery` (padrão true).
  **v4 (30/11/2026):** + `bateria_tela` (1/0; sem o campo = desenha), firmware **1.8.1**.
- **Telas dos botões (1.8.0, pedido do dono 28/11/2026):** uma tela fixa (layout "no display") e, para
  **cada** botão KEY1/KEY2, um layout que aparece por `buttonMinutes` e volta sozinho; apertar o mesmo
  botão de novo volta na hora, o outro troca. O dono quer **KEY2 = calendário do mês**. Escolhido **no
  editor** (⋯ → "Mostrar no KEY1/KEY2", `setKeyLayout`; o principal não pode ir para um botão; um layout
  fica num botão só; apagar o layout tira do botão). O gerador grava `tela-botao1.png`/`tela-botao2.png`
  (`buttonImageFile`) com o mesmo `momento` da principal, só se o layout existe e tem o mesmo tamanho.
  Firmware: `escolher_tela` (enquanto uma tela de botão está na tela, horários e pedidos esperam),
  KEY1/KEY2 acordam pelo **ext1** (`panelai_hw.h`: `botao_que_acordou`, pull-ups RTC; KEY3 continua no
  ext0); botão preso (3 acordadas ≤ 3 s depois de dormir) pausa KEY1/KEY2 por 6 h.
- **Calendário (1.8.0, pedido do dono 28/11/2026):** aba **Tarefas → Calendário** (`#/tarefas/calendario`,
  sem a barra da semana). Coleção nova **`events`** (IndexedDB v4):
  `{ id, kind: 'event'|'birthday', title, date, time, endDate, noYear, notes }` — compromisso com horário
  opcional ou de vários dias (até 62), aniversário repete todo ano (29/02 → 28/02; idade se tiver o ano).
  Regras puras em `src/models/calendar.js` (`calendarItems` junta compromissos, aniversários, tarefas da
  casa com as fixas ainda não criadas e eventos externos). Entra no backup (opcional; backup antigo sem
  ela mantém os atuais) e fica ao restaurar demonstração/começar do zero. Card do display **`calendar`**
  ("Calendário do mês", layout sugerido "Calendário"). A tela só recalcula quando muda uma parte do
  estado listada em **`DISPLAY_STATE_KEYS`** (`src/display/data.js`); card que lê outra parte entra na lista
  (o teste "lê só as partes do estado listadas" avisa; antes a lista era à mão e o card não atualizava).
- **Agendas do Google (1.8.0):** pelo **endereço secreto no formato iCal** (sem login do Google), em
  **`meta/calendars` (`{ list: [{ id, name, url, addedBy }] }`)**, fora de `settings` e dos backups (como a
  chave do GitHub; `seedOps` preserva). O navegador não lê (sem CORS): o **gerador** baixa cada .ics
  (`loadAgendas`, mascara o endereço nos logs, falha de uma agenda só avisa) e entrega o texto à tela pronta
  por `window.__panelaiAgendas([{ name, text }])`; a página lê com `parseICal` (`src/display/ical.js`: dia
  inteiro, vários dias, TZID/UTC → fuso da casa, RRULE diária/semanal/mensal/anual com INTERVAL, COUNT,
  UNTIL, BYDAY, BYMONTHDAY, EXDATE, RECURRENCE-ID, CANCELLED) e guarda em `s.externalEvents` (só memória).
  O `#panelai-publicacao` expõe `calendars` e `agendas` (`'pendente'` ou nº de eventos). No app, os eventos
  do Google **não** aparecem (só na tela e-ink).
- **Bateria no app (1.8.0):** a tela **atualiza**, **sem login**, pela API REST do Firestore (`documents:commit`,
  sem chave de API) `households/{casa}/telaStatus/{código}` só com `bateria, volts, versao, falhas, em`
  (= hora do servidor) — regra própria em `firestore.rules` (**o dono precisa publicar as regras**). Quem
  **cria** o registro é uma pessoa da casa (`ensureScreenStatus`, ao abrir Ajustes → Tela e-ink; versão
  vazia = "ainda não deu notícia"): sem isso, qualquer um com o id da casa criaria registros com códigos
  inventados (achado do Codex no PR #9). Manda
  ao redesenhar e no máximo a cada 3 h (`relatar_agora`). Endereço vem do `config.json`
  (`reportEndpoint` em schedule.js; o `#panelai-publicacao` expõe `report`). O app lê com
  `watchScreenStatus` (fora das coleções sincronizadas) e mostra em Ajustes → Tela e-ink
  (`src/display/status.js`: fraca < 20%, sumida > 9 h). App Check "Aplicar" bloquearia a gravação.
- **Bateria: esconder na tela e aviso no app (30/11/2026, pedido do dono):** opção **Mostrar a bateria no canto
  da tela** (`displayDevice.showBattery` → `bateria_tela` → global `mostrar_bateria` no firmware 1.8.1, com
  `restore_value`). Abaixo de **15%** (`BATTERY_ALERT`, regra pura `batteryAlert` em status.js) o app mostra uma
  janela na frente de tudo (`src/components/ScreenBatteryAlert.jsx`, montado no `App.jsx`; só nuvem, sem
  `readOnly`, com código). "Entendi" grava a hora em `localStorage` (`panelai.tela.avisoBateria`): volta em 24 h
  se continuar baixa; com 15% ou mais o "Entendi" é esquecido. Teste na nuvem (`run-display.mjs`).
- **Atualização sozinha (OTA, 1.8.0):** `update: platform: http_request` lendo o `manifest.json` do branch
  `firmware` uma vez por dia e ao ligar (`buscar_firmware_agora`); versão diferente → instala
  (`panelai-tela.ota.bin`, md5 no manifest) e reinicia sem perder NVS (Wi-Fi/endereço). `safe_mode` +
  rollback do ESP-IDF: se a nova não inicia, volta à anterior (o sono profundo confirma a versão boa).
  **O manifest usa exatamente `esphome.project.version`: mudou o firmware, suba a versão**, senão os
  aparelhos não pegam a mudança. Da 1.7 para a 1.8 ainda é pelo cabo (última vez).
- **Aparelho (firmware 1.8.0):** canto de baixo à direita mostra ícone + percentual da bateria
  (`percentual_bateria`: curva LiPo 3,30 V = 0% … 4,20 V = 100%, -1 = não desenha; fonte
  `fonte_bateria` só com números e "%"; mediana de 3 leituras no sensor). Além disso: dorme no máximo 6 h por vez (relógio do ESP32 deriva), última
  soneca ≤ 1 h antes do horário; das 6h às 23h acorda também a cada `conferir_cada` para conferir
  pedidos (`ate_conferir`; com falha vale só a espera por falhas); nas acordadas intermediárias só
  relê o `config.json`; no horário/botão/ligado/**pedido novo** (`pedido_novo`: `pedido != 0 &&
  pedido != ultimo_pedido`, com `!=` por causa de relógio de celular adiantado) baixa a imagem e
  redesenha; a imagem é `tela-<horário>.png` do horário mais recente já chegado e mais novo que
  `referencia` (`horario_da_imagem`), senão `tela.png` (e cai para `tela.png` se a do horário faltar);
  falhas tentam de novo em 5/10/20/30 min; vigia de 150 s. Essas regras ficam em
  `esphome/panelai_tela.h` (C++ puro, testado com g++ no CI) — mude lá, não nos lambdas.
- **Reinstalar o firmware pelo cabo** (só na primeira vez ou da 1.7 para a 1.8): pelo instalador; a
  imagem `factory.bin` começa no endereço 0, mas **sem "Apagar o aparelho" a tela da casa manteve Wi-Fi e
  endereço** na passagem 1.7 → 1.8.0 (30/11/2026: não pediu Wi-Fi, voltou direto com o % da bateria). Se
  esquecer, o instalador pede o Wi-Fi e o dono cola o endereço de novo. Da 1.8.0 em diante, OTA.
- **Card de clima** (`weather`): previsão do **Open-Meteo** (grátis, sem chave, CORS liberado), pedida
  pelo navegador com o fuso do navegador. Regras puras em `src/display/weather.js` (testes
  `tests/unit/weather.test.js`); busca e cache (memória + localStorage até 12 h) em
  `src/display/useWeather.js`. A cidade fica nas opções do card (`options.place = { name, label, lat, lon }`,
  campo `type: 'place'` no editor). `#/display/tela?publicar=1` só expõe `#panelai-publicacao` depois que
  a previsão chegou (ou após 20 s), para a foto não sair sem o clima. Aqui no ambiente do Claude os hosts
  do Open-Meteo costumam estar bloqueados: teste com `page.route` (Playwright) simulando a resposta.
- **Clima: chuva ao longo do dia** (27/11/2026, pedido do dono): a faixa de horas não é mais "Agora, +2h…".
  `rainAcrossToday` (weather.js) mostra só **hoje**, da hora atual até 23h, com a hora do relógio; horários
  passados somem na próxima imagem. Colunas alinhadas ao intervalo (9h, 12h, 15h…), a primeira é a hora
  atual; cada coluna = **maior** chance do bloco. `options.hours` = máximo de colunas; se não couber, o
  intervalo sobe sozinho (1, 2, 3, 4, 6, 8, 12 h).
- **Tarefas fixas no display:** `buildDisplayData` inclui ocorrências ainda não criadas
  (`missingRecurring`) sem gravar — a conta de tela não grava.
- **CI do firmware:** `.github/workflows/esphome.yml` testa as regras (g++), valida e compila com
  ESPHome 2026.11.0; na main publica o firmware. Aqui no ambiente do Claude os hosts do
  PlatformIO/Espressif costumam estar bloqueados: `esphome config` funciona (`pip install esphome`),
  a compilação só no CI — **sempre confira o resultado do CI** depois de mudar o YAML (já pegou erro
  de C++ que a validação não pega).
- **Modo local antigo** (`npm run display:png -- --servir 8080`, Raspberry Pi na rede de casa) continua
  existindo para outras telas, mas **não** é o caminho da tela da casa.

## Simplificação 1.9 (28/11/2026, pedido do dono — não refazer sem ele pedir)

O dono achou o app "muito poluído visualmente e com muita coisa para se fazer". Decisões dele:

- **Sem receitas:** a aba Receitas e as páginas saíram (`RecipesPage`, `RecipeFormPage`, `RecipeDetailPage`);
  `#/receitas…` cai no cardápio. O cardápio não sugere nada do banco de receitas: o seletor
  (`src/pages/menu/MealPicker.jsx`) só tem **Escrever** e **Fora de casa** (marmita também saiu). As sugestões
  das comidas **já escritas pela casa** (`meta/mealTexts`) continuam. Detalhe da refeição sem porções,
  "marcar preparada" nem "ver receita".
- **Cardápio:** no topo só o painel **Equilíbrio alimentar** ("é interessante"); Planejamento, Preparo antecipado
  e a seção Marmitas saíram. Café da manhã e lanches continuam.
- **Estoque e Compras textuais** (sem quantidade nem unidade), coleção nova **`items`** (IndexedDB v5):
  `{ id, name, group, inStock, toBuy, boughtAt }` — um item só que anda entre os dois. Regras puras em
  `src/models/items.js` (testes `tests/unit/items.test.js`), ações em `src/storage/itemActions.js`. Grupos fixos
  `ITEM_GROUPS`: Proteínas, Carboidratos, Leguminosas, Legumes e verduras (`vegetal`), Frutas, Massas, **Limpeza**,
  **Higiene** (o dono quer o estoque como "estoque mesmo", não só comida) e Outros. **Grupos criados pela casa
  (1.9.5, 03/12/2026, pedido do dono):** "Novo grupo" no fim do quadro do Estoque; ficam em
  `settings.customCategories` (mesmo lugar e formato das categorias do antigo Mercado do mês, `sanitizeCustomCategories`:
  id `c-…`, até 30 letras; vão para nuvem e backup), entre os fixos e "Outros" (`itemGroups()`, que lê a lista do store
  via `currentCustomCategories`). Lápis no título do grupo = renomear/apagar (itens vão para Outros, com Desfazer;
  item com grupo que não existe mais também cai em Outros por `normalizeItem`). Valem nas Compras e no card `stock`
  (as opções `groups` são getters; criar um grupo acrescenta o id nos cards `stock` que já escolhem grupos). **Estoque** (`#/estoque`, `StockPage.jsx`; `#/despensa…` cai aqui): escrever em cada grupo (nome repetido
  reaproveita), **Acabou** → lista de compras, toque no nome = editar nome/grupo ou tirar, **Zerar estoque** com
  Desfazer. **Compras** (`#/compras`, `ShoppingListPage.jsx`): uma lista só (não é mais por semana; a barra da
  semana só aparece em Cardápio e Tarefas), escrever (item conhecido usa o grupo dele), **Comprei** → volta ao
  estoque e fica riscado até **Limpar comprados**, WhatsApp/copiar. Menu com **5 módulos**: Cardápio, Compras,
  Estoque, Tarefas, Montessori (**4 desde a 1.14**: a Montessori ficou desligada). Card `shopping` do display lê a lista nova (`data.shopping()` sem dia; opções
  `day`/`showQty` saíram); cards `pantryLow`, `marmitas` e `prep` ficaram `retired` (não aparecem para adicionar,
  layouts antigos ainda abrem). Card **`stock`** ("Estoque", 29/11/2026): o que tem em casa por grupo (`data.stock(groups)`;
  opções `groups` = grupos marcados, vazio = todos; `style` `inline` = "Grupo: a, b" ou `list` = um por linha; `columns`, `max`). Layout sugerido "Mercado" = compras + tarefas de hoje.
- **Dados antigos não somem sozinhos:** Configurações → **Apagar receitas e estoque antigo** (só aparece se
  houver; só o responsável) chama `clearOldData`: refeições de receita/marmita viram escritas com o mesmo nome e
  as categorias da receita (`weeksWithoutRecipes`, `src/services/cleanup.js`), depois limpa `recipes`, `marmitas`,
  `ingredients`, `pantry`, `movements`, `purchases`. "Restaurar demonstração", "Pessoas na casa", "Dias de mercado"
  e o Histórico de compras saíram. As coleções antigas continuam no formato do backup (vazias).
- Tarefas ficaram como estavam (o dono escolheu "deixar como está").
- **Limpeza do código antigo (29/11/2026):** saíram as ações de receitas, marmitas, estoque com quantidades,
  lista de compras por semana e mercado do mês (`actions.js`), `services/shopping.js`, `services/suggestions.js` e
  o cálculo de ingredientes (`computeDemand`). **Ficam de propósito** (compatibilidade): as coleções antigas no
  `db.js` (o banco não pode perder stores), a validação do backup (`services/backup.js`, `models/recipe.js`,
  `models/units.js`, categorias em `constants.js`), `clearOldData`/`weeksWithoutRecipes` e os cards `retired` do
  display (`isBelowMin`, `prepTasks`). O catálogo de receitas/ingredientes de exemplo virou dado de teste
  (`tests/unit/dados/`).

## Arrastar e soltar (30/11/2026, pedido do dono)

- **Cardápio:** arrastar uma refeição para outro dia/refeição **copia** (a original fica): `copyMealTo`
  (`actions.js`, usa `duplicateEntry`), toast com Desfazer. No celular solta-se num dia da barra (vai para a
  mesma refeição) ou noutra refeição do dia aberto.
- **Tarefas:** arrastar para outro dia **transfere** (não copia e, diferente de "Adiar", não deixa a original
  como adiada): regra pura `transferTask` (`models/tasks.js`, evento `transferred` "mudou o dia"), ação
  `moveTaskToDate`. Tarefa adiada não arrasta. Fixa transferida não volta no dia original (o id continua existindo).
- Feito com eventos de ponteiro em `src/utils/drag.js` (`useDragDrop`; lugares com `data-drop`), porque o
  arrastar nativo não funciona no toque do Android: mouse arrasta ao mover, dedo precisa **segurar ~0,4 s**
  (mexer antes disso rola a página). Teste de tela 1b (toque de verdade via CDP).

## Cardápio escrito à mão

- Refeição escrita à mão = entrada `kind: 'text'`; fora de casa = `kind: 'out'`.
- **Histórico de comidas escritas** (`meta/mealTexts`, regras puras em `src/services/mealTexts.js`,
  testes `tests/unit/mealTexts.test.js`): `{ [chave normalizada]: { text, n, last, hidden? } }`, mesclado
  item a item na nuvem (`markFields` → `mt`). Guardado à parte porque semanas vão para o arquivo depois de
  120 dias. `addMeals`/`replaceMeal`/`updateMeal` registram o uso (`rememberMealTexts`). Sugestões =
  histórico + textos das semanas abertas; enquanto digita, filtra sem acento (começa-com primeiro). A
  **lixeira** marca `hidden`, com "Desfazer". Entra no backup (`data.mealTexts`, opcional; importar junta com o atual).
- **Categorias das comidas escritas** (opcionais): `composition[]` e `protein` (`cleanMealTags`). `balanceStats`
  conta a escrita que tem categoria. O histórico guarda as categorias e o seletor pré-marca pela comida igual
  (`knownMealTags`). Componente `src/pages/menu/MealTags.jsx`.
- **Composição** (`COMPOSITION`): `proteina`, `vegetal` (mostrado como **"Legumes e verduras"**; o id fica
  por causa dos dados salvos), `fruta`, `carboidrato`, `leguminosa`, `massa`.

## Montessori (decisões já tomadas)

- **Desligada desde a 1.14.0 (22/12/2026, pedido do dono: "simplifique retirando a parte do Montessori; não quero que
  delete, apenas deixe inativo")**. Interruptor **Configurações → Preferências → Mostrar a aba Montessori**
  (`settings.montessori`, padrão `false`, vale para a casa toda; `montessoriOn` em `src/models/constants.js`). Desligada:
  some do menu (4 módulos; atalhos 1–4), `#/montessori` abre o Cardápio (`effectiveRoute` no `App.jsx`), o card
  "Montessori hoje" sai do Cardápio, e o editor do display não oferece o card `montessori` (`needs: 'montessori'`,
  `offeredCardTypes`) nem o layout sugerido "Família" (`offeredPresets`). **Nada foi apagado**: código, testes, coleções
  `children`/`montessoriLogs`, sincronização, arquivo mensal e backup continuam iguais; um card Montessori que já esteja
  num layout continua desenhando (como os cards `retired`). Os testes de tela ligam a aba para testá-la (11a–11f) e
  conferem que desligada ela some (14d1). Não religar sem o dono pedir.

- **Livro de referência** (Maria Stampfer, *Montessori – O guia para bebês e crianças de 0 a 3 anos*,
  Caminho Suave, 2024): o conteúdo não estava acessível. **Nenhuma atividade, idade ou página é
  atribuída ao livro**; todas as 78 são `"origem": "complementar"` com referências verificáveis
  (Montessori, Lillard & Jessen, Davies & Uzodike, Davies, OMS 2019, CDC 2022, SBP). Atividade do livro
  só com `"origem": "livro"` e `"pagina"` (o teste exige a página). Não invente referências.
- Dados: coleção `children` (`{ id, name, birthDate, gestationWeeks, plan: { date, ids, round } }`) e
  `montessoriLogs` (`{ id, childId, activityId, date, interest: baixo|medio|alto,
  autonomy: observou|ajuda|sozinha, notes }`), separadas do catálogo (atividade que sai do JSON continua
  no histórico pelo id). Registros antigos vão para `montessoriLogsArchive` (arquivo mensal).
- **Sugestões do dia** são determinísticas (criança + data + registros **anteriores** ao dia): todos os
  aparelhos e a tela e-ink veem a mesma lista sem gravar nada. Só "Novas sugestões"/"Trocar"/"Incluir"
  gravam `child.plan` para o dia. Registrar hoje não muda a lista de hoje; "Novas sugestões" mantém as
  já feitas hoje.
- Sem pontuação, metas, gráficos ou comparação entre crianças (pedido do dono). Interesse baixo só
  afasta a atividade por 14 dias.
- "Restaurar demonstração", "Começar do zero" e importar backup antigo (sem as coleções) **mantêm** a
  criança e o histórico.
- Card "Montessori hoje" no Cardápio (preferência por aparelho `panelai.montessoriHomeCard`) e card
  `montessori` no display (layout sugerido "Família").

## Visual do app

- **Contraste reforçado (27/11/2026, pedido do dono: "as cores são boas, mas quero mais contraste"):** mesmos
  tons em `src/styles/tokens.css`, um pouco mais escuros — texto secundário `--text-2` #585c57 (6,8:1 no
  branco; antes 4,5:1), `--green-dark` #3f6449 (botão primário 6,7:1), bordas #dddbd4/#bfbdb5, fundo
  #f4f3ee (cartões brancos se destacam mais), sombras um pouco mais fortes. Não clarear de volta sem pedir.
- **Ícone (29/11/2026, a partir de uma imagem de referência do dono):** panela verde com tampa, calendário com ✓
  no corpo, vapor e dois brilhos, sobre fundo creme com mancha verde clara. `public/logo.svg` (desenho em
  `<g id="arte">`, fundo `<rect id="fundo">` — o `scripts/generate-icons.mjs` depende desses ids),
  `favicon.svg` (versão simplificada para 16–32 px, sem vapor) e `logo-horizontal.svg` (o mesmo desenho
  embutido + "PanelAI"). Mudou o logo? Rode `npm run icons` para refazer os PNGs.

## Armadilhas conhecidas

- **Agendamento do GitHub não é confiável** (atrasa horas ou pula): nada de importante pode depender
  só do `schedule`. Use `workflow_dispatch` (pedido pelo site ou pelo despertador).
- **Celular congela o app fechado:** `setTimeout` não roda em segundo plano. O que precisa acontecer depois
  de uma mudança tem de sair no `visibilitychange`/`pagehide` (com `keepalive`) ou ficar pendente no
  `localStorage` para quando o app voltar.
- `cloud.writeOps` resolve antes de o servidor confirmar (offline primeiro). Se outra coisa (ex.: o
  GitHub) vai ler a gravação logo depois, espere `cloud.pending` zerar (`cloudSaved` em
  `src/storage/displayActions.js`).
- Regras do Firestore não são filtros: não dá para esconder um documento (ex.: `meta/github`) de quem
  lê a coleção inteira (a conta de tela ouve `meta`). Por isso a chave do GitHub é lida também pela
  conta de tela; ela só tem permissão de Actions.
- Testes da nuvem (`run-display.mjs`) às vezes demoram na primeira sincronização da conta de tela no
  emulador; o gerador recarrega a página uma vez se ficar em "Aguardando a primeira sincronização".

- **Servidor dos testes** (`tests/servidor.mjs`, 1.14.1): os testes de tela e da nuvem ligam o `vite preview` direto
  pelo Node, **não pelo `npx`** — com o `npx` só o "embrulho" morria e o servidor ficava ligado depois do teste; desde o
  Vite 8.4 um servidor esquecido impede o próximo de subir ("Found another Vite preview process for this project") e o
  teste seguinte falhava com "conexão recusada" (o `run-display` depois do `run-login`).
- **Playwright fica em 1.63.0** no CI e no `display.yml` (é o navegador que fotografa a tela e-ink, e é a versão
  instalada no ambiente do Claude). Trocar muda o Chromium e pode mudar a imagem: só com conferência pixel a pixel.
- **Atualizar dependências (1.14.1, 22/12/2026):** pacotes npm dentro das faixas (`npm update` + `npm audit fix`, sem
  `--force`: a "correção" sugerida para os avisos moderados que sobram — só em ferramentas de build: `css-what`, `glob`,
  `minimatch` — seria voltar o `@preact/preset-vite` e o `vite-plugin-pwa` para versões antigas). Fontes novas
  conferidas: só a Inter mudou de arquivo, e o texto em 1 bit (limiar 150) saiu igual pixel a pixel. Actions do GitHub
  nas versões com Node 24 (checkout v7, setup-node v7, setup-java v6, setup-python v7, cache v6, upload-artifact v7,
  download-artifact v8, upload-pages-artifact v5 — este não envia arquivos com ponto no nome; o `dist` não tem —,
  deploy-pages v5).
- Workflows agendados (`schedule`) só rodam a partir da branch `main`; o GitHub desativa agendamentos
  após 60 dias sem atividade no repositório (o workflow tenta se reativar via API).
- Deploys do Pages: `deploy.yml` e `display.yml` compartilham o grupo de concorrência `pages-deploy`.
  Um deploy do site sem a imagem é seguido pelo `display.yml` (gatilho `workflow_run`).
- Repositório público: artefatos e logs de Actions são públicos. Segredos só em Secrets; o artefato
  do Pages com a imagem é apagado no job `limpar`.
- A chave da API do Firebase pode estar restrita por referenciador a `brunoalmeida87.github.io`:
  por isso o script fotografa o **site publicado**, não um servidor local.
- Em JSX/Preact, hooks antes de qualquer `return` condicional (há um caso em `DisplayScreen`).
- O service worker do PWA não pode tratar `/tela/…` e `/instalar-tela.html` como telas do app
  (`navigateFallbackDenylist` no `vite.config.js`), senão o link da imagem abre o app.
- Menu superior com 5 módulos desde a 1.9, 4 com a Montessori desligada (1.14) (só ícones de 900 a 1023 px, nomes curtos
  até 1279 px, `layout.css`; a barra de baixo tem uma coluna por módulo, `grid-auto-flow: column`). Ao criar outro
  módulo, confira o teste de responsividade (960, 1024 e 1200 px).
- `__APP_VERSION__` vem do `package.json` (definido no `vite.config.js`); ao lançar versão, suba o
  `version` do `package.json` (e do `package-lock.json`).
- **Tarefas feitas na tela (1.8):** cards `tasksDay`/`tasksWeek` têm `doneFor` (`'24'` padrão, `'6'`,
  `'12'`, `'48'`, `'72'` horas ou `'day'` = só no dia da tarefa). A feita fica marcada ✓ (CSS
  `.eink-box.on::after`) até `doneAt + doneFor`, comparando com o **momento** da imagem; atrasada de outro
  dia ticada aparece em "Tarefas de hoje" como "(de dd/mm)". Regra pura `doneStillVisible` em
  `src/display/data.js`. Cards antigos sem a opção usam 24 h. Some de verdade só na próxima atualização da tela.
- **Compras marcadas na tela** (27/11/2026, pedido do dono): desde a 1.9 a hora da compra é `item.boughtAt`
  (itens da casa); `data.shopping()` leva `checkedAt` até o display. Card `shopping`
  tem `checkedFor` (`'24'` padrão, 6/12/48/72, `'always'` = enquanto estiver na lista, `'never'`); comprados vão
  para o fim com ✓ (`checkedStillVisible` em data.js). Card antigo sem `checkedFor`: `showChecked` ligado =
  `always`, desligado = 24 h (`shoppingCheckedFor`). O ✓ (`.eink-box.on::after`) não pode sair acima da linha do
  item: em lista com colunas, o que sai acima aparece no pé da coluna anterior.
- **Nome da refeição (1.8):** `menuDay.options.labelStyle` = `underline` (padrão: negrito e sublinhado),
  `band` (tarja preta), `divider` (linha entre refeições) ou `plain` (como antes).
- **Como mostrar as comidas (1.9.4, 01/12/2026, pedido do dono: "com o + fica difícil de ler"):** opção
  `foodStyle` nos cards `menuDay` e `menuWeek` (`FOOD_STYLES` em model.js): `plus` (padrão = jeito antigo; cards
  salvos não mudam, sem dividir o texto), `sentence` ("A, b e c"), `list` (uma por linha com •; no cardápio do dia
  vira colunas sozinha com `column-width`), `tags` (quadrinhos com borda de 2px) e `lead` (primeira grande + "com
  b, c e d"). Regras puras em `src/display/foods.js` (`foodItems` separa cada refeição e o que tiver "+";
  maiúscula/minúscula com `upperFirst`/`lowerFirst`, siglas ficam). Na semana, `list`/`tags`/`lead` põem o nome da
  refeição numa linha e as comidas embaixo. Classes `food-main`/`food-rest` (não `.main`: o app já usa `.main`
  em layout.css). Layouts sugeridos novos: **Cardápio em lista** (`cardapio-lista`) e **Hoje e amanhã**
  (`hoje-amanha`). Conferido em imagens de 1 bit (limiar 150).
- **Letras do display** (`layout.typography`, opcional; `normalizeTypography`/`typographyVars`/
  `typographyCheck` em `src/display/model.js`): `title` e `text` com `font` (6 fontes variáveis embutidas,
  `DISPLAY_FONTS`, importadas em `src/display/fonts.js` — o gerador no GitHub não tem fontes instaladas),
  `weight` (300–900, limitado ao que a fonte tem), `size`, `spacing` (`normal|open`), `title.upper`; e
  `ink` (`thin|normal|bold` = limiar 115/150/185 do preto e branco). O padrão reproduz **pixel a pixel**
  o visual antigo (conferido nos 8 layouts sugeridos): rótulos usam `--title-*`, destaques do texto usam
  `--text-weight` + 200/250/300. O limiar vai na publicação (`#panelai-publicacao` → `layout.threshold`) e o
  script usa ele, a não ser que `--limiar` seja passado. No editor: bloco **Letras** (painel "Tela") com
  avisos de letra pequena/negrito embolando e o botão **Prévia fiel** (escala 1 + filtro SVG com o mesmo
  limiar; exato com devicePixelRatio 1, aproximado no celular).
- **Editor do display: pôr/tirar cards** — painel "Tela" começa com **Cards nesta tela** (`CardList`:
  editar, lixeira, "Trocar por" = `changeCardType`, mantém lugar/tamanho/aparência). "Adicionar card" com
  a tela cheia (`hasRoomFor` falso) abre "A tela está cheia" para escolher qual card substituir (ou pôr por
  cima). Tocar num card **não rola a página** (pedido do dono, 29/11/2026; antes rolava até o painel no celular —
  não voltar; o teste 14d confere).
- **Imagens no display (1.10.0, 03/12/2026, pedido do dono):** aba **Display → Imagens** (`#/display/imagens`,
  `src/pages/PhotosPage.jsx`; abas `DisplayTabs` "Layouts | Imagens"). Coleção nova **`photos`** (IndexedDB v6):
  `{ id, name, image: data URL JPEG em tons de cinza, w, h, createdAt, createdBy }`. O navegador diminui para
  ≤ 1000 px, tira a cor e comprime (`preparePhoto` em `src/display/photoCanvas.js`; ≤ 600 mil caracteres,
  `MAX_PHOTO_CHARS`; até 30 imagens). **Regras do Firestore não mudaram** (a regra genérica já aceita coleção nova
  e `v` < 1 MB). Entra no backup (opcional; antigo sem ela mantém as atuais) e fica em "começar do zero". Card
  **`photo`** ("Imagem"; opções `photoId`, `fit` cover/contain, `style` dither/atkinson/threshold, `light`,
  `contrast` de -5 a 5): desenha num canvas do **tamanho exato do card** em preto e branco puro (regras puras em
  `src/display/photo.js`: Floyd–Steinberg, Atkinson, limiar; testes `tests/unit/photo.test.js`), por isso o limiar
  do gerador não estraga o pontilhado; `image-rendering: pixelated`. Pontilhado encolhido embaralha: a prévia da aba
  desenha no tamanho em que aparece; no editor (escala < 1) só a **Prévia fiel** é exata. `#panelai-publicacao` só
  sai depois que os cards de imagem desenharam (`usePhotosDrawn`, até 15 s). "Pôr no display" (1.10.1, pedido do dono:
  "quero que fique do tamanho do card") abre **"Onde mostrar a imagem?"** (`PlaceModal`) com o mapa do layout do display:
  card novo num espaço livre (`addPhotoCard`, tamanho padrão) ou tocar num card, que vira "Imagem" no mesmo lugar e
  tamanho (`putPhotoInCard`, via `changeCardType`; card Imagem só troca a foto). **Não** cria mais layout de tela inteira.
  Depois abre `#/display?id=…` (`DisplayPage` aceita `params.id`); o card se move/redimensiona e a imagem redesenha no
  tamanho novo (ResizeObserver em `Photo`, conferido no 14g). Enviar/renomear imagem que não está em card nenhum **não** pede imagem nova ao
  GitHub (`touchesDisplay(ops, layouts)` em github.js). Teste de tela 14g.
- **Atalho "Atualizar a tela agora" no editor do Display** (`SendToScreen` em `DisplayPage.jsx`, barra de cima):
  mesmo pedido do botão de Ajustes → Tela e-ink (`requestScreenUpdate`). Só com a nuvem e sem `readOnly`. Sem
  a chave do GitHub, avisa e oferece abrir Ajustes. Se o layout aberto não é o do display, pergunta e o
  torna ativo antes de pedir. 1 minuto entre pedidos.
- **Contagem regressiva (1.16.0, 29/12/2026, pedido do dono para o Ano Novo):** card **`countdown`** (opções `target`
  data AAAA-MM-DD, `text` depois do número, `todayText` no dia, `yearly` repete todo ano; sem título por padrão). Regra pura
  `countdownView` em `src/display/countdown.js` (testes `tests/unit/countdown.test.js`): conta pelo `data.today` (dia da imagem,
  fuso da casa); `yearly` conta para o próximo ano e 29/02 vira 28/02. Número grande com container query (`cqh`/`cqw`) em
  display.css. Campo `type: 'date'` no editor (`OptionField`). Assistente: `display-contagem` (troca um card, guarda o de antes;
  "01/01" sem ano = o próximo; com `embaixo: N` o card diminui N linhas e a contagem entra embaixo, guardando o tamanho em
  `splitFrom` — pedido do dono: "abra um espaço, diminua a imagem e coloque embaixo"). Teste de tela 14d3.
  **Véspera com horas e minutos (1.16.1, 31/12/2026, pedido do dono: "de meia em meia hora, quanto tempo falta, hora e
  minuto, pro ano novo, só hoje"):** opção `lastDayHours` (assistente: `"horas": true`). Na véspera da data o card mostra
  "Faltam 10h30 … à meia-noite" (conta pelo `data.now`, o momento da imagem) e a página expõe `extraTimes` no
  `#panelai-publicacao` (`countdownExtraTimes`: de 10 em 10 minutos até a meia-noite da data; era de meia em meia hora até o dono pedir 10 min às 20h37 de 31/12; na última meia hora, de minuto em minuto, `COUNTDOWN_FINAL_MS`, 1.16.3 — o aparelho dorme no mínimo 60 s, `SONECA_MIN`, então atualiza a cada ~1 min, às vezes pulando um); o gerador soma esses horários aos da casa
  (`device.extraTimes` → `nextUpdateTimes`, `proximas`, despertador), cada um com a sua imagem pronta. Fora da véspera não
  há horários extras: a tela volta sozinha ao normal. Firmware e regras não mudaram.
  **1.16.4 (31/12, 21h, queixa do dono: "está cortando"):** o número tem `--cd-len` (nº de letras) e a letra é
  `min(48cqh, 130cqw / --cd-len)`, então "2h50" e "29 min" cabem na largura (o 14d3 confere). Assistente: `display-contagem`
  com `"sozinho": true` deixa só a contagem na tela toda (os outros cards ficam em `aloneFrom`; `display-voltar` devolve).
- **Cardápio da semana com 1 dia (1.10.3, pedido do dono):** a opção `days` do card `menuWeek` vai de **1** a 7 (era 2).
  Teste de tela 14d2.

## Emojis nos textos (1.12.0, 08/12/2026, pedido do dono: "um botão que abre os emojis")

- **`EmojiField`** (`src/components/EmojiField.jsx`): campo (input ou `multiline` = textarea) com o botão **Pôr emoji**
  (carinha no canto) e o painel logo abaixo (busca em português sem acento, abas por tipo, **Casa** com os mais úteis,
  **Usados por último** em `localStorage` `panelai.emojis.recentes`). O emoji entra no cursor (`insertText`, respeita o
  `maxLength`: "Não cabe mais nada"); o painel fica aberto para pôr vários; fecha com Esc (sem fechar o Modal em volta)
  ou tocando fora. Com `label`, monta o `.field` inteiro com `<label for>` — **não** ponha o EmojiField dentro de um
  `<label>`: o nome acessível do campo engoliria "Pôr emoji" e o painel. `onValue(texto)` no lugar de `onInput`;
  `onEmoji` para campos que só gravam ao sair (EntryDetail). Está em Recados, Tarefas (título, observações, pendência,
  motivo de adiar, recado), Calendário (título, observação), Cardápio (escrever, fora de casa, observação, detalhe),
  Compras (item), Estoque (nome do item, grupo novo/renomear). As caixinhas "Adicionar…" de cada grupo do Estoque ficaram
  sem o botão (muitas colunas: poluiria; o dono pediu menos poluição visual na 1.9). O painel é `position: absolute`;
  dentro de um Modal só o `.dialog-body` rola e ele tem a altura do conteúdo, então numa janela curta (ex.: "Nome do
  grupo") o painel ficava cortado (achado do Codex no PR #20): enquanto está aberto, `makeRoom` põe no corpo o
  `padding-bottom` que falta (volta ao fechar, num `useLayoutEffect`: no Preact 11 a limpeza do `useEffect` ao desmontar
  só roda depois de desenhar). O teste de tela 5 confere.
- **Lista** `src/data/emojis.json` (~130 KB, carregada só ao abrir o painel): gerada por **`npm run emojis`**
  (`scripts/emojis.mjs`) do `emojibase-data` (pt, devDependency), até a versão 14 do Unicode Emoji (celulares antigos),
  sem tons de pele, e **só o que a Noto Emoji desenha** (o script mede no Chromium; hoje fica fora só 👪). Regras puras em
  `src/utils/emoji.js` (testes `tests/unit/emoji.test.js`).
- **Na tela e-ink, preto e branco:** fonte **Noto Emoji** (`@fontsource-variable/noto-emoji`, importada em
  `src/display/fonts.js`) depois da letra em todas as `DISPLAY_FONTS` (`EMOJI_FONT`). Achado importante: com o **U+FE0F**
  (pedido de emoji colorido, que o teclado põe em ❤️ ☀️…) o Chromium **ignora a fonte da página** e usa a colorida do
  sistema (vira borrão no 1 bit). Por isso `useMonoEmoji` (`src/display/monoEmoji.js`, MutationObserver no `.eink` do
  `DisplayRender`) tira o U+FE0F de todo texto desenhado na tela; o `NoteBody` já desenha sem ele (o "ajustar ao card"
  mede certo). Os dados guardados não mudam. Os 11 pedaços da fonte (~1,2 MB) ficam fora do precache do PWA e vão para o
  cache `panelai-emojis` quando aparecem (`runtimeCaching` no `vite.config.js`). Cortes de texto sem partir emoji: `clip`
  (usado em `models/notes.js`). Testes: tela 14i, nuvem (`run-display.mjs`: recado com ❤️🔥🌱; com
  `PANELAI_CAPTURA=pasta` grava a `tela-publicada.png` para conferir).

## Assistente (1.13.0, 17/12/2026, pedido do dono: "quero poder te mandar cardápio, tarefas, atualizar a tela")

- **Conta só do assistente**, lista **`agentEmails`** na casa (até 2, fora de `memberEmails`/`viewerEmails`; só o
  responsável muda, em Configurações → Nuvem → **Assistente (Claude)**, `AgentAccounts` em CloudSection.jsx,
  `addAgent`/`removeAgent` em cloud.js e session.js). **Regras mudaram: o dono precisa publicar.** Funções
  `agentReads`/`agentWrites`/`agentDeletes` em `firestore.rules`, espelhadas em `src/agent/agent.js`
  (`AGENT_READ`, `AGENT_WRITE`, `agentMayWrite`: mudou uma, mude a outra). Lê: weeks(+Archive), tasks(+Archive),
  taskTemplates, items, notes, events, marks, displayLayouts e meta/settings, mealTexts, github, agentScreen (um por
  um; listar `meta` é recusado). Grava: weeks, tasks, taskTemplates, items, notes, events, meta/mealTexts,
  meta/agentScreen e marcações `(weeks|meta)~chave~agente`. Apaga: tasks, items, notes, events. **Não** vê fotos,
  crianças, Montessori nem `meta/calendars`; não muda settings nem a casa. **Layouts (1.15, 24/12/2026, pedido do dono):**
  só **altera** os que existem (`agentUpdates` nas regras, `AGENT_UPDATE` + `exists` em `agentMayWrite`; não cria nem apaga):
  `display-recado` põe um recado no lugar de um card do layout do display (mesmo lugar/tamanho, via `changeCardType`) e guarda
  o card de antes em `card.before`; `display-voltar` devolve ele igual; `ver-display` lista os cards (com lugar e tamanho);
  `display-contagem` (1.16) faz o mesmo com o card de contagem regressiva.
- **Programa `scripts/agente.mjs`** (`node scripts/agente.mjs ajuda`): API REST do Firebase (sem SDK; Referer do site
  por causa da chave restrita), lê o permitido para um `Mirror`, monta o estado com `loadFromChanges` e roda
  **as mesmas ações dos botões** (`src/agent/commands.js`, comandos em português com JSON). Grava com
  `currentDocument` (versão lida; conflito = refaz até 3 vezes), aparelho `agente`, nome "Claude" no histórico.
  Credenciais só em variáveis de ambiente (`PANELAI_ASSISTENTE_EMAIL`/`_SENHA`, `PANELAI_CASA` opcional) no ambiente
  das sessões do Claude Code: **nunca** no repositório nem no chat. Depois de gravar algo que aparece na tela, pede a
  imagem ao GitHub (como o app); `--tela` ou `atualizar-tela` grava o pedido em **`meta/agentScreen`
  (`{ requestedAt }`)**, que a publicação soma ao das pessoas (`deviceWithAgentRequest` em schedule.js,
  `s.agentScreenAt` no store). `--simular` não grava.
- Testes: `tests/unit/agent.test.js`; `tests/cloud/run-agent.mjs` (regras e programa nos emuladores) e um passo em
  `run-display.mjs` (pedido do assistente vai para o `pedido` do config.json). Passo a passo do dono: `docs/ASSISTENTE.md`.
- **Para usar numa sessão:** com as variáveis no ambiente, rode `node scripts/agente.mjs <comando> '<json>'`
  (precisa de `npm ci` antes). Prefira `--simular` quando o pedido for ambíguo; mostre o resultado ao dono.

## Recados (1.11.0, 08/12/2026, pedido do dono)

O dono quis escrever e editar os recados fora do editor do display, ter a letra de cada recado e listas "tipo tarefas".

- **Aba Tarefas → Recados** (`#/tarefas/recados`, `?id=` abre o editor daquele recado; `src/pages/tasks/NotesPage.jsx`;
  a barra da semana não aparece nas abas de Tarefas com `route.arg`). Coleção nova **`notes`** (IndexedDB **v7**):
  `{ id, title, format: 'text'|'items', text, items: [{ id, text, done, doneAt }], marker: box|bullet|number|none,
  columns: 1–3, hideDone, style: { font, size, weight, italic, align, valign }, createdAt/By, updatedAt/By }`. Regras puras
  em `src/models/notes.js` (testes `tests/unit/notes.test.js`; limites `MAX_NOTES` 30, texto 600, 30 itens de 120),
  ações em `src/storage/noteActions.js`. Lista = texto opcional acima + itens que se marcam na própria aba (e na tela
  aparecem com ✓, ou somem com `hideDone`). Trocar texto ↔ lista não perde nada (`switchFormat`: cada linha vira item).
- **Letra de cada recado** (`style`): `font` (`'layout'` = a do layout, ou uma de `DISPLAY_FONTS`), `size` (`'auto'` =
  **Ajustar ao card**, padrão, ou 0,85/1/1,3/1,7/2,3 = P/M/G/GG/XG; M = 1,15em, o tamanho do recado antigo), `weight`
  (`'layout'` = destaque do texto do layout, ou 300–900 limitado ao que a fonte tem), `italic`, `align`, `valign`
  (top/center/bottom). "Ajustar ao card" (`fitText` em `src/display/NoteRender.jsx`) é uma busca binária no tamanho da
  letra medida no tamanho **real** do card (independe da escala do editor), refeita com ResizeObserver e quando as
  fontes embutidas carregam (`document.fonts`); o gerador espera `fonts.ready` antes da foto.
- **Card `note`** só guarda `options.noteId` (opção `type: 'note'` no editor = `NoteField` em `DisplayPage.jsx`: escolher
  o recado, link "Editar o texto e a letra", "Escrever um recado novo"). Título do card = nome do recado
  (`cardTitle(card, data.note)`). **Card antigo** (`options.text`/`align`) continua desenhando igual até a aba Recados
  ser aberta: `adoptLegacyNotes` cria o recado `rec_<id do card>` (id fixo: dois aparelhos não duplicam) com
  `LEGACY_NOTE_STYLE` (tamanho M, letra do layout) e troca o card para `noteId`. O layout sugerido "Minimalista" ainda
  cria o card com texto (vira recado ao abrir a aba).
- **Pôr no display:** `PlaceModal` (genérico para imagem e recado) + `src/storage/cardPlacement.js` (`addCardShowing`,
  `showInCard`; `photoActions` usa o mesmo). Prévia no editor do recado com o tamanho do card que o usa (ou um card
  médio, 384 × 108) e a letra base da tela (`cardPixelSize`, `screenBase` em model.js); avisa quando não cabe.
- Marcar item/editar recado pede imagem nova ao GitHub só se o recado está num card (`CARD_CONTENT` em github.js, como
  as imagens). `notes` está em `DISPLAY_STATE_KEYS`, no backup (opcional; antigo sem ela mantém os atuais) e fica em
  "começar do zero". **Regras do Firestore não mudaram** (regra genérica). Testes: tela 14h, nuvem (`run-display.mjs`:
  a conta de tela vê o recado com o item marcado).

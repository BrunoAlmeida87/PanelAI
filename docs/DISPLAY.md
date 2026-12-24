# Tela e-ink pela internet (kit TRMNL 7,5" DIY)

A tela e-ink da casa é o **kit TRMNL 7,5" (OG) DIY da Seeed**: placa XIAO ESP32-S3 Plus, placa
"XIAO ePaper Display Board", tela de 7,5" (800 × 480, preto e branco) e bateria de 2000 mAh.
O kit vem com o programa do TRMNL, que depende do serviço pago deles; o PanelAI **troca esse
programa pelo seu próprio** (feito com o [ESPHome](https://esphome.io), firmware aberto com suporte
oficial da Seeed para este kit). Não é preciso conta nem licença do TRMNL.

> **Configurações abre no Básico (1.16):** lá ficam a bateria da tela, **Atualizar a tela agora**, os
> horários e o layout mostrado. O resto (contas de tela, chave do GitHub, endereço da imagem, botões KEY1 e
> KEY2, conferência de pedidos, bateria no canto) aparece tocando em **Avançado**, no topo da página. Os
> caminhos abaixo marcados com **Avançado** estão lá.

A tela mostra o layout montado na aba **Display** e se atualiza sozinha, **nos horários escolhidos em
Configurações → Tela e-ink**, buscando a imagem pela internet. Fora dos horários, o botão **Atualizar a
tela agora** do site (ou o botão KEY3 do aparelho) atualiza na hora. Os botões **KEY1 e KEY2** mostram,
cada um, outro layout por alguns minutos (ex.: KEY2 = **calendário do mês**, com os compromissos e as
agendas do Google). Nenhum computador da casa precisa
ficar ligado. A tela manda a bateria para o PanelAI e, a partir do programa 1.8.0, **se atualiza
sozinha** quando sai uma versão nova do programa.

## Como funciona

```
 PanelAI (GitHub Pages + Firebase)
        │  o site pede (botão "Atualizar a tela agora" e logo depois de mudanças) e o despertador
        │  do GitHub pede 10 min antes de cada horário: o GitHub entra no site com a CONTA DE TELA
        ▼  (só leitura)
 GitHub Actions ── tira a foto de #/display/tela ──► publica junto com o site, num endereço secreto:
                                                     <site>/tela/<código>/tela.png            (1 bit, 800 × 480)
                                                     <site>/tela/<código>/tela-<horário>.png  (uma por horário)
                                                     <site>/tela/<código>/tela-botao1.png     (KEY1)
                                                     <site>/tela/<código>/tela-botao2.png     (KEY2)
                                                     <site>/tela/<código>/config.json         (horários e pedido)
        ▲
        │  nos horários escolhidos, quando há pedido novo e quando alguém aperta um botão
 Tela e-ink (programa do PanelAI) ── baixa a imagem, mostra e volta a dormir
        │  manda a bateria (Firestore, só o registro dela)       ▲ uma vez por dia: versão nova?
        ▼                                                        │ (branch "firmware" do GitHub)
 Configurações → Tela e-ink: "Bateria da tela: 87%"             └─ se houver, instala sozinha
```

- **Por que o GitHub tira a foto?** A placa da tela é um microcontrolador: não roda navegador nem o
  PanelAI. Ela só desenha uma imagem pronta. O próprio GitHub, que já publica o site, abre a tela
  pronta num navegador sem janela e gera a imagem (`scripts/display-png.mjs --publicar`, no
  workflow `.github/workflows/display.yml`).
- **Por que uma conta de tela?** Para entrar no site, o GitHub precisa de uma conta da casa. A conta
  de tela é **só leitura**: as regras do Firestore não deixam ela alterar nem apagar nada. Se a senha
  dela vazar, os dados da casa continuam protegidos.
- **Por que um endereço secreto?** O GitHub Pages não tem senha por arquivo. A imagem fica num
  endereço com um código aleatório de 32 letras e números, impossível de adivinhar. Quem tiver o
  endereço vê **só a imagem da tela**: não entra no sistema nem altera nada.
- **Quando a imagem é refeita?**
  - **10 minutos antes de cada horário da tela**, pelo **despertador** do próprio GitHub
    (`.github/workflows/despertador.yml`): cada geração, ao terminar, marca a próxima. Assim a tela
    mostra no horário tudo o que mudou até ali, mesmo que ninguém tenha aberto o PanelAI depois da
    mudança. Não precisa da chave do GitHub.
  - Quando o site pede, com a **chave do GitHub** da casa (passo 6): no botão **Atualizar a tela
    agora** e, sozinho, cerca de 1 minuto depois de alguém mudar algo no PanelAI (com o app aberto, no
    máximo uma vez a cada 5 minutos por aparelho; **ao fechar ou trocar de app com mudança pendente, o
    pedido sai na hora**). Se a mudança ainda não tinha chegado à nuvem (internet ruim), o pedido se
    repete quando o app for aberto de novo.
  - A cada 30 minutos pelo agendamento do GitHub, mas só como reserva: na prática ele roda umas 3 vezes
    por dia (o GitHub atrasa ou pula). Serve para religar o despertador se algo o interromper.
- **Por que o despertador?** Antes (até a versão 1.10.1) tudo dependia do app pedir a imagem. Com o
  celular, o pedido às vezes não saía: quem mudava algo poucos minutos depois de outro pedido e fechava
  o app ficava sem pedido (o celular congela o app fechado), e o agendamento do GitHub chegou a ficar
  13 horas sem rodar. A tela trocava de imagem nos horários, mas com os dados velhos.
- **Custo do despertador:** nenhum. Ele espera numa máquina do GitHub quase o dia todo, o que é
  gratuito em repositório **público** (ocupa 1 das 20 máquinas que o GitHub libera ao mesmo tempo; os
  testes e a publicação do site seguem normais). Se o repositório virar privado, ele não espera
  (gastaria os minutos do plano em poucos dias). Roda uma vez por horário da tela (com 7 horários,
  umas 8 vezes por dia, mais as gerações da imagem que ele pede); pedidos do site no meio do caminho
  não criam outro. Um "Despertador" cancelado na lista (ao mudar os horários) é o antigo sendo trocado
  pelo novo. Para desligar: **Actions → Despertador da imagem → … → Disable workflow** (a tela volta a
  depender só dos pedidos do app e do agendamento de reserva).
- **Uma imagem para cada horário.** Cada geração já deixa prontas as imagens dos próximos horários
  (`tela-<horário>.png`), cada uma com os dados do seu dia. Se a última geração foi ontem à noite, a
  tela das 6h mostra mesmo assim o cardápio de hoje. Perto de um horário, a imagem principal também já
  sai "para" ele: uma tela que atualiza à meia-noite mostra o dia novo.
- **Como a tela fica sabendo do "Atualizar a tela agora"?** Ela não fica ligada esperando (gastaria a
  bateria em horas). Das 6h às 23h ela acorda a cada poucos minutos (10, por padrão), lê só o
  `config.json` e, se houver pedido novo, baixa a imagem e redesenha. Senão, volta a dormir sem piscar.

## Configuração (uma vez só)

### 1. Publicar as regras novas do Firestore

As contas de tela precisam das regras desta versão: **Firebase → Firestore Database → Regras**, cole o
arquivo [`firestore.rules`](../firestore.rules) inteiro e clique em **Publicar**.

### 2. Criar a conta de tela

Use **um e-mail só para a tela** (por exemplo, um apelido do seu e-mail, como `seunome+tela@…`, se o
seu provedor aceitar, ou um e-mail novo).

1. Abra o PanelAI numa **janela anônima** (para não sair da sua conta).
2. **Entrar com e-mail e senha** → digite o e-mail da tela e uma senha forte → **Criar conta**.
3. Abra o link de confirmação que chega nesse e-mail. Feche a janela anônima.

### 3. Cadastrar a conta de tela na casa (responsável)

PanelAI → **Configurações → Avançado → Sincronização na nuvem → Contas de tela (só leitura)** → digite o e-mail da
tela → **Adicionar tela**.

### 4. Guardar a conta de tela no GitHub

No repositório: **Settings → Secrets and variables → Actions → New repository secret**:

| Nome | Valor |
|---|---|
| `PANELAI_TELA_EMAIL` | o e-mail da conta de tela |
| `PANELAI_TELA_SENHA` | a senha da conta de tela |

Sem esses dois segredos, o workflow "Imagem do display" não faz nada (e não falha).

### 5. Escolher os horários e ativar o endereço

PanelAI → **Configurações → Tela e-ink**:

1. **Horários de atualização**: adicione um ou mais (ex.: 06:00 e 18:00).
2. **Ativar endereço da imagem** (enquanto não estiver ativado, aparece também no Básico).
3. Confira na aba **Display** se o layout escolhido para o display está no modelo **7,5" — 800 × 480**
   e com as cores **Preto e branco** (a seção Tela e-ink avisa se não estiver).

### 6. Guardar a chave do GitHub (para "Atualizar a tela agora")

A chave deixa o site pedir a imagem nova ao GitHub na hora. Ela só consegue rodar o GitHub Actions do
PanelAI: não mexe no código, nos segredos nem nos dados da casa.

1. PanelAI → Configurações → **Avançado** → Tela e-ink → **Atualizar sem esperar o horário** → **Como criar a chave**
   → **a página do GitHub que cria a chave**. Ela já abre preenchida: nome "PanelAI tela", sem data para
   vencer e com a permissão **Actions: Read and write**.
2. Em **Repository access**, escolha **Only select repositories** e selecione **PanelAI**.
3. Confira em **Permissions**: **Actions** com **Read and write** (o **Metadata** vem junto, só
   leitura). Não precisa de mais nada.
4. **Generate token** → copie a chave (começa com `github_pat_`) → cole no campo **Chave do GitHub** do
   PanelAI → **Salvar chave**.

A chave fica nos dados da casa (as pessoas da casa e a conta de tela leem) e vale para todos os
aparelhos da casa. Ela não vai para os backups (importar um backup ou restaurar a demonstração
mantém a chave que já estava).

### 7. Gerar a primeira imagem

Configurações → Tela e-ink → **Atualizar a tela agora** (ou GitHub → **Actions → Imagem do display →
Run workflow**). Em uns 3 minutos aparece **"Imagem nova publicada às …"** e o botão **Ver imagem
publicada** mostra a imagem.

> O instalador do aparelho e o agendamento de reserva só funcionam depois que esta versão estiver na
> branch `main` (o GitHub só agenda workflows da branch principal, os pedidos do site rodam a versão
> da `main` e o firmware do instalador é publicado a partir dela).

### 8. Instalar o programa do PanelAI na tela (uma vez, pelo cabo USB)

Sem instalar nada no computador: só o **Chrome** ou o **Edge** e um cabo USB-C **de dados**.

1. PanelAI → Configurações → **Avançado** → Tela e-ink → **Instalar o programa na tela** (abre
   `<site>/instalar-tela.html`).
2. Ligue a placa da tela no computador pelo cabo (chave em ON) e clique em **Instalar o PanelAI na
   tela** → escolha o aparelho na lista → marque **Apagar o aparelho** (remove o programa do TRMNL)
   → confirme. Leva 1 a 2 minutos.
   - Deu "Failed to initialize" ou não aparece na lista? Modo de gravação: segure o botão minúsculo
     **B** (BOOT) da plaquinha XIAO, bem ao lado da entrada do cabo USB-C; sem soltar, aperte e solte o
     **RESET** da lateral da placa; solte o B e clique em Instalar de novo (a porta pode mudar de
     nome). No fim da instalação, aperte RESET uma vez se a tela não mudar.
3. **Wi-Fi**: na mesma janela, escolha a rede da casa (2,4 GHz) e a senha.
4. **Visitar o aparelho** (ou abra o `http://…` que aparece na tela) → no campo **Endereço da
   imagem**, cole o endereço de Configurações → **Avançado** → Tela e-ink → **Copiar endereço**.
5. Em poucos segundos a tela mostra o PanelAI. Pode tirar o cabo.

Se a janela fechar antes do Wi-Fi, a própria tela mostra o caminho: no celular, conecte-se à rede
**PanelAI-Tela** (senha `panelai123`), escolha a rede da casa e depois abra o endereço `http://…`
que aparece na tela para colar o endereço da imagem.

**Voltar ao programa do TRMNL** (se um dia quiser): [trmnl.com/flash](https://trmnl.com/flash).

### Atualizar o programa da tela (quando sair uma versão nova)

**A partir da versão 1.8.0, não precisa fazer nada:** uma vez por dia (e sempre que é ligada) a tela
confere se saiu uma versão nova do programa e, se saiu, baixa e instala sozinha pela internet, **sem
perder o Wi-Fi nem o endereço**. Leva perto de 1 minuto; depois ela reinicia e redesenha. Se a versão
nova não conseguir iniciar, o ESP32 volta sozinho para a anterior. Em Configurações → Tela e-ink aparece
a versão que está na tela.

**Da versão 1.7 (ou mais antiga) para a 1.8.0: uma última vez pelo cabo.** Mesmo caminho do passo 8:
**Instalar o programa na tela**, com o cabo USB. **Não precisa** marcar **Apagar o aparelho**. Sem
apagar, o aparelho pode **manter** o Wi-Fi e o endereço da imagem (foi o que aconteceu na tela da casa,
em 30/11/2026): se o instalador não pedir o Wi-Fi e a tela voltar sozinha com o **% da bateria** no canto
de baixo, já está pronto. Se ele esquecer, o instalador pede o Wi-Fi de novo e depois é só colar o
endereço (Configurações → Tela e-ink → **Copiar endereço**) na página do aparelho. Antes, publique as regras novas do Firestore (docs/FIREBASE.md, "Versão 1.8"), para a
bateria aparecer no app.

## Dia a dia

- **Fotos e desenhos na tela**: Display → aba **Imagens** → **Adicionar imagem** (no celular abre a
  galeria ou a câmera; no computador dá para arrastar o arquivo). Pode mandar colorida: o PanelAI diminui
  para no máximo 1000 pontos, guarda em tons de cinza (cerca de 100 a 300 KB por imagem, até 30 imagens)
  e, na tela, desenha em **preto e branco com pontinhos** (pontilhado), que de longe parece cinza. A
  prévia da aba já mostra como fica. **Pôr no display** pergunta **onde**: num card novo (num espaço livre) ou
  no lugar de um card que já está na tela (mesmo lugar e tamanho). Depois, no editor, o card **Imagem** se move e
  muda de tamanho como os outros, e a imagem se ajusta ao card. No
  card: **Encaixe** (preencher cortando as sobras, ou a imagem inteira), **Preto e branco** (pontilhado
  para fotos, pontilhado forte, ou só preto e branco para desenhos e textos), **Clarear/escurecer** e
  **Contraste**. A imagem fica nos dados da casa (nuvem e backup) e quem tiver o endereço secreto da tela
  vê a imagem, como o resto da tela.

- **Recados na tela**: **Tarefas → Recados → Novo recado**. Escreva um **texto** (aviso, lembrete, frase do
  dia) ou uma **lista de itens** que se marcam como tarefas (☐ fechar o gás, ☐ regar as plantas…; com
  quadradinho, bolinha, número ou nada na frente, em 1 a 3 colunas, e opção de tirar da tela os marcados).
  Cada recado tem a **sua letra**: fonte, tamanho (P a XG, ou **Ajustar ao card**, que usa a maior letra em
  que tudo cabe), grossura, itálico, alinhamento e posição no card (em cima, no meio ou embaixo). A prévia
  mostra no tamanho do card de verdade e avisa quando o texto não cabe. **Pôr no display** pergunta onde: num
  card novo ou no lugar de um card que já está na tela. Marcar um item na aba Recados já entra na próxima
  imagem. No editor do Display, o card **Recado** só escolhe qual recado mostrar (e tem o atalho "Editar o
  texto e a letra"). Os recados que estavam escritos dentro do card (versões antigas) passam sozinhos para a
  aba Recados na primeira vez que ela é aberta, com a mesma aparência na tela.

- **Emojis na tela**: nos recados, tarefas, compromissos, cardápio e compras, toque na **carinha** do campo
  de texto (**Pôr emoji**) e escolha (ou busque: "bolo", "chuva", "coração"). Na tela e-ink os emojis saem em
  **preto e branco** (fonte Noto Emoji, embutida no PanelAI), como na prévia do editor; os escritos pelo teclado
  do celular também. O app continua mostrando os emojis coloridos.

- **Atualizar agora**: Configurações → Tela e-ink → **Atualizar a tela agora** (precisa da chave do
  passo 6). A imagem nova fica pronta em uns 3 minutos e a tela mostra na próxima conferência (até 10
  minutos depois, das 6h às 23h; fora desse horário, na primeira conferência a partir das 6h). Na
  hora mesmo: aperte o botão **KEY3** da lateral da placa (o mesmo que acordava o TRMNL); ele baixa a
  imagem publicada mais recente. O KEY3 **não cria** imagem nova: mudou algo no app, espere o "Salvo",
  peça **Atualizar a tela agora** e espere "Imagem nova publicada às …" antes de apertar.
- **Como as comidas aparecem**: nos cards **Cardápio do dia** e **Cardápio da semana**, no editor do
  Display → card → **Como mostrar as comidas**: juntas com "+" (como antes), **em frase** ("arroz, feijão
  e salada"), **uma embaixo da outra com •**, **etiquetas** (cada comida num quadrinho) ou **primeira em
  destaque** (o prato principal grande e o resto embaixo). O que foi escrito com "+" numa refeição só
  também é separado. Layouts sugeridos novos: **Cardápio em lista** e **Hoje e amanhã**.
- **Telas dos botões KEY1 e KEY2**: cada botão tem o seu layout. Na aba **Display**, abra o layout que
  você quer ver de vez em quando e escolha **⋯ → Mostrar no KEY1** (ou **no KEY2**). Apertando o botão,
  a tela mostra esse layout por 10 minutos (5, 10, 15 ou 30, em Configurações → Tela e-ink) e volta
  sozinha para a principal; apertar o mesmo botão de novo volta na hora; apertar o outro troca de tela.
  Nesse meio-tempo, horários e pedidos esperam. Botão sem layout só atualiza a tela, como o KEY3. O
  layout precisa ter o mesmo tamanho do principal. Se um botão ficar preso (acordando a tela sem parar),
  o aparelho para de ouvir KEY1 e KEY2 por 6 horas para poupar a bateria.
- **Calendário do mês no KEY2**: na aba Display, **⋯ → Novo layout**, depois **Layouts sugeridos →
  Calendário** e **⋯ → Mostrar no KEY2**. O card **Calendário do mês** mostra, em cada dia, os
  aniversários (★, com a idade), os compromissos (com o horário), os eventos das agendas do Google e as
  tarefas da casa (□); dá para escolher o mês atual ou "esta semana e as próximas 4", se a semana começa
  no domingo ou na segunda e o que aparece. Os compromissos e aniversários se escrevem em **Tarefas →
  Calendário**.
- **Agendas do Google**: em **Tarefas → Calendário → Agendas do Google**, cole o **Endereço secreto no
  formato iCal** de cada agenda (Google Agenda no computador → ⋮ da agenda → Configurações e
  compartilhamento → Integrar agenda). Cada pessoa da casa pode ligar a sua (até 5). Quem lê a agenda é o
  GitHub, na hora de gerar a imagem (o navegador não consegue: o Google não libera), então os eventos do
  Google aparecem só na tela e-ink, e um evento novo aparece na próxima imagem (horário, mudança no
  PanelAI ou "Atualizar a tela agora"). O endereço dá acesso de leitura à agenda inteira: fica nos dados
  da casa (pessoas da casa e conta de tela), não vai para os backups e é escondido dos logs do GitHub.
  Se vazar, use **Redefinir** no Google e ligue de novo.
- **Mudar os horários**: Configurações → Tela e-ink. Com a chave salva, o `config.json` novo sai em
  poucos minutos e o aparelho passa a seguir os horários novos na próxima vez que acordar (na próxima
  conferência ou, com a conferência desligada, em até 6 horas). Para valer na hora, aperte o **botão**
  do aparelho.
- **Mudar o que aparece**: aba **Display**. O layout marcado "no display" é o que vai para a tela. Com
  a geração automática ligada (padrão), as imagens de cada horário são refeitas logo depois; a tela
  muda no próximo horário.
- **Clima na tela**: aba **Display** → **Adicionar card** → **Clima** (ou o layout sugerido "Cozinha
  com clima"). Nas opções do card, busque a cidade e escolha quantas horas de chance de chuva (de 1 em 1,
  2 em 2 ou 3 em 3 horas) e quantos dias de previsão mostrar. A previsão vem do **Open-Meteo** (grátis,
  sem cadastro) no momento em que a imagem é gerada; se o serviço falhar, a tela mostra a última
  previsão guardada (com o horário dela) ou "Previsão indisponível agora".
- **Lista de compras na tela**: o card **Lista de compras** mostra a lista da aba Compras (o que falta
  primeiro; os comprados ficam com ✓ até o tempo escolhido no card).
- **Estoque na tela**: **Adicionar card → Estoque** mostra o que tem em casa (aba Estoque), por grupo. Nas
  opções do card dá para escolher quais grupos aparecem (ex.: só os de comida, para montar o cardápio) e se
  fica "Grupo: item, item" na mesma linha ou um item por linha.
- **Atividades Montessori do dia** (só com a aba Montessori ligada em Configurações → Preferências; desde a
  1.14 ela vem desligada e o card e o layout Família não aparecem): na aba Display, **Adicionar card →
  Montessori de hoje** (ou o layout sugerido **Família**). Mostra o nome e a idade da criança e as atividades do dia, com as já
  registradas marcadas. A lista é a mesma da aba Montessori: muda quando alguém toca em
  "Novas sugestões", "Trocar" ou "Incluir", e as marcações aparecem na próxima atualização da tela.
- **Conferência de pedidos e bateria**: Configurações → Tela e-ink → **A tela confere se houve
  pedido** (a cada 5, 10, 15 ou 30 minutos, ou não confere). Cada conferência deixa a tela acordada por
  alguns segundos. Estimativas com a bateria de 2000 mAh: a cada 10 minutos, 1 a 2 meses; a cada 30,
  bem mais; sem conferir, vários meses. Ligada no cabo USB, tanto faz.
- **Modo de configuração** (trocar o endereço ou o Wi-Fi): **segure o KEY3 por 5 segundos**. A tela
  mostra as instruções e o aparelho fica acordado por até 15 minutos.
- **Bateria**: o canto de baixo, à direita, mostra um ícone pequeno e o percentual (ex.: 87%),
  medido na hora em que a tela atualizou. É uma estimativa pela tensão da bateria; ligada no USB, marca
  100%. Carregue pelo USB-C quando estiver baixa. A partir do programa 1.8.0 a bateria aparece também
  em **Configurações → Tela e-ink** ("Bateria da tela: 87% · última notícia"), com aviso abaixo de 20% e
  quando a tela passa mais de 9 horas sem dar notícia (sem Wi-Fi, sem bateria). A tela manda a bateria
  sempre que redesenha e, fora isso, a cada 3 horas no máximo. Precisa das regras da versão 1.8 no
  Firestore e de alguém da casa abrir **Configurações → Tela e-ink** uma vez (é o app que cria o
  registro da tela; a tela só atualiza, então ninguém de fora consegue criar registros). Depois de
  **Trocar endereço**, abra essa página de novo. Com o App Check em "Aplicar", a tela não consegue
  mandar (o resto funciona igual).
- **Esconder a bateria da tela** (programa 1.8.1, que chega sozinho): Configurações → Tela e-ink →
  desligue **Mostrar a bateria no canto da tela**. Vale na próxima vez que a tela redesenhar (aperte o
  KEY3 ou use **Atualizar a tela agora**). A tela continua mandando a bateria para o app.
- **Aviso de bateria baixa**: quando a tela manda uma bateria **abaixo de 15%**, o app mostra uma janela
  na frente de tudo para quem é da casa (em qualquer aparelho com o app aberto). **Entendi** fecha; neste
  aparelho o aviso só volta depois de 24 horas, se continuar baixa, ou numa nova queda depois de carregar.
- **Trocar o endereço** (se vazou): Configurações → Tela e-ink → **Trocar endereço**. O endereço antigo
  para de funcionar na próxima publicação. Depois, segure o KEY3 por 5 segundos e cole o
  novo endereço na página dele.
- **Desligar a publicação**: Configurações → Tela e-ink → **Desligar**. A tela continua mostrando a
  última imagem.

## Como o aparelho decide quando acordar

O relógio interno do ESP32 atrasa ou adianta um pouco durante o sono, então o aparelho não dorme 24
horas de uma vez (regras em `esphome/panelai_tela.h`, testadas no CI):

- dorme no máximo **6 horas** seguidas; ao acordar no meio do caminho, conecta no Wi-Fi, acerta o
  relógio pela internet e relê o `config.json` (a tela não pisca);
- das 6h às 23h (no fuso da casa) acorda também a cada **N minutos** (escolhido no site) para conferir
  pedidos: se o `pedido` do `config.json` mudou desde a última imagem, baixa e redesenha;
- a **última soneca** antes de um horário dura no máximo 1 hora, para acordar na hora certa;
- **KEY1/KEY2** (com layout escolhido): baixa `tela-botao1.png` / `tela-botao2.png`, mostra e dorme
  até o fim do tempo escolhido; ao acordar, baixa a principal de novo;
- uma vez por dia (e ao ser ligado) confere o `manifest.json` do branch `firmware`: versão diferente
  da sua → instala e reinicia;
- no horário (ou quando o botão é apertado, quando é ligado ou quando há pedido): baixa a imagem,
  redesenha e dorme de novo. Escolhe a imagem do horário mais recente que já chegou
  (`tela-<horário>.png`) se ela for mais nova que a principal (`tela.png`); se faltar, usa a principal;
- **sem Wi-Fi ou sem imagem**: tenta de novo em 5, 10, 20 e depois a cada 30 minutos. A tela continua
  mostrando a última imagem (e-ink não precisa de energia para manter a imagem);
- a agenda fica guardada na memória do aparelho: se a internet cair, ele segue os próximos horários
  que já conhecia;
- se algo travar, ele volta a dormir sozinho depois de 2 minutos e meio acordado.

## Segurança e privacidade

| O quê | Como fica protegido |
|---|---|
| Dados da casa | Login e regras do Firestore. A conta de tela só lê: não grava, não apaga e não mexe na casa (testado em `npm run test:cloud`). |
| Senha da conta de tela | Só nos segredos do GitHub (cifrados; o GitHub esconde o valor nos logs). Não vai para o código nem para o aparelho. |
| Endereço da imagem | Código aleatório de ~190 bits, guardado nas configurações da casa e na memória do aparelho. O script esconde o código dos logs do GitHub e o artefato com a imagem é apagado logo depois da publicação. |
| Chave do GitHub | Só a permissão "Actions: Read and write", só no repositório PanelAI: roda e vê as execuções do GitHub Actions, sem acesso ao código, aos segredos nem aos dados da casa. Fica nos dados da casa (pessoas da casa e conta de tela leem), aparece só mascarada (`github_pat_…abcd`) e não vai para os backups. Vazou? Apague em GitHub → Settings → Developer settings → Personal access tokens e crie outra. |
| Imagens | Ficam nos dados da casa (registro `photos`, só pessoas da casa e a conta de tela leem), já diminuídas e em tons de cinza. As regras do Firestore não mudaram: elas já aceitavam coleções novas com registros de até ~1 MB. |
| Clima | O navegador que gera a imagem pede a previsão ao Open-Meteo só com a latitude/longitude da cidade escolhida (sem nome, e-mail ou dados da casa). |
| Programa do aparelho | Público e sem segredos (Wi-Fi e endereço ficam só na memória do aparelho). Publicado pelo CI no branch `firmware`. |

Riscos que continuam existindo, e o que fazer:

- **Quem tiver o endereço vê a imagem da tela.** Coloque no display só o que pode aparecer na
  cozinha. Se o endereço vazar, use **Trocar endereço**.
- A página do aparelho (`http://<ip>`) não tem senha. Ela só existe enquanto o aparelho está
  acordado (segundos, ou o modo de configuração) e só na rede da casa.
- O repositório é público: durante cerca de um minuto a cada publicação, o artefato da execução existe
  antes de ser apagado. Para fechar também essa janela, o repositório pode ficar privado (o GitHub
  Pages em repositório privado exige um plano pago do GitHub).
- **App Check** (opcional, docs/FIREBASE.md passo 7.3): se for ativado com "Aplicar", o navegador do
  GitHub precisa de um token de depuração. Crie em **App Check → Apps → ⋮ → Gerenciar tokens de
  depuração** e guarde como segredo `PANELAI_APPCHECK_DEBUG_TOKEN`.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| A tela mostra "MAC … not registered – visit trmnl.com/go/byod" | É o programa do TRMNL. Instale o do PanelAI (passo 8); não precisa da licença do TRMNL. |
| "Ainda não há imagem neste endereço" | Confira os segredos do passo 4 e rode **Actions → Imagem do display → Run workflow**. Veja o log da execução. |
| Execução falha com "login recusado" | E-mail ou senha errados nos segredos do GitHub. |
| "a conta de tela ainda não confirmou o e-mail" | Abra o link de confirmação que chegou no e-mail da tela. |
| "a conta de tela não está cadastrada na casa" | Passo 3 (Contas de tela) e passo 1 (regras publicadas). |
| O instalador não encontra o aparelho | Cabo de dados (não só de carga), Chrome/Edge no computador, e o truque BOOT + RESET do passo 8. |
| "A chave do GitHub é inválida ou venceu" | Crie outra chave (passo 6) e salve em Configurações → Tela e-ink → Trocar. |
| "…não tem permissão para rodar o workflow" ou "…não tem acesso ao repositório" | Ao criar a chave, escolha o repositório PanelAI (Only select repositories) e Actions: Read and write. |
| "A imagem pedida ainda não saiu" | O GitHub está lento ou com problemas. Veja a aba **Actions** do repositório (execução "Imagem do display") e tente de novo. |
| A imagem saiu, mas a tela não mudou | A tela confere pedidos das 6h às 23h, a cada N minutos (Configurações → Tela e-ink). Com a versão 1.4 do programa, ela não confere: reinstale (seção "Atualizar o programa da tela"). Na hora: aperte o botão KEY3. |
| Imagem cortada ou com sobra | O layout não está em 7,5" — 800 × 480. Ajuste na aba Display. |
| Partes somem ou viram borrões pretos | Use as cores "Preto e branco" no layout. |
| A página do aparelho mostra "Não foi possível baixar a imagem" | Endereço colado errado: segure o botão 5 s e cole de novo (Configurações → Tela e-ink → Copiar endereço). |
| A tela não atualiza | Aperte o botão. Se não mudar, segure 5 s para ver as instruções e a situação (Wi-Fi, endereço). |
| Mudei algo e a tela, no horário, não mostrou | Espere o "Salvo" no app. Mudanças feitas até 10 minutos antes do horário entram pelo despertador; depois disso, depende do pedido do app (com a chave do GitHub). Veja em **Actions** se a execução "Despertador da imagem" está esperando (amarela) e se a "Imagem do display" rodou uns 10 minutos antes do horário. |
| O GitHub parou de gerar a imagem depois de meses | O GitHub desativa agendamentos de repositórios parados há 60 dias. O workflow tenta se manter ativo; se mesmo assim parar, reative em **Actions → Imagem do display → Enable workflow**. |

## Para desenvolvedores

| Peça | Arquivo |
|---|---|
| Agenda (horários, fuso, próximas atualizações, `config.json`) | `src/display/schedule.js` (testes: `tests/unit/schedule.test.js`) |
| Seção Configurações → Tela e-ink (botão "Atualizar a tela agora", chave do GitHub, bateria, tela do botão) | `src/pages/settings/DisplayDeviceSection.jsx` |
| Calendário (compromissos, aniversários, grade do mês) | `src/models/calendar.js` (testes: `tests/unit/calendar.test.js`), aba em `src/pages/tasks/CalendarView.jsx`, ações em `src/storage/calendarActions.js`, card `calendar` em `src/display/DisplayRender.jsx` |
| Emojis (botão "Pôr emoji", lista, busca; preto e branco na tela) | `src/components/EmojiField.jsx`, regras em `src/utils/emoji.js` (testes: `tests/unit/emoji.test.js`), lista em `src/data/emojis.json` (`npm run emojis` = `scripts/emojis.mjs`), na tela `src/display/monoEmoji.js` + `EMOJI_FONT` em `src/display/model.js` |
| Recados (texto ou lista de itens, letra de cada recado, "ajustar ao card") | `src/models/notes.js` (testes: `tests/unit/notes.test.js`), ações em `src/storage/noteActions.js`, aba em `src/pages/tasks/NotesPage.jsx`, card `note` em `src/display/NoteRender.jsx`; "Pôr no display" em `src/pages/display/PlaceModal.jsx` + `src/storage/cardPlacement.js` |
| Agendas do Google (endereço iCal, leitura do .ics com repetições e fusos) | `src/display/ical.js` (testes: `tests/unit/ical.test.js`); o gerador baixa (`loadAgendas` em `scripts/display-png.mjs`) e entrega à tela pronta (`window.__panelaiAgendas`, `useExternalAgendas` em `DisplayPage.jsx`) |
| Bateria e versão mandadas pela tela (regras puras) | `src/display/status.js` (testes: `tests/unit/status.test.js`); leitura em `src/cloud/cloud.js` (`watchScreenStatus`); gravação permitida em `firestore.rules` (`telaStatus`) |
| Pedido ao GitHub, geração automática (regras puras) | `src/display/github.js` (testes: `tests/unit/github.test.js`) |
| Ações (salvar a chave em `meta/github`, pedir a imagem) | `src/storage/displayActions.js` |
| Geração automática depois de mudanças | `src/components/ScreenAutoUpdate.jsx` (ouve `onPersist` do `src/storage/store.js`) |
| Tela pronta (`#/display/tela?exato=1&publicar=1&momento=<epoch>`) | `src/pages/DisplayPage.jsx` (`DisplayScreen`) |
| Tarefas fixas aparecem no display sem gravar nada | `src/display/data.js` |
| Conta de tela (só leitura) | `firestore.rules`, `src/cloud/cloud.js`, `src/cloud/session.js`, `src/pages/ViewerNotice.jsx` |
| Gerador da imagem (PNG 1 bit sem dependências) | `scripts/display-png.mjs`, `scripts/lib/png.mjs` |
| Publicação (pedidos do site, despertador e reserva a cada 30 min) | `.github/workflows/display.yml` |
| Despertador (gera 10 min antes de cada horário; regra pura `nextPrepareTime` em `schedule.js`) | `.github/workflows/despertador.yml` |
| Programa do aparelho (ESPHome) | `esphome/panelai-tela.yaml` + regras em `esphome/panelai_tela.h` (testes: `esphome/testes/`) + botões KEY1/KEY2 em `esphome/panelai_hw.h` |
| Compilação e publicação do firmware | `.github/workflows/esphome.yml` (branch `firmware`: `manifest.json` + `panelai-tela.factory.bin` para o instalador + `panelai-tela.ota.bin` para a atualização sozinha). **Mudou o firmware? Suba `version` no YAML**: o aparelho só se atualiza quando a versão do manifest é diferente da sua. |
| Instalador pelo navegador (ESP Web Tools) | `public/instalar-tela.html` |
| Teste de ponta a ponta da publicação | `tests/cloud/run-display.mjs` (em `npm run test:cloud`) |

Pinos da placa (kit TRMNL 7,5" DIY: XIAO ESP32-S3 Plus + XIAO ePaper Display Board), conferidos na
documentação da Seeed e no firmware do TRMNL: SPI CLK GPIO7 / MOSI GPIO9; tela CS GPIO44, DC GPIO10,
RESET GPIO38, BUSY GPIO4 (invertido); botões KEY1 = D1 GPIO2, KEY2 = D2 GPIO3, KEY3 = D4 GPIO5 (o que acorda); bateria
GPIO1 com o circuito ligado pelo GPIO6.

Contrato do `config.json` (versão 4), lido pelo aparelho — mudar um campo exige mudar o firmware também
(e subir `DEVICE_CONFIG_VERSION`):

```json
{
  "versao": 4,
  "gerado": 1764136020,
  "referencia": 1764136800,
  "horarios": ["06:00", "18:00"],
  "fuso": "America/Sao_Paulo",
  "proximas": [1764136800, 1764180000],
  "pedido": 1764135900,
  "conferir_cada": 600,
  "conferir": [1764136800, 1764198000, 1764223200, 1764284400],
  "botao1": 0,
  "botao2": 1,
  "botao_por": 600,
  "relatorio": "https://firestore.googleapis.com/v1/projects/<projeto>/databases/(default)/documents:commit",
  "relatorio_doc": "projects/<projeto>/databases/(default)/documents/households/<casa>/telaStatus/<código>",
  "bateria_tela": 1,
  "largura": 800,
  "altura": 480
}
```

`gerado`: quando a imagem foi feita; `referencia`: o instante que a `tela.png` representa;
`proximas`: próximas atualizações em segundos UTC (até 24), já convertidas do fuso da casa, cada uma
com a sua imagem `tela-<horário>.png`; `pedido`: último "Atualizar a tela agora" (0 = nunca; a tela
redesenha quando muda); `conferir_cada`: de quanto em quanto tempo conferir pedidos, em segundos
(0 = não confere); `conferir`: janelas `[início, fim, …]` das 6h às 23h dos próximos 8 dias;
`botao1` / `botao2`: 1 = `tela-botao1.png` / `tela-botao2.png` publicada (o KEY1 / KEY2 mostra ela),
0 = aquele botão só atualiza;
`botao_por`: segundos que a tela do botão fica; `relatorio` e `relatorio_doc`: para onde a tela manda
a bateria (vazio = não manda); `bateria_tela`: 1 = desenha a bateria no canto da tela, 0 = não desenha
(sem o campo = desenha). A versão 1 não tinha `pedido`, `conferir_cada` nem `conferir`; a versão 2
não tinha os campos do botão e da bateria; a versão 3 não tinha `bateria_tela`. Programas antigos ignoram
os campos novos.

Compilar e gravar o firmware sem o instalador (com o ESPHome no computador):

```bash
pip install esphome==2026.11.0
esphome run esphome/panelai-tela.yaml      # com a placa no USB
g++ -std=c++17 -I esphome esphome/testes/panelai_tela_teste.cpp -o /tmp/t && /tmp/t   # regras do aparelho
```

Rodar o gerador da imagem contra o site publicado, no seu computador (precisa da conta de tela):

```bash
PANELAI_TELA_EMAIL=… PANELAI_TELA_SENHA=… node scripts/display-png.mjs --publicar /tmp/saida
```

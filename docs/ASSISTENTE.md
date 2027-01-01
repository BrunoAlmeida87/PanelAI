# Assistente (Claude) lançando dados no PanelAI

Com isto ligado, você pode pedir numa sessão do Claude Code coisas como "lança o cardápio de hoje",
"põe leite e pão na lista de compras", "marca a tarefa Lavar roupa como feita" ou "atualiza a tela",
e o Claude grava direto na casa. A tela e-ink mostra a mudança como se alguém tivesse mexido no app.

Ele usa **uma conta só dele**, cadastrada na casa como **assistente**, com permissão limitada pelas
regras de segurança do Firebase (`firestore.rules`). A senha dessa conta **nunca** vai para o
repositório nem para o chat: fica nas configurações do ambiente das sessões do Claude Code.

## O que o assistente pode e não pode fazer

| Pode | Não pode |
|---|---|
| Ver e lançar o **cardápio** (escrever, trocar, "fora de casa", limpar uma refeição ou o dia) | Apagar semanas do cardápio |
| Ver, criar e mudar **tarefas** (feita, adiar, mudar de dia, pendência, comentário, apagar) | Mexer nas **configurações** (horários da tela, fuso, grupos do estoque…) |
| **Compras e estoque**: pôr na lista, "comprei", "acabou", pôr e tirar do estoque, limpar comprados | Criar ou renomear **grupos** do estoque (só pelo app) |
| **Recados**: escrever, mudar, marcar itens, apagar, e **pôr um recado no lugar de um card** do display (e voltar o card de antes) | **Criar ou apagar layouts** do display |
| **Calendário**: compromissos e aniversários | Ver ou mudar as **agendas do Google** (endereços secretos) |
| Pedir **"atualizar a tela agora"** | Ver **fotos**, **crianças** ou registros **Montessori** |
| Ler as configurações (para saber o fuso e os grupos) e a chave do GitHub (que só tem permissão de "Actions", para pedir a imagem) | Mudar as **pessoas da casa**, as contas de tela ou a chave do GitHub; virar pessoa da casa |

Tudo o que ele grava fica com o nome **Claude** no histórico (ex.: "Claude marcou como feita") e com
o e-mail dele no registro. Você pode remover o assistente a qualquer momento (veja no fim).

Um cuidado: como ele lê as configurações, ele também vê o código do endereço secreto da imagem da tela.
Esse código só permite **ver** a imagem (não mexe em nada).

## Passo a passo (uma vez só, ~15 minutos)

A ordem importa: primeiro a versão nova do site, depois as regras, depois a conta.

### 1. Publicar a versão nova do PanelAI

Junte esta mudança na `main` (o GitHub publica o site sozinho em alguns minutos). Ela traz a seção
**Assistente** em Configurações e faz a tela e-ink obedecer ao "atualizar a tela" do assistente.

### 2. Publicar as regras novas no Firebase

1. Abra o [console do Firebase](https://console.firebase.google.com/) → projeto **house-management-2c5a9**.
2. **Firestore Database → Regras**.
3. Apague tudo, cole o conteúdo **inteiro** do arquivo [`firestore.rules`](../firestore.rules) e toque em **Publicar**.

Sem isso, o resto do app continua funcionando igual; só "Adicionar assistente" mostra
"Sem permissão no Firestore".

### 3. Criar a conta do assistente

Use um e-mail **só para o assistente**, que você consiga abrir para confirmar. Pode ser um Gmail novo
(ex.: `panelai.assistente@gmail.com`). Não use o e-mail de uma pessoa da casa nem o da conta de tela.

1. Abra o PanelAI numa **janela anônima** (para não sair da sua conta).
2. Na tela de entrar, toque em **Entrar com e-mail e senha**, preencha esse e-mail e uma **senha forte e
   só dela** (não reaproveite senha de nada) e toque em **Criar conta**.
3. Abra o e-mail de confirmação e toque no link. **Sem confirmar o e-mail, o Firebase não deixa a conta
   ler nada.**
4. Feche a janela anônima. O app vai dizer que esse e-mail não é de nenhuma casa: é assim mesmo.

### 4. Cadastrar o assistente na casa

No seu PanelAI (como responsável): **Configurações → Nuvem → Assistente (Claude) → Adicionar
assistente**, com o e-mail do passo 3.

### 5. Guardar o e-mail e a senha nas sessões do Claude Code

1. Em [claude.ai/code](https://claude.ai/code), abra uma sessão do PanelAI.
2. Na barra de cima da sessão, toque no nome do **ambiente** → **Editar**.
3. Em **Variáveis de ambiente**, acrescente duas linhas:

   ```
   PANELAI_ASSISTENTE_EMAIL=o-email-do-passo-3
   PANELAI_ASSISTENTE_SENHA=a-senha-do-passo-3
   ```

4. Salve. As sessões **novas** desse ambiente já leem as variáveis.

> **Por que aqui e não no chat:** o que se escreve no chat fica guardado na conversa. As variáveis
> ficam nas configurações do ambiente, que só quem edita o ambiente vê. Se o ambiente for
> compartilhado com a organização, outras pessoas que usam o mesmo ambiente também conseguiriam ler:
> prefira um ambiente **pessoal**. Mesmo se a senha vazar, a conta só faz o que está na tabela acima,
> e você corta o acesso na hora (veja abaixo).

### 6. Testar

Numa sessão nova, peça: "mostre o cardápio de hoje no PanelAI". O Claude roda
`node scripts/agente.mjs ver-cardapio '{"data":"hoje"}'` e mostra o resultado.

## Como desligar

- **Na hora:** Configurações → Nuvem → Assistente → lixeira. A conta perde o acesso imediatamente.
- Apague as duas variáveis do ambiente (passo 5).
- Se quiser, apague a conta em Firebase → **Authentication → Usuários**.

## Comandos (para o Claude e para quem quiser rodar à mão)

```
node scripts/agente.mjs ajuda
node scripts/agente.mjs <comando> '<dados em JSON>' [--simular] [--tela]
```

- `--simular`: mostra o que seria gravado e não grava nada.
- `--tela`: depois de gravar, pede "atualizar a tela agora". Sem isso, as mudanças que aparecem na
  tela pedem uma imagem nova ao GitHub (como o app faz), e a tela mostra no próximo horário.
- Datas: `hoje`, `amanhã`, `ontem`, `quinta`, `17/12`, `2026-12-17` (o fuso é o da tela e-ink da casa).
- Refeições: `café`, `almoço`, `lanche`, `jantar`.

| Comando | Exemplo de dados |
|---|---|
| `ver-cardapio` | `{"data":"hoje"}` ou `{"semana":true}` |
| `cardapio` | `{"data":"hoje","refeicoes":{"café":["bolinho","mamão"],"almoço":["arroz","feijão","frango"],"lanche":"fruta","jantar":"almoço"}}` — cada comida vira um item da refeição, como no app (texto com "+" também se separa); `"jantar":"almoço"` copia o almoço; `"modo":"acrescentar"` junta com o que já estava (o padrão é substituir); `"fora":true` = fora de casa |
| `cardapio-limpar` | `{"data":"hoje","refeicao":"jantar"}` (sem refeição = o dia todo) |
| `ver-tarefas` | `{"data":"amanhã"}` ou `{"semana":true}` |
| `tarefa` | `{"titulo":"Lavar roupa","data":"sábado","categoria":"Roupas","responsavel":"Ana"}` |
| `tarefa-feita` | `{"titulo":"Lavar roupa","data":"hoje"}` (`"feita":false` desmarca) |
| `tarefa-adiar` / `tarefa-mudar-dia` | `{"titulo":"Lavar roupa","para":"amanhã","motivo":"chuva"}` |
| `tarefa-editar` / `tarefa-pendencia` / `tarefa-comentar` / `tarefa-apagar` | `{"titulo":"...","texto":"..."}` |
| `ver-compras` / `ver-estoque` | `{}` |
| `comprar` / `estoque` | `{"itens":["leite","pão"],"grupo":"Outros"}` |
| `comprei` / `acabou` | `{"itens":["leite"]}` |
| `tirar` | `{"itens":["arroz"],"de":"estoque"}` |
| `limpar-comprados` | `{}` |
| `ver-recados` / `recado` / `recado-item` / `recado-apagar` | `{"titulo":"Mercado","itens":["ovos","café"]}` |
| `ver-calendario` / `compromisso` / `compromisso-apagar` | `{"titulo":"Pediatra","data":"20/12","hora":"15h"}` |
| `ver-display` | `{}` — os cards do layout que está na tela, com o id de cada um |
| `display-recado` | `{"recado":"Feliz Natal","card":"cardápio"}` — o card passa a mostrar o recado, no mesmo lugar e tamanho; o card de antes fica guardado nele |
| `display-contagem` | `{"card":"imagem","data":"01/01","texto":"para 2027","no_dia":"Feliz 2027! 🎆"}` — o card vira uma contagem regressiva ("Faltam 3 dias para 2027"), no mesmo lugar; data sem o ano que já passou = a do ano que vem; `"todo_ano":true` para aniversários; com `"embaixo":4` o card **diminui** 4 linhas e a contagem entra no espaço de baixo (o `display-voltar` na contagem tira ela e devolve o tamanho); `"horas":true` = na véspera mostra horas e minutos e a tela atualiza de 10 em 10 minutos; `"sozinho":true` deixa só a contagem na tela (o `display-voltar` devolve os outros cards) |
| `display-voltar` | `{"card":"card_…"}` — devolve o card de antes, com todas as opções (desfaz o `display-recado`) |
| `atualizar-tela` | `{}` |

## Como funciona (para quem mexe no código)

- `firestore.rules`: lista `agentEmails` na casa (até 2, fora das pessoas e das contas de tela; só o
  responsável muda) e as funções `agentReads`, `agentWrites`, `agentUpdates` (layouts do display: só
  alterar os que existem, desde a 1.15) e `agentDeletes`.
- `scripts/agente.mjs`: entra pela API REST do Firebase (sem o SDK), lê só o que pode, monta o
  estado como o app (`src/storage/store.js`) e roda o comando com as **mesmas ações dos botões do
  app** (`src/agent/commands.js`). Grava no mesmo formato (`src/cloud/layout.js`, marcações com o
  aparelho `agente`) e com a condição "ninguém mudou isso enquanto eu fazia" (se mudou, refaz com os
  dados novos, até 3 vezes).
- "Atualizar a tela": o assistente não grava as configurações, então o pedido fica em
  `meta/agentScreen` e a publicação usa o mais recente entre ele e o das pessoas
  (`deviceWithAgentRequest` em `src/display/schedule.js`).
- Regras puras em `src/agent/agent.js` (testes `tests/unit/agent.test.js`); regras do Firebase e o
  programa testados nos emuladores em `tests/cloud/run-agent.mjs` (`npm run test:cloud`).

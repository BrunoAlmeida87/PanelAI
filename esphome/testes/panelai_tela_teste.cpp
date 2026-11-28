// Testes das regras do aparelho (esphome/panelai_tela.h), sem hardware.
// Rodar: g++ -std=c++17 -Wall -Wextra -Werror -I esphome esphome/testes/panelai_tela_teste.cpp -o /tmp/t && /tmp/t

#include "panelai_tela.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>

using namespace panelai;

static int falhas_teste = 0;
#define CONFERE(cond)                                                       \
  do {                                                                      \
    if (!(cond)) {                                                          \
      std::fprintf(stderr, "FALHOU (linha %d): %s\n", __LINE__, #cond);   \
      falhas_teste++;                                                       \
    }                                                                       \
  } while (0)

// 25/11/2026 10:00 em São Paulo = 13:00 UTC
constexpr uint32_t AGORA = 1795611600u;
constexpr uint32_t H = 3600;

static Agenda agenda(std::initializer_list<uint32_t> v) {
  Agenda a{};
  size_t i = 0;
  for (auto t : v) a[i++] = t;
  return a;
}

int main() {
  // Relógio
  CONFERE(!hora_valida(0));
  CONFERE(hora_valida(AGORA));
  CONFERE(chegou_a_hora(AGORA, AGORA + 60));    // 1 min antes: já é a hora
  CONFERE(!chegou_a_hora(AGORA, AGORA + 600));  // 10 min antes: ainda não
  CONFERE(!chegou_a_hora(AGORA, 0));
  CONFERE(!chegou_a_hora(100, 50));             // sem relógio, nunca

  // Próximo horário ignora o que já passou e o que está na folga
  const Agenda a = agenda({AGORA - H, AGORA + 60, AGORA + 8 * H, AGORA + 20 * H});
  CONFERE(proximo_horario(AGORA, a) == AGORA + 8 * H);
  CONFERE(proximo_horario(0, a) == 0);
  CONFERE(proximo_horario(AGORA, Agenda{}) == 0);

  // Longe do horário: dorme até 1 h antes (no máximo 6 h por vez)
  {
    const Soneca s = calcular_soneca(AGORA, agenda({AGORA + 20 * H}), false, true, 0);
    CONFERE(s.segundos == SALTO_MAX);
    CONFERE(s.alvo == AGORA + 20 * H);
  }
  {
    const Soneca s = calcular_soneca(AGORA, agenda({AGORA + 3 * H}), false, false, 0);
    CONFERE(s.segundos == 2 * H);  // acorda 1 h antes para acertar o relógio
  }
  // Perto do horário (até 1 h 05): dorme direto até ele
  {
    const Soneca s = calcular_soneca(AGORA, agenda({AGORA + 40 * 60}), false, false, 0);
    CONFERE(s.segundos == 40 * 60);
    CONFERE(s.alvo == AGORA + 40 * 60);
  }
  // Sem horários: relê a agenda a cada 6 h
  {
    const Soneca s = calcular_soneca(AGORA, Agenda{}, false, false, 0);
    CONFERE(s.segundos == SALTO_MAX && s.alvo == 0);
  }
  // Sem relógio e sem falha: 30 min
  {
    const Soneca s = calcular_soneca(0, agenda({AGORA + H}), false, false, 0);
    CONFERE(s.segundos == SEM_HORA && s.alvo == 0);
  }
  // Sem relógio e a atualização falhou: tenta em 5 min e continua pendente quando o relógio acertar
  {
    const Soneca s = calcular_soneca(0, agenda({AGORA + H}), true, true, 1);
    CONFERE(s.segundos == 300 && s.alvo == 1);
    CONFERE(!chegou_a_hora(300, s.alvo));
    CONFERE(chegou_a_hora(AGORA, s.alvo));
  }
  // Atualização falhou: fica pendente (alvo = agora) e tenta em 5, 10, 20, 30, 30 min
  {
    const uint32_t esperado[] = {300, 600, 1200, 1800, 1800};
    for (uint8_t f = 1; f <= 5; f++) {
      const Soneca s = calcular_soneca(AGORA, agenda({AGORA + 8 * H}), true, true, f);
      CONFERE(s.segundos == esperado[f - 1]);
      CONFERE(s.alvo == AGORA);
      CONFERE(chegou_a_hora(AGORA + s.segundos, s.alvo));  // ao acordar, tenta de novo
    }
  }
  // Acordada no meio do caminho sem Wi-Fi: não perde o horário (espera curta, mesmo alvo)
  {
    const Soneca s = calcular_soneca(AGORA, agenda({AGORA + 20 * 60}), true, false, 1);
    CONFERE(s.segundos == 300 && s.alvo == AGORA + 20 * 60);
  }
  // Horário logo depois da folga: dorme exatamente até ele (e nunca menos de 1 minuto)
  CONFERE(calcular_soneca(AGORA, agenda({AGORA + FOLGA + 10}), false, false, 0).segundos == FOLGA + 10);
  CONFERE(calcular_soneca(AGORA, agenda({AGORA + FOLGA + 10}), false, false, 0).segundos >= SONECA_MIN);

  // ---------- Conferência de pedidos ("Atualizar a tela agora") ----------
  // Janelas das 6h às 23h em SP: hoje (9h–2h UTC) e amanhã.
  const uint32_t HOJE_6H = AGORA - 4 * H, HOJE_23H = AGORA + 13 * H;
  const Janelas jan = {HOJE_6H, HOJE_23H, HOJE_6H + 24 * H, HOJE_23H + 24 * H};
  CONFERE(intervalo_conferencia(0) == 0);
  CONFERE(intervalo_conferencia(60) == CONFERIR_MIN);
  CONFERE(intervalo_conferencia(600) == 600);
  CONFERE(intervalo_conferencia(86400) == CONFERIR_MAX);
  // Dentro da janela: a cada 10 min
  CONFERE(ate_conferir(AGORA, jan, 600) == 600);
  // Perto do fim do dia (22:55): a próxima é às 6h de amanhã
  CONFERE(ate_conferir(HOJE_23H - 300, jan, 600) == 300 + 7 * H);
  // De madrugada (antes das 6h): acorda quando a janela começa
  CONFERE(ate_conferir(HOJE_6H - 2 * H, jan, 600) == 2 * H);
  // Depois de todas as janelas, desligada ou sem relógio: nenhuma
  CONFERE(ate_conferir(HOJE_23H + 24 * H, jan, 600) == 0);
  CONFERE(ate_conferir(AGORA, jan, 0) == 0);
  CONFERE(ate_conferir(0, jan, 600) == 0);
  CONFERE(ate_conferir(AGORA, Janelas{}, 600) == 0);
  // A soneca respeita a conferência, mas mantém o horário esperado
  {
    const Soneca s = calcular_soneca(AGORA, agenda({AGORA + 8 * H}), false, false, 0, jan, 600);
    CONFERE(s.segundos == 600 && s.alvo == AGORA + 8 * H);
    CONFERE(!chegou_a_hora(AGORA + s.segundos, s.alvo));  // ao acordar, só confere
  }
  // Horário antes da próxima conferência: dorme até o horário
  CONFERE(calcular_soneca(AGORA, agenda({AGORA + 300}), false, false, 0, jan, 600).segundos == 300);
  // Com falha (sem Wi-Fi), vale a espera por falhas, não a conferência
  CONFERE(calcular_soneca(AGORA, agenda({AGORA + 8 * H}), true, false, 3, jan, 600).segundos == 1200);
  // Pedido novo: qualquer valor diferente do último mostrado (relógio do celular pode estar adiantado)
  CONFERE(pedido_novo(1795611000u, 0));
  CONFERE(pedido_novo(1795611000u, 1795612000u));
  CONFERE(!pedido_novo(1795611000u, 1795611000u));
  CONFERE(!pedido_novo(0, 1795611000u));

  // ---------- Qual imagem baixar ----------
  {
    const uint32_t ontem_22h = AGORA - 12 * H, hoje_6h = AGORA - 4 * H, hoje_18h = AGORA + 8 * H;
    const Agenda ag = agenda({hoje_6h, hoje_18h, hoje_6h + 24 * H});
    // Gerada ontem às 22h; agora (10h) a de 06:00 é mais nova
    CONFERE(horario_da_imagem(AGORA, ontem_22h, ag) == hoje_6h);
    // Acordou 1 min antes das 18h (dentro da folga): já usa a das 18h
    CONFERE(horario_da_imagem(hoje_18h - 60, ontem_22h, ag) == hoje_18h);
    // Gerada agora (pedido): a principal é a mais nova
    CONFERE(horario_da_imagem(AGORA, AGORA, ag) == 0);
    // Gerada "para" as 06:00 (perto do horário): a principal já é a das 06:00
    CONFERE(horario_da_imagem(hoje_6h + 30, hoje_6h, ag) == 0);
    CONFERE(horario_da_imagem(0, ontem_22h, ag) == 0);
  }

  // ---------- Bateria (percentual no canto da tela) ----------
  CONFERE(percentual_bateria(4.20f) == 100);
  CONFERE(percentual_bateria(4.35f) == 100);  // carregando pelo USB
  CONFERE(percentual_bateria(3.82f) == 50);
  CONFERE(percentual_bateria(3.845f) == 55);  // entre dois pontos da curva
  CONFERE(percentual_bateria(3.30f) == 0);
  CONFERE(percentual_bateria(3.00f) == 0);
  CONFERE(percentual_bateria(NAN) == -1);     // sem leitura: não desenha
  CONFERE(percentual_bateria(0.10f) == -1);   // sem bateria / leitura errada
  CONFERE(percentual_bateria(7.00f) == -1);
  {
    // Quanto mais tensão, mais carga (nunca volta para trás).
    int antes = 0;
    for (float v = 3.0f; v <= 4.3f; v += 0.01f) {
      const int p = percentual_bateria(v);
      CONFERE(p >= antes && p >= 0 && p <= 100);
      antes = p;
    }
  }

  // Tela do botão (KEY1 / KEY2)
  CONFERE(intervalo_botao(0) == 600);
  CONFERE(intervalo_botao(5) == 60);
  CONFERE(intervalo_botao(900) == 900);
  CONFERE(intervalo_botao(99999) == 3600);
  {
    // KEY1: mostra a tela do KEY1 por 10 minutos.
    const Escolha e = escolher_tela(AGORA, 1, true, true, 0, 0, 600, false, false);
    CONFERE(e.tela == BOTAO1 && e.botao_ate == AGORA + 600 && e.botao == 1);
    // KEY2: a tela do KEY2.
    const Escolha e2 = escolher_tela(AGORA, 2, true, true, 0, 0, 600, false, false);
    CONFERE(e2.tela == BOTAO2 && e2.botao == 2);
  }
  {
    // Apertou o mesmo botão com a tela dele na tela: volta para a principal.
    const Escolha e = escolher_tela(AGORA, 2, true, true, 2, AGORA + 300, 600, false, false);
    CONFERE(e.tela == PRINCIPAL && e.botao_ate == 0 && e.botao == 0);
  }
  {
    // Apertou o outro botão: troca de tela e conta os 10 minutos de novo.
    const Escolha e = escolher_tela(AGORA, 1, true, true, 2, AGORA + 300, 600, false, false);
    CONFERE(e.tela == BOTAO1 && e.botao_ate == AGORA + 600 && e.botao == 1);
  }
  {
    // Botão sem tela (nenhum layout escolhido): só atualiza a principal.
    const Escolha e = escolher_tela(AGORA, 1, false, true, 0, 0, 600, false, false);
    CONFERE(e.tela == PRINCIPAL && e.botao_ate == 0);
    CONFERE(escolher_tela(AGORA, 2, true, false, 0, 0, 600, false, false).tela == PRINCIPAL);
  }
  {
    // Sem relógio certo não dá para contar os 10 minutos: mostra a principal.
    CONFERE(escolher_tela(100, 1, true, true, 0, 0, 600, false, false).tela == PRINCIPAL);
  }
  {
    // Conferência no meio dos 10 minutos (mesmo com pedido ou horário): não mexe na tela.
    const Escolha e = escolher_tela(AGORA, 0, true, true, 2, AGORA + 400, 600, false, true);
    CONFERE(e.tela == NADA && e.botao_ate == AGORA + 400 && e.botao == 2);
  }
  {
    // Acabou o tempo (ou falta menos que a folga): volta para a principal.
    const Escolha e = escolher_tela(AGORA, 0, true, true, 1, AGORA + 30, 600, false, false);
    CONFERE(e.tela == PRINCIPAL && e.botao_ate == 0 && e.botao == 0);
    const Escolha e2 = escolher_tela(AGORA, 0, true, true, 1, AGORA - 5000, 600, false, false);
    CONFERE(e2.tela == PRINCIPAL && e2.botao_ate == 0);
  }
  {
    // KEY3 (ou ligado agora) mostra a principal na hora, mesmo no meio dos 10 minutos.
    const Escolha e = escolher_tela(AGORA, 0, true, true, 1, AGORA + 400, 600, true, false);
    CONFERE(e.tela == PRINCIPAL && e.botao_ate == 0);
  }
  {
    // Sem botão: segue os horários e pedidos de sempre.
    CONFERE(escolher_tela(AGORA, 0, true, true, 0, 0, 600, false, true).tela == PRINCIPAL);
    CONFERE(escolher_tela(AGORA, 0, true, true, 0, 0, 600, false, false).tela == NADA);
  }
  {
    // Dormindo com a tela do botão: acorda quando ela termina, não no próximo horário.
    const Soneca s = calcular_soneca(AGORA, agenda({AGORA + 8 * H}), false, true, 0, Janelas{}, 0, AGORA + 600);
    CONFERE(s.segundos == 600);
    CONFERE(s.alvo == AGORA + 8 * H);
    const Soneca s2 = calcular_soneca(AGORA, agenda({AGORA + 3 * H}), false, true, 0, Janelas{}, 0, AGORA - 10);
    CONFERE(s2.segundos == 2 * H);  // já terminou: não interfere
  }

  // Botão preso: acorda "na hora" três vezes seguidas → KEY1/KEY2 param por 6 horas
  {
    BotaoPreso b = conferir_botao_preso(AGORA, AGORA - 1, 0);
    CONFERE(b.seguidas == 1 && b.pausa_ate == 0);
    b = conferir_botao_preso(AGORA, AGORA - 2, b.seguidas);
    CONFERE(b.seguidas == 2 && b.pausa_ate == 0);
    b = conferir_botao_preso(AGORA, AGORA, b.seguidas);
    CONFERE(b.seguidas == 0 && b.pausa_ate == AGORA + 6 * H);
    // Um toque de verdade (dormiu faz tempo) zera a contagem.
    CONFERE(conferir_botao_preso(AGORA, AGORA - 600, 2).seguidas == 0);
    CONFERE(conferir_botao_preso(AGORA, 0, 2).seguidas == 0);
    CONFERE(conferir_botao_preso(100, 90, 2).seguidas == 0);
    CONFERE(!botoes_ativos(AGORA, AGORA + 60));
    CONFERE(botoes_ativos(AGORA, AGORA - 60));
    CONFERE(botoes_ativos(AGORA, 0));
    CONFERE(botoes_ativos(100, AGORA));  // sem relógio: não pausa
  }

  // Situação do aparelho para o PanelAI
  CONFERE(relatar_agora(AGORA, AGORA - 60, true));        // redesenhou: sempre manda
  CONFERE(!relatar_agora(AGORA, AGORA - 60, false));      // mandou há 1 minuto
  CONFERE(relatar_agora(AGORA, AGORA - 3 * H, false));    // 3 horas depois
  CONFERE(relatar_agora(AGORA, 0, false));                // nunca mandou
  CONFERE(relatar_agora(AGORA, AGORA + H, false));        // relógio voltou: manda
  CONFERE(!relatar_agora(100, 0, false));                 // sem relógio só ao redesenhar
  {
    const std::string url = "https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents:commit";
    const std::string doc = "projects/p/databases/(default)/documents/households/c/telaStatus/AbC123";
    CONFERE(relatorio_valido(url, doc));
    CONFERE(!relatorio_valido("", doc));
    CONFERE(!relatorio_valido(url, ""));
    CONFERE(!relatorio_valido(url, "projects/p\"x"));
    CONFERE(!relatorio_valido("ftp://x", doc));
    const std::string corpo = corpo_relatorio(doc, 87, 3.912f, "1.8.0", 2);
    CONFERE(corpo ==
            "{\"writes\":[{\"update\":{\"name\":\"" + doc +
                "\",\"fields\":{\"bateria\":{\"integerValue\":\"87\"},\"volts\":{\"doubleValue\":3.91},"
                "\"versao\":{\"stringValue\":\"1.8.0\"},\"falhas\":{\"integerValue\":\"2\"}}},"
                "\"updateTransforms\":[{\"fieldPath\":\"em\",\"setToServerValue\":\"REQUEST_TIME\"}]}]}");
    // Leituras estranhas viram valores seguros (as regras do Firestore recusariam o resto).
    const std::string ruim = corpo_relatorio(doc, 250, NAN, "1.8\"0", 500);
    CONFERE(ruim.find("\"integerValue\":\"100\"") != std::string::npos);
    CONFERE(ruim.find("\"doubleValue\":0.00") != std::string::npos);
    CONFERE(ruim.find("\"stringValue\":\"1.80\"") != std::string::npos);
    CONFERE(ruim.find("\"integerValue\":\"99\"") != std::string::npos);
    CONFERE(corpo_relatorio(doc, -7, 3.0f, "x", -1).find("\"integerValue\":\"-1\"") != std::string::npos);
  }

  // Programa novo pela internet
  CONFERE(buscar_firmware_agora(AGORA, AGORA - 60, true));   // ligado agora: sempre procura
  CONFERE(!buscar_firmware_agora(AGORA, AGORA - H, false));  // procurou há 1 hora
  CONFERE(buscar_firmware_agora(AGORA, AGORA - 24 * H, false));
  CONFERE(buscar_firmware_agora(AGORA, 0, false));
  CONFERE(!buscar_firmware_agora(100, 0, false));            // sem relógio, espera

  // Endereço colado na página do aparelho
  const std::string ok = "https://exemplo.github.io/PanelAI/tela/AbCdEfGhIjKlMnOpQrStUvWxYz012345";
  CONFERE(limpar_endereco("  " + ok + "/ \n") == ok);
  CONFERE(limpar_endereco("\"" + ok + "\"") == ok);
  CONFERE(limpar_endereco("   ").empty());
  CONFERE(endereco_valido(ok));
  CONFERE(endereco_valido(" " + ok + "/"));
  CONFERE(!endereco_valido("https://exemplo.github.io/PanelAI/"));
  CONFERE(!endereco_valido("exemplo.github.io/PanelAI/tela/AbCdEfGhIjKlMnOpQrStUvWxYz012345"));
  CONFERE(!endereco_valido("https://exemplo.github.io/PanelAI/tela/curto"));

  if (falhas_teste) {
    std::fprintf(stderr, "%d verificação(ões) falharam\n", falhas_teste);
    return EXIT_FAILURE;
  }
  std::printf("Regras do aparelho: todas as verificações passaram\n");
  return EXIT_SUCCESS;
}

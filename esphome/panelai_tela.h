// Regras do aparelho da tela e-ink (funções puras, sem ESPHome nem hardware).
// Usadas pelos lambdas de panelai-tela.yaml e testadas no computador com
// esphome/testes/panelai_tela_teste.cpp (g++), no CI "Firmware da tela".
#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <string>

namespace panelai {

// Relógio acertado: qualquer instante depois de 14/11/2023 (o relógio do
// ESP32 começa em 1970 até a internet acertar).
constexpr uint32_t HORA_VALIDA = 1700000000u;
// "Chegou a hora": até 2 minutos antes do horário agendado.
constexpr uint32_t FOLGA = 120;
// A última soneca antes de um horário dura no máximo 1 hora (o relógio
// interno atrasa/adianta durante o sono; quanto mais curta, mais certo).
constexpr uint32_t ULTIMA_ETAPA = 3600;
// Fora isso, acorda a cada no máximo 6 horas para acertar o relógio e reler os horários.
constexpr uint32_t SALTO_MAX = 6 * 3600;
// Sem relógio acertado: tenta de novo em 30 minutos.
constexpr uint32_t SEM_HORA = 1800;
// Nunca dorme menos que 1 minuto.
constexpr uint32_t SONECA_MIN = 60;

// Próximas atualizações (segundos UTC), em ordem; 0 = vazio. Vem do config.json.
// O YAML declara a variável global com o mesmo tipo escrito por extenso.
using Agenda = std::array<uint32_t, 24>;

// Janelas em que a tela confere se alguém tocou em "Atualizar a tela agora":
// pares [início, fim) em segundos UTC (das 6h às 23h de cada dia, no fuso da
// casa), em ordem; 0 = vazio. Vem do config.json ("conferir").
using Janelas = std::array<uint32_t, 16>;
// Conferência entre 5 minutos e 2 horas (0 = desligada).
constexpr uint32_t CONFERIR_MIN = 300;
constexpr uint32_t CONFERIR_MAX = 7200;

inline bool hora_valida(uint32_t agora) { return agora > HORA_VALIDA; }

/** Chegou a hora da atualização que o aparelho estava esperando? */
inline bool chegou_a_hora(uint32_t agora, uint32_t alvo) {
  return hora_valida(agora) && alvo != 0 && agora + FOLGA >= alvo;
}

/** Primeiro horário da agenda depois de agora (sem contar o que está dentro da folga). 0 = nenhum. */
inline uint32_t proximo_horario(uint32_t agora, const Agenda &agenda) {
  if (!hora_valida(agora)) return 0;
  for (const uint32_t t : agenda) {
    if (t > agora + FOLGA) return t;
  }
  return 0;
}

/** Intervalo de conferência de pedidos lido do config.json, dentro dos limites (0 = desligada). */
inline uint32_t intervalo_conferencia(uint32_t segundos) {
  return segundos == 0 ? 0 : std::min(std::max(segundos, CONFERIR_MIN), CONFERIR_MAX);
}

/** Segundos até a próxima conferência de pedidos (0 = nenhuma marcada). */
inline uint32_t ate_conferir(uint32_t agora, const Janelas &janelas, uint32_t cada) {
  cada = intervalo_conferencia(cada);
  if (!hora_valida(agora) || cada == 0) return 0;
  for (size_t i = 0; i + 1 < janelas.size(); i += 2) {
    const uint32_t inicio = janelas[i], fim = janelas[i + 1];
    if (inicio == 0) break;                    // fim da lista
    if (fim <= inicio || agora >= fim) continue;  // inválida ou já passou
    if (agora < inicio) return inicio - agora;    // antes da janela: acorda quando ela começa
    if (agora + cada < fim) return cada;          // dentro da janela
    // A próxima conferência cairia depois do fim desta janela: vale a seguinte.
  }
  return 0;
}

/** Alguém tocou em "Atualizar a tela agora" desde a última imagem mostrada? */
inline bool pedido_novo(uint32_t pedido, uint32_t ultimo) { return pedido != 0 && pedido != ultimo; }

/**
 * Qual imagem baixar: 0 = a principal (tela.png); senão, o horário da imagem
 * pronta (tela-<horário>.png). Vale a do horário mais recente que já chegou
 * (contando a folga), se for mais nova que a principal. Ex.: a imagem foi
 * gerada ontem à noite e agora são 6h: a de 06:00 já vem com os dados de hoje.
 */
inline uint32_t horario_da_imagem(uint32_t agora, uint32_t referencia, const Agenda &agenda) {
  if (!hora_valida(agora)) return 0;
  uint32_t melhor = 0;
  for (const uint32_t t : agenda) {
    if (t != 0 && t <= agora + FOLGA && t > referencia && t > melhor) melhor = t;
  }
  return melhor;
}

/** Espera depois de falhas seguidas: 5, 10, 20 e depois 30 minutos. */
inline uint32_t espera_por_falhas(uint8_t falhas) {
  const int passos = std::min<int>(std::max<int>(falhas, 1) - 1, 3);
  return std::min<uint32_t>(1800, 300u << passos);
}

struct Soneca {
  uint32_t segundos;  // quanto dormir
  uint32_t alvo;      // horário esperado ao acordar (0 = nenhum)
};

/**
 * Quanto dormir agora.
 *  - falhou: esta vez não deu certo (sem Wi-Fi ou sem imagem);
 *  - atualizando: esta vez era para redesenhar a tela (horário, botão, ligado ou pedido);
 *  - falhas: falhas seguidas, já contando esta;
 *  - janelas e cada: conferência de pedidos (acorda no máximo a cada `cada`
 *    segundos dentro das janelas). Com falha, vale só a espera por falhas, que
 *    gasta menos bateria do que tentar o Wi-Fi a toda hora.
 * Se a atualização falhou, ela fica pendente (alvo no passado) e é tentada de novo.
 */
inline Soneca calcular_soneca(uint32_t agora, const Agenda &agenda, bool falhou, bool atualizando, uint8_t falhas,
                              const Janelas &janelas = Janelas{}, uint32_t cada = 0, uint32_t botao_ate = 0) {
  const bool tem_hora = hora_valida(agora);
  Soneca s{SEM_HORA, 0};
  if (falhou && atualizando) {
    // Sem relógio acertado, alvo = 1 já conta como "passou da hora" assim que o relógio acertar.
    s.alvo = tem_hora ? agora : 1u;
    s.segundos = espera_por_falhas(falhas);
  } else {
    const uint32_t proximo = proximo_horario(agora, agenda);
    s.alvo = proximo;
    if (!tem_hora) {
      s.segundos = SEM_HORA;
    } else if (proximo == 0) {
      s.segundos = SALTO_MAX;  // sem horários: só relê a agenda de tempos em tempos
    } else {
      const uint32_t falta = proximo - agora;
      s.segundos = falta <= ULTIMA_ETAPA + 300 ? falta : std::min(falta - ULTIMA_ETAPA, SALTO_MAX);
    }
    if (falhou) {
      s.segundos = std::min(s.segundos, espera_por_falhas(falhas));
    } else {
      const uint32_t conferir = ate_conferir(agora, janelas, cada);
      if (conferir != 0) s.segundos = std::min(s.segundos, conferir);
    }
  }
  // Mostrando a tela do botão: acorda quando ela termina, para voltar à principal.
  if (tem_hora && botao_ate > agora) s.segundos = std::min(s.segundos, botao_ate - agora);
  s.segundos = std::max(s.segundos, SONECA_MIN);
  return s;
}

// ---------- Tela do botão (KEY1 / KEY2) ----------

// Quanto tempo a tela do botão fica na tela (segundos), se o config.json não disser.
constexpr uint32_t BOTAO_PADRAO = 600;
constexpr uint32_t BOTAO_MIN = 60;
constexpr uint32_t BOTAO_MAX = 3600;

/** Tempo da tela do botão lido do config.json ("botao_por"), dentro dos limites (0 = padrão). */
inline uint32_t intervalo_botao(uint32_t segundos) {
  return segundos == 0 ? BOTAO_PADRAO : std::min(std::max(segundos, BOTAO_MIN), BOTAO_MAX);
}

// O que desenhar nesta vez acordado. BOTAO1/BOTAO2: a tela do KEY1 / do KEY2.
enum Tela : uint8_t { NADA = 0, PRINCIPAL = 1, BOTAO1 = 2, BOTAO2 = 3 };

struct Escolha {
  Tela tela;
  uint32_t botao_ate;  // até quando a tela do botão fica (0 = não está nela)
  uint8_t botao;       // qual tela de botão está (ou vai estar) na tela: 0, 1 ou 2
};

/**
 * Qual tela desenhar agora.
 *  - apertou: acordou pelo KEY1 (1) ou KEY2 (2); 0 = não;
 *  - tem1, tem2: o config.json diz que existe a imagem da tela do KEY1 / do KEY2;
 *  - botao, botao_ate: qual tela de botão está na tela e até quando (guardados; 0 = a principal);
 *  - mostrar_por: quanto tempo a tela do botão fica (segundos);
 *  - forcar: botão KEY3, aparelho ligado agora ou saída da configuração (principal na hora);
 *  - atualizar: chegou um horário ou alguém pediu "Atualizar a tela agora".
 * Apertar o mesmo botão com a tela dele já na tela volta para a principal; apertar
 * o outro troca de tela. Botão sem tela (nenhum layout escolhido) só atualiza a principal.
 * Enquanto uma tela de botão está na tela, horários e pedidos esperam ela terminar.
 */
inline Escolha escolher_tela(uint32_t agora, uint8_t apertou, bool tem1, bool tem2, uint8_t botao, uint32_t botao_ate,
                             uint32_t mostrar_por, bool forcar, bool atualizar) {
  const bool tem_hora = hora_valida(agora);
  const bool no_botao = tem_hora && botao_ate != 0 && agora + FOLGA < botao_ate;
  if (apertou == 1 || apertou == 2) {
    const bool tem = apertou == 1 ? tem1 : tem2;
    if (!tem || !tem_hora || (no_botao && botao == apertou)) return {PRINCIPAL, 0, 0};
    return {apertou == 1 ? BOTAO1 : BOTAO2, agora + intervalo_botao(mostrar_por), apertou};
  }
  if (forcar) return {PRINCIPAL, 0, 0};
  if (botao_ate != 0 && !no_botao) return {PRINCIPAL, 0, 0};  // acabou o tempo da tela do botão
  if (no_botao) return {NADA, botao_ate, botao};
  return {atualizar ? PRINCIPAL : NADA, 0, 0};
}

// Proteção: se KEY1/KEY2 acordam o aparelho logo depois de ele dormir, várias
// vezes seguidas, o botão está preso (ou ligado de outro jeito nesta placa). Para
// não acabar com a bateria, esses dois botões param de acordar o aparelho por 6 horas.
constexpr uint32_t BOTAO_PRESO_SEG = 3;
constexpr uint8_t BOTAO_PRESO_VEZES = 3;
constexpr uint32_t BOTAO_PAUSA = 6 * 3600;

struct BotaoPreso {
  uint8_t seguidas;    // vezes seguidas que acordou "na hora" pelo KEY1/KEY2
  uint32_t pausa_ate;  // até quando KEY1/KEY2 não acordam (0 = acordam)
};

/** Acordou pelo KEY1/KEY2: foi logo depois de dormir (em `dormiu_em`)? */
inline BotaoPreso conferir_botao_preso(uint32_t agora, uint32_t dormiu_em, uint8_t seguidas) {
  if (!hora_valida(agora) || dormiu_em == 0 || agora < dormiu_em || agora - dormiu_em > BOTAO_PRESO_SEG) return {0, 0};
  if (seguidas + 1 >= BOTAO_PRESO_VEZES) return {0, agora + BOTAO_PAUSA};
  return {static_cast<uint8_t>(seguidas + 1), 0};
}

/** KEY1/KEY2 podem acordar o aparelho agora? */
inline bool botoes_ativos(uint32_t agora, uint32_t pausa_ate) { return !(hora_valida(agora) && agora < pausa_ate); }

// ---------- Situação do aparelho (bateria) para o PanelAI ----------

// Manda a situação ao redesenhar e, fora isso, no máximo a cada 3 horas.
constexpr uint32_t RELATAR_CADA = 3 * 3600;

/** Hora de mandar a bateria e a versão para o PanelAI? */
inline bool relatar_agora(uint32_t agora, uint32_t ultimo, bool redesenhando) {
  if (redesenhando) return true;
  if (!hora_valida(agora)) return false;
  return ultimo == 0 || agora < ultimo || agora - ultimo >= RELATAR_CADA;
}

/** Endereço e documento do config.json ("relatorio" e "relatorio_doc") parecem certos? */
inline bool relatorio_valido(const std::string &url, const std::string &doc) {
  const bool http = url.rfind("https://", 0) == 0 || url.rfind("http://", 0) == 0;
  if (!http || doc.rfind("projects/", 0) != 0 || doc.size() > 300) return false;
  for (const char c : url + doc) {
    if (c == '"' || c == '\\' || c < 0x20) return false;  // nada que estrague o JSON
  }
  return true;
}

/**
 * Corpo do pedido ao Firestore (documents:commit): grava bateria, tensão, versão
 * e falhas no documento da tela; a hora ("em") é a do servidor.
 * bateria = -1 quando não há leitura válida.
 */
inline std::string corpo_relatorio(const std::string &doc, int bateria, float volts, const std::string &versao, int falhas) {
  if (std::isnan(volts) || volts < 0 || volts > 9) volts = 0;
  bateria = std::min(std::max(bateria, -1), 100);
  std::string v;
  for (const char c : versao.substr(0, 20)) {
    if (c != '"' && c != '\\' && c >= 0x20) v += c;
  }
  char num[64];
  std::snprintf(num, sizeof num, "%.2f", (double) volts);
  return std::string("{\"writes\":[{\"update\":{\"name\":\"") + doc + "\",\"fields\":{" +
         "\"bateria\":{\"integerValue\":\"" + std::to_string(bateria) + "\"}," +
         "\"volts\":{\"doubleValue\":" + num + "}," +
         "\"versao\":{\"stringValue\":\"" + v + "\"}," +
         "\"falhas\":{\"integerValue\":\"" + std::to_string(std::min(std::max(falhas, 0), 99)) + "\"}}}," +
         "\"updateTransforms\":[{\"fieldPath\":\"em\",\"setToServerValue\":\"REQUEST_TIME\"}]}]}";
}

// ---------- Programa novo pela internet ----------

// Procura versão nova do programa uma vez por dia (e quando o aparelho é ligado).
constexpr uint32_t FIRMWARE_CADA = 24 * 3600;

/** Hora de procurar versão nova do programa? */
inline bool buscar_firmware_agora(uint32_t agora, uint32_t ultima, bool ligado) {
  if (ligado) return true;
  if (!hora_valida(agora)) return false;
  return ultima == 0 || agora < ultima || agora - ultima >= FIRMWARE_CADA;
}

/**
 * Carga da bateria (0 a 100%) pela tensão, para o canto da tela. Curva típica
 * de bateria de lítio (LiPo de 1 célula) em repouso; é uma estimativa (com o
 * Wi-Fi ligado a tensão cai um pouco). -1 = leitura inválida (não desenha).
 */
inline int percentual_bateria(float volts) {
  if (std::isnan(volts) || volts < 2.5f || volts > 5.5f) return -1;
  // (tensão, %) do mais cheio ao mais vazio.
  static constexpr float curva[][2] = {
      {4.20f, 100}, {4.10f, 90}, {4.00f, 80}, {3.92f, 70}, {3.87f, 60}, {3.82f, 50},
      {3.79f, 40},  {3.77f, 30}, {3.74f, 20}, {3.68f, 10}, {3.45f, 5},  {3.30f, 0},
  };
  constexpr int n = sizeof(curva) / sizeof(curva[0]);
  if (volts >= curva[0][0]) return 100;  // cheia ou carregando pelo USB
  if (volts <= curva[n - 1][0]) return 0;
  for (int i = 1; i < n; i++) {
    if (volts >= curva[i][0]) {
      const float v0 = curva[i][0], v1 = curva[i - 1][0], p0 = curva[i][1], p1 = curva[i - 1][1];
      return (int) std::lround(p0 + (volts - v0) / (v1 - v0) * (p1 - p0));
    }
  }
  return 0;
}

/** Endereço colado na página do aparelho, sem espaços nem barra no fim. */
inline std::string limpar_endereco(const std::string &texto) {
  const auto inicio = texto.find_first_not_of(" \t\r\n\"'");
  if (inicio == std::string::npos) return "";
  const auto fim = texto.find_last_not_of(" \t\r\n\"'/");
  return fim < inicio ? "" : texto.substr(inicio, fim - inicio + 1);
}

/** Parece o endereço de Configurações → Tela e-ink (…/tela/<código>)? */
inline bool endereco_valido(const std::string &texto) {
  const std::string e = limpar_endereco(texto);
  const bool http = e.rfind("https://", 0) == 0 || e.rfind("http://", 0) == 0;
  const auto pasta = e.find("/tela/");
  return http && pasta != std::string::npos && e.size() > pasta + 6 + 16;
}

}  // namespace panelai

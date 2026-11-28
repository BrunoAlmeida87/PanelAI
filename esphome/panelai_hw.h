// Botões KEY1 e KEY2 da placa (XIAO ePaper Display Board): acordar o aparelho
// do sono profundo. Depende do ESP32 (ESP-IDF); as regras de quando e o que
// mostrar ficam em panelai_tela.h (testadas no computador).
//
// KEY3 (GPIO5) continua acordando pelo "ext0" do ESPHome (deep_sleep → wakeup_pin).
// KEY1 (GPIO2) e KEY2 (GPIO3) usam o "ext1": qualquer um deles apertado (nível
// baixo) acorda. Os resistores internos (pull-up) seguram os pinos em nível alto
// durante o sono, como o GPIO5.
#pragma once

#include <cstdint>

#include <driver/rtc_io.h>
#include <esp_sleep.h>

namespace panelai_hw {

constexpr gpio_num_t KEY1 = GPIO_NUM_2;
constexpr gpio_num_t KEY2 = GPIO_NUM_3;
constexpr uint64_t MASCARA_BOTOES = (1ULL << KEY1) | (1ULL << KEY2);

/** Qual botão acordou o aparelho: 1 = KEY1, 2 = KEY2, 0 = nenhum dos dois. (Ler logo ao acordar.) */
inline uint8_t botao_que_acordou() {
  if (esp_sleep_get_wakeup_cause() != ESP_SLEEP_WAKEUP_EXT1) return 0;
  const uint64_t pinos = esp_sleep_get_ext1_wakeup_status();
  if (pinos & (1ULL << KEY1)) return 1;
  if (pinos & (1ULL << KEY2)) return 2;
  return 0;
}

/** Antes de dormir: deixa KEY1 e KEY2 acordarem o aparelho (ou não, se `ativos` for falso). */
inline void preparar_botoes_tela(bool ativos) {
  if (!ativos) {
    esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_EXT1);
    return;
  }
  // O domínio RTC fica ligado para os resistores funcionarem (o ext0 do KEY3 já precisa dele).
  esp_sleep_pd_config(ESP_PD_DOMAIN_RTC_PERIPH, ESP_PD_OPTION_ON);
  for (const gpio_num_t pino : {KEY1, KEY2}) {
    rtc_gpio_pullup_en(pino);
    rtc_gpio_pulldown_dis(pino);
  }
  esp_sleep_enable_ext1_wakeup(MASCARA_BOTOES, ESP_EXT1_WAKEUP_ANY_LOW);
}

}  // namespace panelai_hw

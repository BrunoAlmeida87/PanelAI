// Estoque antigo (com quantidades, até a 1.8). Desde a 1.9 o estoque é só por nomes
// (src/models/items.js). Fica só a regra que o card antigo "Estoque baixo" do display
// ainda usa para abrir layouts antigos.

export function isBelowMin(item) {
  return (Number(item.min) || 0) > 0 && (Number(item.qty) || 0) < Number(item.min);
}

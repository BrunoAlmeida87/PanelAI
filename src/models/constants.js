// Vocabulário fixo do domínio. IDs são estáveis e usados na persistência;
// os rótulos podem mudar sem quebrar dados salvos.

import { DEFAULT_DISPLAY_DEVICE } from '../display/schedule.js';

export const MEAL_SLOTS = [
  // O id continua 'lanche_manha' (dados salvos); só o nome mostrado mudou para Café da manhã.
  { id: 'lanche_manha', label: 'Café da manhã', short: 'Café', snack: true, emptyText: 'sem café', addText: 'Adicionar café da manhã' },
  { id: 'almoco', label: 'Almoço', short: 'Almoço', snack: false },
  { id: 'lanche_tarde', label: 'Lanche da tarde', short: 'Tarde', snack: true, emptyText: 'sem lanche', addText: 'Adicionar lanche' },
  { id: 'jantar', label: 'Jantar', short: 'Jantar', snack: false },
];
export const MEAL_SLOT_IDS = MEAL_SLOTS.map((s) => s.id);
export const slotLabel = (id) => MEAL_SLOTS.find((s) => s.id === id)?.label ?? id;

export const ENTRY_KINDS = {
  recipe: 'Receita',
  marmita: 'Marmita',
  out: 'Fora de casa',
  text: 'Texto livre',
};

export const CATEGORIES = [
  { id: 'hortifruti', label: 'Hortifruti', color: '#7FA27A' },
  { id: 'acougue', label: 'Açougue', color: '#C98B80' },
  { id: 'peixaria', label: 'Peixaria', color: '#7E9DB4' },
  { id: 'frios', label: 'Frios e laticínios', color: '#D9B76E' },
  { id: 'padaria', label: 'Padaria', color: '#C5A07A' },
  { id: 'mercearia', label: 'Mercearia', color: '#A89B86' },
  { id: 'graos', label: 'Grãos', color: '#B59A6A' },
  { id: 'congelados', label: 'Congelados', color: '#8FB3C2' },
  { id: 'bebidas', label: 'Bebidas', color: '#9C8CB5' },
  { id: 'limpeza', label: 'Limpeza', color: '#7FAFA6' },
  { id: 'higiene', label: 'Higiene', color: '#B9A0B8' },
  { id: 'outros', label: 'Outros', color: '#A3A6A2' },
];
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

// ---------- Categorias criadas pela casa (settings.customCategories) ----------
// Ficam nas configurações (nuvem + backup). O store chama setCustomCategories sempre que
// as configurações mudam; daí em diante allCategories/categoryLabel/categoryColor/isCategory
// valem em todo o app (lista de compras, estoque, receitas, texto do WhatsApp).
export const CUSTOM_CATEGORY_COLORS = ['#C9A27E', '#8FA9C9', '#B7C27F', '#D69AA8', '#9FC3B0', '#C4B08C', '#A89BC9', '#D1A36A'];
let customCategories = [];

/** Limpa a lista salva: id começando com "c-", nome até 30 letras, sem repetir. */
export function sanitizeCustomCategories(list) {
  const out = [];
  const seen = new Set(CATEGORY_IDS);
  for (const c of Array.isArray(list) ? list : []) {
    const id = typeof c?.id === 'string' ? c.id : '';
    const label = typeof c?.label === 'string' ? c.label.replace(/\s+/g, ' ').trim().slice(0, 30) : '';
    if (!/^c-[a-z0-9-]{1,40}$/.test(id) || !label || seen.has(id)) continue;
    seen.add(id);
    const color = typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : CUSTOM_CATEGORY_COLORS[out.length % CUSTOM_CATEGORY_COLORS.length];
    out.push({ id, label, color, custom: true });
  }
  return out;
}
/** Lista atual (já limpa) das categorias criadas pela casa. */
export const currentCustomCategories = () => customCategories;
export function setCustomCategories(list) {
  customCategories = sanitizeCustomCategories(list);
}
/** Fixas + criadas pela casa; "Outros" sempre no fim. */
export function allCategories() {
  const fixed = CATEGORIES.filter((c) => c.id !== 'outros');
  return [...fixed, ...customCategories, CATEGORIES.find((c) => c.id === 'outros')];
}
export const isCategory = (id) => CATEGORY_IDS.includes(id) || customCategories.some((c) => c.id === id);
export const categoryOrder = (id) => {
  const i = allCategories().findIndex((c) => c.id === id);
  return i === -1 ? 999 : i;
};
export const categoryLabel = (id) => allCategories().find((c) => c.id === id)?.label ?? 'Outros';
export const categoryColor = (id) => allCategories().find((c) => c.id === id)?.color ?? '#A3A6A2';

export const SPEEDS = [
  { id: 'ultrarrapida', label: 'Ultrarrápida', max: 15 },
  { id: 'rapida', label: 'Rápida', max: 30 },
  { id: 'moderada', label: 'Moderada', max: 60 },
  { id: 'elaborada', label: 'Elaborada', max: Infinity },
];
export function speedOf(minutes) {
  const m = Number(minutes) || 0;
  return SPEEDS.find((s) => m <= s.max).id;
}
export const speedLabel = (id) => SPEEDS.find((s) => s.id === id)?.label ?? id;

export const PROTEINS = [
  { id: 'frango', label: 'Frango' },
  { id: 'bovina', label: 'Bovina' },
  { id: 'suina', label: 'Suína' },
  { id: 'peixe', label: 'Peixe' },
  { id: 'frutos-do-mar', label: 'Frutos do mar' },
  { id: 'ovos', label: 'Ovos' },
  { id: 'sem-carne', label: 'Sem carne' },
];
export const proteinLabel = (id) => PROTEINS.find((p) => p.id === id)?.label ?? id;

export const COMPOSITION = [
  { id: 'proteina', label: 'Proteína' },
  // id 'vegetal' fica (dados salvos); o nome mostrado é "Legumes e verduras".
  { id: 'vegetal', label: 'Legumes e verduras' },
  { id: 'fruta', label: 'Frutas' },
  { id: 'carboidrato', label: 'Carboidrato' },
  { id: 'leguminosa', label: 'Leguminosa' },
  { id: 'massa', label: 'Massa' },
];
export const compositionLabel = (id) => COMPOSITION.find((c) => c.id === id)?.label ?? id;

export const DIFFICULTIES = [
  { id: 'facil', label: 'Fácil' },
  { id: 'media', label: 'Média' },
  { id: 'dificil', label: 'Difícil' },
];
export const difficultyLabel = (id) => DIFFICULTIES.find((d) => d.id === id)?.label ?? id;

export const RESTRICTIONS = [
  { id: 'vegetariano', label: 'Vegetariano' },
  { id: 'vegano', label: 'Vegano' },
  { id: 'sem-gluten', label: 'Sem glúten' },
  { id: 'sem-lactose', label: 'Sem lactose' },
];
export const restrictionLabel = (id) => RESTRICTIONS.find((r) => r.id === id)?.label ?? id;

// Marcadores dietéticos dos ingredientes, usados para deduzir restrições.
export const DIET_FLAGS = ['carne', 'peixe', 'lactose', 'ovo', 'gluten', 'mel'];

export const MARMITA_STATUS = [
  { id: 'planejada', label: 'Planejada' },
  { id: 'preparada', label: 'Preparada' },
  { id: 'armazenada', label: 'Armazenada' },
  { id: 'consumida', label: 'Consumida' },
];
export const marmitaStatusLabel = (id) => MARMITA_STATUS.find((s) => s.id === id)?.label ?? id;

export const MOVEMENT_TYPES = {
  compra: 'Compra',
  consumo: 'Consumo',
  contagem: 'Contagem',
  ajuste: 'Ajuste manual',
};

export const DEFAULT_SETTINGS = {
  people: 2,
  // Categorias de produto criadas pela casa (Mercado do mês → Estoque): [{ id: 'c-…', label, color }].
  customCategories: [],
  // Dias da semana em que a família costuma ir ao mercado (0 = domingo).
  marketDays: [0, 3],
  // Lista de compras: true = gerada pelo cardápio (ingredientes das receitas);
  // false = só o que a pessoa escreve, dia a dia (ver services/shopping.js).
  shoppingFromMenu: true,
  // Se os lanches contam como pendência quando estão vazios.
  trackSnacks: false,
  // Aba Montessori ligada. Desligada desde a 1.14 (pedido do dono: "deixe inativo, mais simples"):
  // some do menu, do Cardápio e do editor do display, mas o código, a criança e o histórico ficam
  // guardados. Liga de novo em Configurações → Preferências.
  montessori: false,
  // Layout do display e-ink em uso.
  displayLayoutId: null,
  // Tela física (kit TRMNL 7,5" DIY): horários de atualização, fuso e código do
  // endereço da imagem. Formato e regras em src/display/schedule.js.
  displayDevice: DEFAULT_DISPLAY_DEVICE,
};

/** A aba Montessori está ligada? (desligada por padrão; ver `montessori` em DEFAULT_SETTINGS) */
export const montessoriOn = (settings) => settings?.montessori === true;

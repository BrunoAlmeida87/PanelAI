// Comidas de uma refeição no display: separa e arruma o texto para cada jeito de mostrar
// (opção "Como mostrar as comidas" dos cards de cardápio, FOOD_STYLES em model.js).
// Funções puras, testadas em tests/unit/foods.test.js.

/**
 * Lista de comidas de uma refeição. Cada refeição escrita vira uma comida; o que foi
 * escrito junto com "+" (ex.: "Arroz + feijão") também é separado.
 * Com `servings`, as porções vão no fim da comida (ex.: "Lasanha (4)").
 */
export function foodItems(entries, { servings = false } = {}) {
  const out = [];
  for (const e of entries ?? []) {
    const parts = String(e?.text ?? '')
      .split(/\s*\+\s*|\n+/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (!parts.length) continue;
    if (servings && e.servings) parts[parts.length - 1] += ` (${e.servings})`;
    out.push(...parts);
  }
  return out;
}

/** "Purê" vira "purê" no meio da frase; siglas e nomes com outra maiúscula na 1ª palavra ("PF", "McDonald's") ficam. */
export function lowerFirst(text) {
  const s = String(text ?? '');
  const word = s.split(' ')[0];
  if (s.length < 2 || word.slice(1) !== word.slice(1).toLowerCase()) return s;
  return s[0].toLowerCase() + s.slice(1);
}

/** Primeira letra maiúscula (cada comida sozinha numa linha ou etiqueta: "feijão" → "Feijão"). */
export function upperFirst(text) {
  const s = String(text ?? '');
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** "A", "A e B", "A, B e C" (a primeira com maiúscula, as outras em minúscula). */
export function foodSentence(items) {
  const list = (items ?? []).map((t, i) => (i === 0 ? upperFirst(t) : lowerFirst(t)));
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`;
}

/** Primeira comida em destaque e o resto como complemento: { lead, rest: "com b, c e d" }. */
export function foodLead(items) {
  const [first = '', ...others] = items ?? [];
  const lead = upperFirst(first);
  if (!others.length) return { lead, rest: '' };
  const tail = others.map(lowerFirst);
  const joined = tail.length === 1 ? tail[0] : `${tail.slice(0, -1).join(', ')} e ${tail[tail.length - 1]}`;
  return { lead, rest: `com ${joined}` };
}

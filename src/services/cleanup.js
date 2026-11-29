// Limpeza dos dados antigos (versão 1.9, simplificação pedida pelo dono): as receitas, as
// marmitas e o estoque com quantidades saem. Antes, as refeições do cardápio que usavam uma
// receita ou marmita viram comida escrita à mão com o mesmo nome e as mesmas categorias,
// para o cardápio (e o equilíbrio alimentar) não perder nada. Função pura.

/** Refeição de receita/marmita → escrita à mão. Outras ficam como estão. */
export function entryToText(entry, recipesById, marmitasById = {}) {
  if (entry.kind !== 'recipe' && entry.kind !== 'marmita') return entry;
  const recipe = entry.kind === 'recipe' ? recipesById[entry.recipeId] : recipesById[marmitasById[entry.marmitaId]?.recipeId];
  const name = recipe?.name ?? (entry.kind === 'marmita' ? 'Marmita' : 'Receita');
  const text = { id: entry.id, kind: 'text', text: entry.kind === 'marmita' ? `${name} (marmita)` : name };
  if (recipe?.composition?.length) text.composition = [...recipe.composition];
  if (recipe?.protein) text.protein = recipe.protein;
  // Observação da refeição (ex.: "sem pimenta") continua.
  if (entry.note) text.note = entry.note;
  return text;
}

/**
 * Semanas que mudam: { [id]: semana nova } só com as que tinham alguma receita ou marmita.
 */
export function weeksWithoutRecipes(weeks, recipesById, marmitasById = {}) {
  const out = {};
  for (const week of Object.values(weeks ?? {})) {
    let changed = false;
    const meals = {};
    for (const [date, day] of Object.entries(week.meals ?? {})) {
      meals[date] = {};
      for (const slot of Object.keys(day ?? {})) {
        meals[date][slot] = (day[slot] ?? []).map((e) => {
          const next = entryToText(e, recipesById, marmitasById);
          if (next !== e) changed = true;
          return next;
        });
      }
    }
    if (changed) out[week.id] = { ...week, meals };
  }
  return out;
}

/** Há dados antigos para limpar? (receitas, marmitas, catálogo ou estoque com quantidades.) */
export function hasOldData(s) {
  return ['recipes', 'marmitas', 'ingredients', 'pantry'].some((k) => Object.keys(s?.[k] ?? {}).length > 0) || (s?.movements?.length ?? 0) > 0;
}

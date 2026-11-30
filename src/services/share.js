// Textos para compartilhar (WhatsApp / área de transferência).

import { MEAL_SLOTS } from '../models/constants.js';
import { formatDayMonth, formatWeekRange, weekDates, weekdayName } from '../utils/dates.js';

export function entryLabel(entry, { recipesById, marmitasById = {} }) {
  if (!entry) return '';
  switch (entry.kind) {
    case 'recipe':
      return recipesById[entry.recipeId]?.name ?? 'Receita removida';
    case 'marmita': {
      const m = marmitasById[entry.marmitaId];
      const name = recipesById[m?.recipeId]?.name ?? 'Marmita';
      return `Marmita: ${name}`;
    }
    case 'out':
      return entry.text ? `Fora: ${entry.text}` : 'Fora de casa';
    case 'text':
      return entry.text || 'Refeição livre';
    default:
      return '';
  }
}

export function menuToText({ weekId, week, recipesById, marmitasById }) {
  const lines = [`*Cardápio PanelAI* — ${formatWeekRange(weekId)}`, ''];
  for (const date of weekDates(weekId)) {
    const day = week?.meals?.[date] ?? {};
    const parts = [];
    for (const slot of MEAL_SLOTS) {
      const entries = day[slot.id] ?? [];
      if (!entries.length) continue;
      parts.push(`  ${slot.label}: ${entries.map((e) => entryLabel(e, { recipesById, marmitasById })).join(' + ')}`);
    }
    if (!parts.length) continue;
    lines.push(`*${weekdayName(date)} (${formatDayMonth(date)})*`, ...parts, '');
  }
  if (lines.length === 2) lines.push('Nenhuma refeição planejada.');
  return lines.join('\n').trim();
}

export function whatsappUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* tenta o método alternativo */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

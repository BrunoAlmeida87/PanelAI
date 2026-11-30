// Semana do cardápio: a gravada ou uma vazia (a mesma enquanto a semana não muda).

import { useMemo } from 'preact/hooks';
import { useStore } from '../storage/store.js';
import { emptyWeek } from '../services/demand.js';

/** Guarda o último resultado e o devolve enquanto os argumentos forem os mesmos. */
function memoLast(fn) {
  let last = null;
  return (...args) => {
    if (last && last.args.length === args.length && last.args.every((a, i) => a === args[i])) return last.value;
    const value = fn(...args);
    last = { args, value };
    return value;
  };
}

const emptyWeekFor = memoLast((weekId) => emptyWeek(weekId));

export function useWeek(weekId) {
  const s = useStore();
  const stored = s.weeks[weekId];
  return useMemo(() => stored ?? emptyWeekFor(weekId), [stored, weekId]);
}

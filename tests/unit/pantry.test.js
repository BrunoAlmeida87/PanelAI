import { describe, expect, it } from 'vitest';
import { allCategories, categoryLabel, categoryOrder, isCategory, setCustomCategories } from '../../src/models/constants.js';
import { buildBackup, validateBackup } from '../../src/services/backup.js';

describe('categorias criadas pela casa (dados antigos)', () => {
  it('valem no app todo: nome, ordem antes de Outros e validade', () => {
    setCustomCategories([{ id: 'c-pet', label: 'Pet', color: '#123456' }, { id: 'ruim', label: 'X' }, { id: 'c-pet', label: 'Dup' }]);
    try {
      expect(allCategories().map((c) => c.id).slice(-2)).toEqual(['c-pet', 'outros']);
      expect(categoryLabel('c-pet')).toBe('Pet');
      expect(isCategory('c-pet')).toBe(true);
      expect(isCategory('ruim')).toBe(false);
      expect(categoryOrder('c-pet')).toBeLessThan(categoryOrder('outros'));
    } finally {
      setCustomCategories([]);
    }
  });

  it('backup com produto de categoria criada é aceito', () => {
    const file = buildBackup({ settings: { customCategories: [{ id: 'c-pet', label: 'Pet', color: '#123456' }] }, ingredients: { racao: { id: 'racao', name: 'Ração', category: 'c-pet', baseUnit: 'un' } } });
    expect(validateBackup(file).ok).toBe(true);
    const bad = buildBackup({ ingredients: { racao: { id: 'racao', name: 'Ração', category: 'c-pet', baseUnit: 'un' } } });
    expect(validateBackup(bad).ok).toBe(false);
  });
});

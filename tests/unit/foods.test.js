import { describe, expect, it } from 'vitest';
import { foodItems, foodLead, foodSentence, lowerFirst, upperFirst } from '../../src/display/foods.js';
import { FOOD_STYLES, cardType } from '../../src/display/model.js';

const e = (text, servings) => ({ text, servings });

describe('comidas no display (como mostrar)', () => {
  it('cada refeição escrita é uma comida; o que foi escrito com "+" também se separa', () => {
    expect(foodItems([e('Arroz + feijão carioca'), e('Frango grelhado'), e('  '), e('Salada+tomate')])).toEqual(['Arroz', 'feijão carioca', 'Frango grelhado', 'Salada', 'tomate']);
    expect(foodItems([])).toEqual([]);
    expect(foodItems(undefined)).toEqual([]);
  });

  it('porções vão no fim da comida', () => {
    expect(foodItems([e('Lasanha', 4), e('Arroz + feijão', 2)], { servings: true })).toEqual(['Lasanha (4)', 'Arroz', 'feijão (2)']);
    expect(foodItems([e('Lasanha', 4)])).toEqual(['Lasanha']);
  });

  it('em frase: vírgulas e "e", com minúscula no meio (siglas ficam)', () => {
    expect(foodSentence(['Feijão preto', 'Purê de batata', 'Brócolis'])).toBe('Feijão preto, purê de batata e brócolis');
    expect(foodSentence(['arroz', 'Feijão'])).toBe('Arroz e feijão');
    expect(foodSentence(['Sopa'])).toBe('Sopa');
    expect(foodSentence([])).toBe('');
    expect(lowerFirst('PF do dia')).toBe('PF do dia');
    expect(lowerFirst("McDonald's")).toBe("McDonald's");
    expect(upperFirst('feijão')).toBe('Feijão');
  });

  it('destaque: a primeira comida e o resto como complemento', () => {
    expect(foodLead(['Feijão preto', 'Purê', 'Carne moída', 'Brócolis'])).toEqual({ lead: 'Feijão preto', rest: 'com purê, carne moída e brócolis' });
    expect(foodLead(['omelete', 'Arroz'])).toEqual({ lead: 'Omelete', rest: 'com arroz' });
    expect(foodLead(['Sopa'])).toEqual({ lead: 'Sopa', rest: '' });
  });

  it('os dois cards de cardápio têm a opção, e o padrão é o jeito antigo (cards salvos não mudam)', () => {
    for (const type of ['menuDay', 'menuWeek']) {
      const opt = cardType(type).options.find((o) => o.key === 'foodStyle');
      expect(opt.default).toBe('plus');
      expect(opt.choices).toBe(FOOD_STYLES);
    }
    expect(FOOD_STYLES.map((s) => s.id)).toEqual(['plus', 'sentence', 'list', 'tags', 'lead']);
  });
});

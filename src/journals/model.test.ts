import { describe, expect, it } from 'vitest';
import { elapsedMinutes, foodPortion, recipeFood, recoveryAssessment, totals, type Food } from './model';

const food: Food = { id: 'a', name: 'Тестовый продукт', kcal: 200, protein: 10, fat: 4, carbs: 21, fiber: 3 };

describe('учёт питания', () => {
  it('масштабирует порции и суммирует без промежуточного округления', () => {
    const portion = foodPortion(food, 125);
    expect(portion).toMatchObject({ kcal: 250, protein: 12.5, fat: 5, carbs: 26.25, fiber: 3.75 });
    expect(totals([portion, foodPortion(food, 25)]).protein).toEqual(15);
  });

  it('пересчитывает рецепт на съедобную массу готового блюда', () => {
    const recipe = recipeFood({ id: 'r', name: 'Рецепт', yieldGrams: 250, ingredients: [{ food, grams: 125 }] });
    expect(recipe.kcal).toEqual(100);
    expect(foodPortion(recipe, 250).fiber).toEqual(3.75);
  });

  it('не заменяет отсутствующие значения клетчатки нулём', () => {
    expect(totals([foodPortion({ ...food, fiber: undefined }, 100), foodPortion(food, 100)]).fiber).toBeUndefined();
  });
});

describe('учёт сна', () => {
  it('считает продолжительность через полночь и переход часового пояса', () => {
    expect(elapsedMinutes('2026-03-28T23:15:00+01:00', '2026-03-29T07:15:00+02:00')).toBe(420);
    expect(elapsedMinutes('2026-10-25T02:25:00+02:00', '2026-10-25T02:25:00+01:00')).toBe(60);
    expect(elapsedMinutes('2026-10-25T02:25:00+01:00', '2026-10-25T02:25:00+02:00')).toBeUndefined();
  });
});

describe('восстановление', () => {
  it('запрашивает данные и показывает причины осторожной рекомендации', () => {
    expect(recoveryAssessment(null, [], 0).label).toEqual('Недостаточно данных');
    const logs = [
      { id: 'first', date: '2026-04-04', minutes: 450, start: '', end: '', source: 'manual', kind: 'night' },
      { id: 'second', date: '2026-04-05', minutes: 450, start: '', end: '', source: 'manual', kind: 'night' },
      { id: 'third', date: '2026-04-06', minutes: 450, start: '', end: '', source: 'manual', kind: 'night' },
      { id: 'last', date: '2026-04-07', minutes: 260, start: '', end: '', source: 'manual', kind: 'night' },
    ] as const;
    const assessment = recoveryAssessment({ id: 'today', date: '2026-04-07', stress: 5, fatigue: 5 }, logs, 1);
    expect(assessment.label).toEqual('Повышенная усталость');
    expect(assessment.factors).toContain('Последняя ночь была короче ваших недавних ночей.');
  });
});

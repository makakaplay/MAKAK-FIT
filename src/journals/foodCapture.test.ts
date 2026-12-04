import { expect, it } from 'vitest';
import { labelDraft, labelPer100, latestPortion } from './foodCapture';

it('reads Russian labels and does not interpret missing values as zero', () => {
  expect(labelDraft('на 100 г\n182 ккал / 764 кДж\nБелки 10,5 г\nЖиры 0 г\nУглеводы 32 г')).toEqual({ kcal: 182, protein: 10.5, fat: 0, carbs: 32 });
  expect(labelDraft('Белки 4 г\nЖиры 2 г')).toEqual({ protein: 4, fat: 2 });
  expect(labelDraft('Жиры 12 г 4 г')).toEqual({});
});

it('normalizes a weighed serving and rejects incomplete or impossible labels', () => {
  expect(labelPer100({ kcal: 200, protein: 5, fat: 4, carbs: 35 }, 50)).toEqual({ kcal: 400, protein: 10, fat: 8, carbs: 70 });
  expect(() => labelPer100({ protein: 5 }, 100)).toThrow();
  expect(() => labelPer100({ kcal: 200, protein: 20, fat: 20, carbs: 20 }, 30)).toThrow();
});

it('uses the last known portion without looking ahead on a historical day', () => {
  expect(latestPortion([{ date: '2026-01-02', grams: 80, productId: 'x' }, { date: '2026-01-01', grams: 165, productId: 'x' }], 'x', '2026-01-01')).toBe(165);
});

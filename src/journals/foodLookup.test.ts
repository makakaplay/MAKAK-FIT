import { describe, expect, it } from 'vitest';
import { normalizeBarcode, parseFoodFacts } from './foodLookup';
import { foodPortion, totals } from './model';
import { foodDays, knownMicros } from './nutritionPro';

const code = '3017620422003';
const payload = { status: 1, product: { code, product_name_ru: 'Тест', brands: 'Бренд', nutrition_data_per: '100g', nutriments: { 'energy-kcal_100g': 100, proteins_100g: 5, fat_100g: 3, carbohydrates_100g: 10, calcium_100g: 0.12, iron_100g: 0.002 } } };
describe('Nutrition PRO', () => {
  it('checks GTIN checksum and blocks arbitrary input', () => {
    expect(normalizeBarcode(code)).toBe(code);
    expect(normalizeBarcode('3017620422004')).toBeUndefined();
    expect(normalizeBarcode('123/abc')).toBeUndefined();
  });
  it('requires complete per-100g macros and preserves known micronutrients', () => {
    const food = parseFoodFacts(payload, code);
    expect(food).toMatchObject({ calciumMg: 120, ironMg: 2, source: 'Open Food Facts · ODbL' });
    expect(foodPortion(food, 50).calciumMg).toBe(60);
    expect(totals([foodPortion(food, 50), foodPortion(food, 100)]).ironMg).toBe(3);
    expect(knownMicros([food, { kcal: 1, protein: 0, fat: 0, carbs: 0 }])[0]).toMatchObject({ total: 120, known: 1, entries: 2 });
    expect(parseFoodFacts(payload, code).fiber).toBeUndefined();
    expect(() => parseFoodFacts({status:1, product:{...payload.product, nutrition_data_per:'100ml'}},code)).toThrow();
    expect(() => parseFoodFacts({status:1, product:{...payload.product,nutriments:{}}},code)).toThrow();
    expect(() => parseFoodFacts(payload,'12345678')).toThrow();
  });
  it('does not present absent days as zero nutrition', () => {
    expect(foodDays([], '2026-03-01', 2).map(d => d.date)).toEqual(['2026-02-28','2026-03-01']);
    expect(foodDays([], '2026-03-01', 2).every(d => !d.entries.length)).toBe(true);
  });
});

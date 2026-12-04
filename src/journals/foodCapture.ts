import type { MealEntry, NutritionValues } from './model';

export const coreMacros = ['kcal', 'protein', 'fat', 'carbs'] as const;
type LabelValues = Partial<Pick<NutritionValues, typeof coreMacros[number]>>;

export function labelDraft(text: string): LabelValues {
  const result: LabelValues = {};
  const headings = { protein: /^(?:белки?|protein)\s*[:–-]?\s*/i, fat: /^(?:жиры?|(?:total )?fat)\s*[:–-]?\s*/i,
    carbs: /^(?:углеводы?|(?:total )?carbohydrates?)\s*[:–-]?\s*/i };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const energy = [...line.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:ккал|kcal)/gi)];
    if (energy.length === 1 && result.kcal === undefined) result.kcal = Number(energy[0][1].replace(',', '.'));
    for (const key of ['protein', 'fat', 'carbs'] as const) {
      if (!headings[key].test(line) || result[key] !== undefined) continue;
      const value = /^(\d+(?:[.,]\d+)?)\s*(?:г|g)?\s*$/i.exec(line.replace(headings[key], ''));
      if (value) result[key] = Number(value[1].replace(',', '.'));
    }
  }
  return result;
}

export function labelPer100(values: LabelValues, basisGrams: number): Pick<NutritionValues, typeof coreMacros[number]> {
  if (!Number.isFinite(basisGrams) || basisGrams <= 0 || basisGrams > 20000 ||
    coreMacros.some(key => values[key] === undefined || !Number.isFinite(values[key]) || values[key]! < 0)) {
    throw new Error('Проверьте массу и заполните все четыре значения КБЖУ.');
  }
  const { kcal, protein, fat, carbs } = values as Required<LabelValues>;
  const scale = 100 / basisGrams;
  if ((protein + fat + carbs) * scale > 100.5 || kcal * scale > 1000) throw new Error('Проверьте КБЖУ и массу, для которой они указаны.');
  return { kcal: kcal * scale, protein: protein * scale, fat: fat * scale, carbs: carbs * scale };
}

export function latestPortion(meals: readonly Pick<MealEntry, 'date' | 'grams' | 'productId' | 'loggedAt'>[], productId: string, date: string) {
  return meals.filter(row => row.date <= date && row.productId === productId && row.grams > 0 && row.grams <= 20000)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.loggedAt ?? 0) - (a.loggedAt ?? 0))[0]?.grams;
}

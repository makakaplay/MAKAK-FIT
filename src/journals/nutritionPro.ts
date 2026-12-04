import type { MealEntry, NutritionValues } from './model';
export const micronutrients = [
  { key: 'calciumMg', label: 'Кальций', max: 100000 },
  { key: 'ironMg', label: 'Железо', max: 100000 },
] as const;
export type MicroKey = typeof micronutrients[number]['key'];
export function knownMicros(values: readonly NutritionValues[]) {
  return micronutrients.map(item => {
    const known = values.map(value => value[item.key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    return { ...item, known: known.length, total: known.reduce((sum, value) => sum + value, 0), entries: values.length };
  });
}
export function foodDays(meals: readonly MealEntry[], end: string, count: number) {
  const dates = Array.from({ length: count }, (_, index) => {
    const date = new Date(end + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() - count + index + 1);
    return date.toISOString().slice(0, 10);
  });
  const grouped = new Map(dates.map(date => [date, [] as MealEntry[]]));
  for (const meal of meals) grouped.get(meal.date)?.push(meal);
  return dates.map(date => ({ date, entries: grouped.get(date)!, meals: new Set(grouped.get(date)!.map(row => row.meal)).size }));
}

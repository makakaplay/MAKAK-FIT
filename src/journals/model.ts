import type { Row } from '../store';
import type { HealthRecord } from '../devices';

export type NutritionValues = { kcal: number; protein: number; fat: number; carbs: number; fiber?: number; calciumMg?: number; ironMg?: number };
export type Food = Row & NutritionValues & { name: string; brand?: string; barcode?: string; source?: string };
export type MealEntry = Row & NutritionValues & { date: string; meal: string; name: string; grams: number; productId?: string; brand?: string; source?: string; photo?: string; loggedAt?: number; estimated?: boolean };
export type RecipeIngredient = { food: Food; grams: number };
export type Recipe = Row & { name: string; yieldGrams: number; ingredients: RecipeIngredient[]; notes?: string };
export type WaterEntry = Row & { date: string; ml: number };
export type SleepEntry = Row & {
  date: string;
  start: string;
  end: string;
  bed?: string;
  startLocal?: string;
  endLocal?: string;
  bedLocal?: string;
  startOffset?: string;
  endOffset?: string;
  minutes: number;
  kind: 'night' | 'nap';
  awakenings?: number;
  quality?: number;
  energy?: number;
  note?: string;
  source: string;
};

export const metrics = [
  { key: 'weight', label: 'Вес', unit: 'кг', low: 2, high: 600 },
  { key: 'height', label: 'Рост', unit: 'см', low: 30, high: 300 },
  { key: 'chest', label: 'Обхват груди', unit: 'см', low: 1, high: 400 },
  { key: 'waist', label: 'Талия', unit: 'см', low: 1, high: 400 },
  { key: 'shoulders', label: 'Плечи', unit: 'см', low: 1, high: 400 },
  { key: 'biceps', label: 'Бицепс', unit: 'см', low: 1, high: 400 },
  { key: 'forearms', label: 'Предплечье', unit: 'см', low: 1, high: 400 },
  { key: 'thighs', label: 'Бедро', unit: 'см', low: 1, high: 400 },
  { key: 'glutes', label: 'Ягодицы', unit: 'см', low: 1, high: 400 },
  { key: 'calves', label: 'Икра', unit: 'см', low: 1, high: 400 },
  { key: 'bodyFat', label: 'Жир по замеру', unit: '%', low: 0, high: 100 },
] as const;
export type BodyMetric = typeof metrics[number]['key'];
export type BodyEntry = Row & Partial<Record<BodyMetric, number>> & { date: string; photo?: string; note?: string; customName?: string; customValue?: number };

export const wellbeingFields = [
  { key: 'wellbeing', label: 'Общее самочувствие' },
  { key: 'energy', label: 'Энергия' },
  { key: 'mood', label: 'Настроение' },
  { key: 'stress', label: 'Стресс' },
  { key: 'motivation', label: 'Мотивация' },
  { key: 'fatigue', label: 'Усталость' },
  { key: 'soreness', label: 'Мышечная болезненность' },
  { key: 'appetite', label: 'Аппетит' },
] as const;
export type WellbeingField = typeof wellbeingFields[number]['key'];
export type WellbeingEntry = Row & Partial<Record<WellbeingField, number>> & { date: string; pain?: string; note?: string };
export type CycleEntry = Row & { date: string; flow: string; symptoms: string; note: string };
export type PlannedWorkout = Row & { date: string; title: string; notes?: string; programId?: string };
export type JournalSettings = Row & { hideCalories?: boolean; hideBodyCharts?: boolean; waterGoal?: number; mealNames?: string[]; cycleEnabled?: boolean };
export type JournalProfile = Row & { interface?: 'male' | 'female'; age?: number; birthDate?: string; units?: 'metric' | 'imperial' };

export function foodPortion(food: NutritionValues, grams: number): NutritionValues {
  const scale = grams / 100;
  return {
    kcal: food.kcal * scale,
    protein: food.protein * scale,
    fat: food.fat * scale,
    carbs: food.carbs * scale,
    fiber: food.fiber === undefined ? undefined : food.fiber * scale,
    calciumMg: food.calciumMg === undefined ? undefined : food.calciumMg * scale,
    ironMg: food.ironMg === undefined ? undefined : food.ironMg * scale,
  };
}

export function totals(portions: readonly NutritionValues[]): NutritionValues {
  return portions.reduce<NutritionValues>((sum, portion) => ({
    kcal: sum.kcal + portion.kcal,
    protein: sum.protein + portion.protein,
    fat: sum.fat + portion.fat,
    carbs: sum.carbs + portion.carbs,
    fiber: sum.fiber === undefined || portion.fiber === undefined ? undefined : sum.fiber + portion.fiber,
    calciumMg: sum.calciumMg === undefined || portion.calciumMg === undefined ? undefined : sum.calciumMg + portion.calciumMg,
    ironMg: sum.ironMg === undefined || portion.ironMg === undefined ? undefined : sum.ironMg + portion.ironMg,
  }), { kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, calciumMg: 0, ironMg: 0 });
}

export function recipeFood(recipe: Recipe): Food {
  return {
    id: 'recipe:' + recipe.id,
    name: recipe.name,
    ...foodPortion(totals(recipe.ingredients.map(({ food, grams }) => foodPortion(food, grams))), 10000 / recipe.yieldGrams),
  };
}

export function elapsedMinutes(start: string, end: string): number | undefined {
  const minutes = (Date.parse(end) - Date.parse(start)) / 60000;
  return Number.isFinite(minutes) && minutes > 0 ? minutes : undefined;
}

export function localDateTime(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function toInstant(wallTime: string, offset = '') {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wallTime)) return undefined;
  const date = new Date(wallTime + (offset || ''));
  if (!Number.isFinite(date.getTime())) return undefined;
  if (offset) {
    const match = /^([+-])(\d{2}):(\d{2})$/.exec(offset);
    if (!match) return undefined;
    const hours = Number(match[2]);
    const minutes = Number(match[3]);
    if (hours > 14 || minutes >= 60 || (hours === 14 && minutes !== 0)) return undefined;
    const minutesEast = (hours * 60 + minutes) * (match[1] === '-' ? -1 : 1);
    const restored = new Date(date.getTime() + minutesEast * 60000).toISOString().slice(0, 16);
    if (restored !== wallTime) return undefined;
  } else if (localDateTime(date) !== wallTime) {
    return undefined;
  }
  return date.toISOString();
}

export function offsetForInstant(instant: string) {
  const offset = -new Date(instant).getTimezoneOffset();
  const sign = offset < 0 ? '-' : '+';
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
  const minutes = String(Math.abs(offset) % 60).padStart(2, '0');
  return `${sign}${hours}:${minutes}`;
}

const sourceNames: Record<string, string> = { apple: 'Apple Health', android: 'Health Connect', file: 'Импорт файла', 'apple-export':'Apple Health XML', 'mi-file':'Mi Fitness · файл', 'huawei-file':'Huawei Health · файл', 'scale-file':'Умные весы · файл' };

export function combinedSleep(manual: readonly SleepEntry[], health: readonly HealthRecord[]) {
  const all = [...manual];
  // Index intervals by UTC day; only inspect intervals that could overlap.
  const dayMs = 86400000;
  const buckets = new Map<number, { start: number; end: number }[]>();
  function intervalOf(start: string, end: string) {
    const a=Date.parse(start), b=Date.parse(end);
    return Number.isFinite(a)&&Number.isFinite(b)&&b>a&&b-a<=dayMs*2?{start:a,end:b}:undefined;
  }
  function index(interval: {start:number;end:number}) {
    for(let d=Math.floor(interval.start/dayMs);d<=Math.floor((interval.end-1)/dayMs);d++){
      const entries=buckets.get(d)??[];
      entries.push(interval);buckets.set(d,entries);
    }
  }
  for(const entry of manual){const interval=intervalOf(entry.start,entry.end);if(interval)index(interval);}
  const imported = health.filter(row => row.key === 'sleep' && row.unit === 'min').sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
  for (const row of imported) {
    const interval = elapsedMinutes(row.start, row.end);
    const span=intervalOf(row.start,row.end);
    if (!span || interval === undefined || row.value <= 0 || !Number.isFinite(row.value) || row.value > 1440 || row.value > interval + 1) continue;
    let overlap=false;
    for(let d=Math.floor(span.start/dayMs);d<=Math.floor((span.end-1)/dayMs);d++){
      if(buckets.get(d)?.some(other=>span.start<other.end&&other.start<span.end)){overlap=true;break;}
    }
    if(overlap)continue;
    index(span);
    all.push({
      id: row.id, date: localDateTime(new Date(row.end)).slice(0, 10), start: row.start, end: row.end,
      source: [sourceNames[row.source] ?? row.source, row.origin].filter(Boolean).join(' · '),
      minutes: row.value, kind: 'night',
    });
  }
  return all.sort((a, b) => b.date.localeCompare(a.date) || b.end.localeCompare(a.end));
}

export function formatMinutes(minutes: number) {
  const value = Math.max(0, Math.round(minutes));
  const hours = Math.floor(value / 60);
  return hours ? `${hours} ч ${value % 60} мин` : `${value} мин`;
}

export function descending<T extends { date: string }>(list: readonly T[]) {
  return [...list].sort((a, b) => b.date.localeCompare(a.date));
}

export function formatDate(date: string, weekday = false) {
  const value = new Date(date + 'T12:00');
  return Number.isFinite(value.getTime())
    ? new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', ...(weekday ? { weekday: 'short' } : {}) }).format(value)
    : date;
}

export function groupDates<T extends { date: string }>(rows: readonly T[]) {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const list = grouped.get(row.date);
    if (list) list.push(row);
    else grouped.set(row.date, [row]);
  }
  return grouped;
}

export function average(values: readonly number[]) {
  return values.length ? values.reduce((sum, item) => sum + item, 0) / values.length : undefined;
}

export function recoveryAssessment(checkin: WellbeingEntry | null, sleeps: readonly SleepEntry[], recentWorkouts: number, heavySessions = 0) {
  const nights = descending(sleeps.filter(sleep => sleep.kind === 'night'));
  const latest = nights[0];
  const baseline = average(nights.slice(1, 8).map(sleep => sleep.minutes));
  const factors: string[] = [];
  let signals = 0;
  if (latest) {
    factors.push(`Последняя ночь — ${formatMinutes(latest.minutes)}.`);
    if (baseline !== undefined && nights.length >= 4 && latest.minutes <= baseline - 60) {
      signals += 1;
      factors.push('Последняя ночь была короче ваших недавних ночей.');
    }
  }
  if (recentWorkouts) factors.push(`Тренировок за последние два дня — ${recentWorkouts}.`);
  if (heavySessions) factors.push(`Из них с высокой субъективной нагрузкой — ${heavySessions}.`);
  if (checkin?.fatigue !== undefined && checkin.fatigue >= 4) {
    signals += 1;
    factors.push('Вы отметили выраженную усталость.');
  }
  if (checkin?.soreness !== undefined && checkin.soreness >= 4) {
    signals += 1;
    factors.push('Вы отметили выраженную мышечную болезненность.');
  }
  if (checkin?.stress !== undefined && checkin.stress >= 4) {
    signals += 1;
    factors.push('Вы отметили высокий стресс.');
  }
  if (checkin?.energy !== undefined && checkin.energy <= 2) {
    signals += 1;
    factors.push('Вы отметили низкую энергию.');
  }
  if (checkin?.pain?.trim()) {
    return { label: 'Рекомендуется более лёгкая нагрузка', factors: [...factors, 'В дневнике отмечены болезненные ощущения.'], advice: 'При выборе активности ориентируйтесь на самочувствие и избегайте движения, которое вызывает боль.' };
  }
  const checkinHasRatings = checkin && [checkin.fatigue, checkin.soreness, checkin.energy, checkin.stress].some(value => value !== undefined);
  if (!latest || !checkinHasRatings) {
    return { label: 'Недостаточно данных', factors, advice: 'Добавьте последнюю ночь и сегодняшнюю оценку энергии, усталости, стресса или мышечной болезненности.' };
  }
  if (signals && heavySessions && signals < 3) {
    return { label: 'Рекомендуется более лёгкая нагрузка', factors, advice: 'Сверьтесь с планом и текущим самочувствием. Можно выбрать более лёгкий вариант тренировки.' };
  }
  if (signals >= 3) {
    return { label: 'Повышенная усталость', factors, advice: 'С учётом нескольких признаков усталости подумайте, насколько вам сегодня подходит запланированная нагрузка.' };
  }
  if (signals) return { label: 'Умеренная усталость', factors, advice: 'Учитывайте отмеченный фактор, когда будете выбирать интенсивность.' };
  return { label: 'Достаточное восстановление', factors, advice: 'По записанным показателям нет выраженных признаков усталости. Сверьтесь с самочувствием перед тренировкой.' };
}

export function privateChart(profile: JournalProfile | undefined, hidden: boolean | undefined) {
  return profile?.age === undefined || profile.age < 18 || hidden === true;
}

export function hideEnergy(profile: JournalProfile | undefined, hidden: boolean | undefined) {
  return profile?.age === undefined || profile.age < 18 || hidden === true;
}

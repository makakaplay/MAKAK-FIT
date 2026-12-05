import { dayIn, shiftDay, type analyze } from '../../supabase/functions/health/analytics';
import type { Saved } from '../../supabase/functions/health/schema';
import { num, time } from './presentation';

type Analysis = ReturnType<typeof analyze>;
type Meal = Extract<Saved, { type: 'meal' }>;
type MuscleLoad = { sets: number; workouts: number; last: string; interval: number | null;
  exercises: string[]; days: { date: string; value: number }[]; direct: number; indirect: number };

export const muscleNames = {
  chest: 'Грудные', lats: 'Широчайшие', traps: 'Трапеции',
  anterior: 'Передние дельты', lateral: 'Средние дельты', posterior: 'Задние дельты',
  biceps: 'Бицепсы', triceps: 'Трицепсы', forearms: 'Предплечья', abs: 'Пресс', lumbar: 'Поясница',
  glutes: 'Ягодичные', quadriceps: 'Квадрицепсы', hamstrings: 'Задняя поверхность бедра',
  adductors: 'Приводящие', calves: 'Икры',
} as const;
export type Muscle = keyof typeof muscleNames;
const aliases: Record<Muscle, RegExp> = {
  chest: /chest|pectoral|груд/i, lats: /lat(?:s|issimus)|широч/i, traps: /trap|трапец/i,
  anterior: /(?:anterior|front).*delt|передн.*дельт/i, lateral: /(?:side|lateral|middle).*delt|средн.*дельт/i,
  posterior: /(?:posterior|rear).*delt|задн.*дельт/i, biceps: /^biceps?$|бицепс(?!.*бедр)/i, triceps: /triceps?|трицепс/i,
  forearms: /forearm|предплеч/i, abs: /^abs$|abdomin|пресс/i, lumbar: /lumbar|lower.?back|поясниц/i,
  glutes: /glute|ягод/i, quadriceps: /quadriceps?|quads?|квадриц/i, hamstrings: /hamstring|бицепс.*бедр|задн.*бедр/i,
  adductors: /adductor|приводящ/i, calves: /calv(?:es|e)|calf|икр/i,
};
export function muscleKey(value: string) {
  const name = value.trim().toLocaleLowerCase('ru').replace(/[_-]/g, ' ');
  return (Object.keys(muscleNames) as Muscle[]).find(key => key === name || aliases[key].test(name)) ?? name;
}

export function muscleSummary(workouts: Analysis['workouts'], zone: string) {
  const loads = new Map<string, { sets: number; dates: Map<string, number>; workouts: Set<string>; exercises: Set<string>; direct: number; indirect: number }>();
  for (const workout of workouts) {
    const date = dayIn(workout.at, zone);
    for (const movement of workout.movements) {
      const primary = new Set(movement.muscles.map(muscleKey).filter(Boolean));
      const secondary = movement.secondary_muscles?.map(muscleKey).filter(Boolean);
      const tags = [...new Set([...primary,...secondary??[]])];
      if (!movement.sets) continue;
      for (const tag of tags) {
        const value = loads.get(tag) ?? { sets: 0, dates: new Map(), workouts: new Set(), exercises: new Set(), direct:0, indirect:0 };
        const sets = movement.sets / tags.length;
        value.sets += sets;
        value.dates.set(date, (value.dates.get(date) ?? 0) + sets);
        value.workouts.add(workout.id);
        value.exercises.add(movement.name);
        if(secondary?.length){
          if(primary.has(tag))value.direct+=sets;
          else value.indirect+=sets;
        }
        loads.set(tag, value);
      }
    }
  }
  return new Map<string, MuscleLoad>([...loads].map(([tag, value]) => {
    const days = [...value.dates].sort(([a],[b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }));
    const last = days.at(-1)!.date;
    const previous = days.at(-2)?.date;
    return [tag, { sets: value.sets, workouts: value.workouts.size, last, exercises: [...value.exercises], days,direct:value.direct,indirect:value.indirect,
      interval: previous ? Math.round((Date.parse(last) - Date.parse(previous)) / 86400000) : null }];
  }));
}

export function rollingWeight(series: readonly { date: string; weight: number | null }[]) {
  const samples = series.flatMap(item => item.weight === null ? [] : [{ date: item.date, value: item.weight }]);
  let first = 0;
  let sum = 0;
  return samples.map((sample, index) => {
    const cutoff = shiftDay(sample.date, -6);
    sum += sample.value;
    while (samples[first].date < cutoff) sum -= samples[first++].value;
    return { date: sample.date, value: sum / (index - first + 1) };
  });
}

export function calendarDays(anchor: string, mode: 'week' | 'month') {
  const start = mode === 'month' ? anchor.slice(0, 7) + '-01' : anchor;
  const weekday = (new Date(start + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const monday = shiftDay(start, -weekday);
  if (mode === 'week') return Array.from({ length: 7 }, (_, index) => shiftDay(monday, index));
  const next = new Date(start + 'T12:00:00Z');
  next.setUTCMonth(next.getUTCMonth() + 1);
  const length = Math.round((next.getTime() - Date.parse(start + 'T12:00:00Z')) / 86400000);
  return Array.from({ length: Math.ceil((weekday + length) / 7) * 7 }, (_, index) => shiftDay(monday, index));
}

export function mealSummary(rows: Saved[], zone: string) {
  const meals = rows.filter((row): row is Meal => row.type === 'meal' && !row.deleted_at)
    .sort((a,b) => a.recorded_at.localeCompare(b.recorded_at));
  const groups = new Map<string, { name: string; rows: Meal[]; kcal: number | null }>();
  const fields = ['kcal','protein','fat','carbs','fiber','sugar'] as const;
  const totals = Object.fromEntries(fields.map(field => {
    const values = meals.flatMap(row => row.data[field] === undefined ? [] : [row.data[field]]);
    return [field, values.length ? values.reduce((a,b) => a + b, 0) : null];
  })) as Record<typeof fields[number], number | null>;
  const complete = meals.filter(({ data }) => fields.slice(0, 4).every(key => data[key] !== undefined));
  for (const row of meals) {
    const name = row.data.meal?.trim() || 'Без указания приёма';
    const group = groups.get(name) ?? { name, rows: [], kcal: null };
    group.rows.push(row);
    if (row.data.kcal !== undefined) group.kcal = (group.kcal ?? 0) + row.data.kcal;
    groups.set(name, group);
  }
  return { kcal: totals.kcal, meals, groups: [...groups.values()], complete: complete.length,
    macros: { protein: totals.protein, fat: totals.fat, carbs: totals.carbs }, fiber: totals.fiber, sugar: totals.sugar,
    days: new Set(meals.map(row => dayIn(row.recorded_at, zone))).size,
    disagreements: complete.filter(({ data }) => {
      const kcal = data.kcal!;
      const macros = 4 * (data.protein! + data.carbs!) + 9 * data.fat!;
      return Math.abs(macros - kcal) > Math.max(50, Math.max(kcal, macros) * 0.2);
    }) };
}

export function trainingHighlights(exercises: Analysis['exercises']) {
  return exercises.flatMap(exercise => {
    const comparable = new Map<number, { date: string; load: number }[]>();
    for (const point of exercise.points) {
      for (const [reps, load] of Object.entries(point.load_by_reps ?? {})) {
        const values = comparable.get(Number(reps)) ?? [];
        if (values.at(-1)?.date === point.date) values.at(-1)!.load = Math.max(values.at(-1)!.load, load);
        else values.push({ date: point.date, load });
        comparable.set(Number(reps), values);
      }
    }
    return [...comparable].flatMap(([reps, values]) => {
      if (values.length < 2) return [];
      const current = values.at(-1)!;
      const previous = values.at(-2)!;
      if (current.load === previous.load) return [];
      return [{ key: exercise.key, name: exercise.name, reps, current: current.load, previous: previous.load,
        from: previous.date, to: current.date, change: current.load - previous.load }];
    }).sort((a,b) => b.to.localeCompare(a.to) || Math.abs(b.change)-Math.abs(a.change)).slice(0, 1);
  }).sort((a,b) => b.to.localeCompare(a.to));
}

export type Observation = { title: string; detail: string; tone?: 'up' | 'note' };
export function observations(report: Analysis, previous?: Analysis | null): Observation[] {
  const info: Observation[] = [];
  for (const item of trainingHighlights(report.exercises).slice(0,2)) {
    info.push({ title: item.name, detail: `${item.from} – ${item.to} · ${num(item.previous)} → ${num(item.current,'кг')} при ${item.reps} повт. · два сопоставимых дня`, tone: item.change > 0 ? 'up' : 'note' });
  }
  if (previous?.totals.volume != null && report.totals.volume != null) {
    info.push({ title: 'Тренировочный тоннаж', detail: `За два периода зарегистрировано ${num(previous.totals.volume)} → ${num(report.totals.volume,'кг × повт.')} · подходы с известным внешним весом.` });
  }
  const sleepDays = report.series.filter(row => row.sleep !== null).length;
  if (sleepDays < 3) info.push({ title: 'Мало записей сна', detail: `Дней с данными за период · ${sleepDays}. Для сравнения полезно записать ещё несколько ночей.`, tone: 'note' });
  else if (report.sleep.shortage_minutes && report.sleep.minimum) {
    info.push({ title: 'Продолжительность сна', detail: `Средний сон ${time(report.averages.sleep)} · нижний возрастной ориентир ${time(report.sleep.minimum)} · ${sleepDays} дней с записями.` });
  }
  const last = report.series.filter(row => row.fatigue !== null).slice(-2);
  if (last.length === 2 && last[1].fatigue! > last[0].fatigue!) {
    info.push({ title: 'Оценка усталости выросла', detail: `${last[0].date} – ${last[1].date} · ${num(last[0].fatigue)} → ${num(last[1].fatigue,'/ 10')} · две самооценки.`, tone: 'note' });
  }
  const mealDays = report.series.filter(row => row.meals !== null);
  const withMacros = mealDays.filter(row => [row.protein,row.fat,row.carbs].every(value => value !== null)).length;
  if (withMacros < mealDays.length) info.push({ title: 'КБЖУ заполнены частично', detail: `Дней с зарегистрированными БЖУ · ${withMacros} из ${mealDays.length} дней с питанием.`, tone: 'note' });
  const active = report.series.filter(row=>row.sessions>0);
  if(active.length>=2)info.push({title:'Регулярность тренировок',detail:`Дней с тренировками · ${active.length}. Последние записи · ${active.at(-2)!.date} и ${active.at(-1)!.date}.`});
  const [first,second] = [...report.muscles].sort((a,b)=>(b.sets??0)-(a.sets??0));
  if(first?.sets&&second?.sets&&first.sets>=2*second.sets)info.push({title:'Нагрузка сосредоточена на одной группе',
    detail:`${first.muscle} · ${num(first.sets,'подх.')}; следующая по нагрузке группа ${second.muscle} · ${num(second.sets,'подх.')}. Учитываются указанные в упражнениях группы.`,tone:'note'});
  const loadSleep=report.relations.sleep_load;
  if(loadSleep.r!==null)info.push({title:'Сон и тренировочный объём',detail:`Совместных наблюдений · ${loadSleep.days} дн. Коэффициент корреляции · ${num(loadSleep.r)}.`});
  return info;
}

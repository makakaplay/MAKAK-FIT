import type { Saved } from './schema.ts';

type Workout = Extract<Saved, { type: 'workout' }>;
type Sleep = Extract<Saved, { type: 'sleep' }>;
export const sleepMinutes = (row: Sleep) => row.data.minutes ?? Math.round((Date.parse(row.data.end) - Date.parse(row.data.start)) / 60000);
export const mean = (numbers: number[]) => numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null;
const total = (numbers: number[]) => numbers.length ? numbers.reduce((a, b) => a + b, 0) : null;
const max = (numbers: number[]) => numbers.length ? Math.max(...numbers) : null;
const finite = (numbers: (number | undefined | null)[]) => numbers.filter((value): value is number => typeof value === 'number');
export const shiftDay = (day: string, delta: number) => {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
};
export const dayIn = (stamp: string | Date, zone: string) => {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(stamp));
  const field = (name: string) => parts.find(part => part.type === name)?.value;
  return [field('year'), field('month'), field('day')].join('-');
};
const minuteIn = (stamp: string, zone: string) => {
  const [hours, minutes] = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(stamp)).split(':').map(Number);
  return hours * 60 + minutes;
};
const rounded = (value: number | null) => value === null ? null : Math.round(value * 100) / 100;
const clockSpread = (values: number[]) => {
  if (values.length < 2) return null;
  const radians = values.map(value => value / 1440 * 2 * Math.PI);
  const x = mean(radians.map(Math.cos))!;
  const y = mean(radians.map(Math.sin))!;
  return Math.round(Math.sqrt(-2 * Math.log(Math.max(0.0001, Math.min(1, Math.hypot(x, y))))) * 1440 / (2 * Math.PI));
};

export function workoutStats(workout: Workout) {
  const movements = workout.data.exercises.map(exercise => {
    const sets = exercise.sets.filter(set => set.kind !== 'warmup');
    const reps = exercise.mode==='time'||exercise.mode==='distance'?[]:finite(sets.map(set=>set.reps));
    const volumes = finite(sets.map(set => {
      const weight = exercise.mode === 'load' ? set.load_kg : exercise.mode === 'added_load' ? set.extra_kg : undefined;
      return weight !== undefined && set.reps !== undefined ? weight * set.reps : null;
    }));
    const loads = finite(sets.map(set => exercise.mode === 'load' ? set.load_kg : exercise.mode === 'added_load' ? set.extra_kg : null));
    const load_by_reps: Record<number, number> = {};
    for (const set of sets) {
      const weight = exercise.mode === 'load' ? set.load_kg : exercise.mode === 'added_load' ? set.extra_kg : undefined;
      if (set.reps !== undefined && weight !== undefined) load_by_reps[set.reps] = Math.max(load_by_reps[set.reps] ?? 0, weight);
    }
    const e1rm = exercise.mode === 'load' ? max(finite(sets.map(set => set.load_kg && set.reps && set.reps <= 10
      ? set.reps === 1 ? set.load_kg : set.load_kg * (1 + set.reps / 30) : null))) : null;
    return {
      key: JSON.stringify([exercise.exercise_id, exercise.equipment, exercise.mode, exercise.name.toLocaleLowerCase('ru')]),
      exercise_id: exercise.exercise_id, name: exercise.name, equipment: exercise.equipment, mode: exercise.mode,
      muscles: exercise.muscles, secondary_muscles: exercise.secondary_muscles,
      load: max(loads), best_reps: max(reps),
      max_seconds: max(finite(sets.map(set => set.seconds))), max_distance: max(finite(sets.map(set => set.distance_m))),
      e1rm: rounded(e1rm), volume: total(volumes), sets: sets.length, reps: total(reps), load_by_reps,
      assistance: max(finite(sets.map(set => set.assistance_kg))), mean_rpe: rounded(mean(finite(sets.map(set => set.rpe)))),
      mean_rir: rounded(mean(finite(sets.map(set => set.rir)))),
      mean_rest: rounded(mean(finite(sets.map(set => set.rest_seconds)))),
    };
  });
  return { id: workout.id, at: workout.recorded_at, title: workout.data.title, movements, volume: total(finite(movements.map(m => m.volume))),
    sets: movements.reduce((a, b) => a + b.sets, 0), reps: total(finite(movements.map(m => m.reps))),
    duration: workout.data.duration_seconds ?? (workout.data.ended_at ? Math.round((Date.parse(workout.data.ended_at) - Date.parse(workout.recorded_at)) / 1000) : null),
    kcal: workout.data.energy_kcal ?? null, kcal_source: workout.data.energy_source ?? null, difficulty: workout.data.difficulty ?? null };
}

function correlation(pairs: [number, number][]) {
  if (pairs.length < 5) return { days: pairs.length, r: null };
  const x = mean(pairs.map(p => p[0]))!, y = mean(pairs.map(p => p[1]))!;
  const dx = pairs.map(p => p[0] - x), dy = pairs.map(p => p[1] - y);
  const denominator = Math.hypot(...dx) * Math.hypot(...dy);
  return { days: pairs.length, r: denominator ? rounded(dx.reduce((s, d, i) => s + d * dy[i], 0) / denominator) : null };
}

export function ageAt(birthDate: string | null, today: string) {
  return birthDate ? +today.slice(0,4) - +birthDate.slice(0,4) - Number(today.slice(5) < birthDate.slice(5)) : null;
}
export function sleepMinimum(age: number | null) {
  if (age === null || age < 6) return null;
  return age < 13 ? 540 : age < 18 ? 480 : age >= 65 ? 420 : 420;
}

export function workoutRecords(workouts: ReturnType<typeof workoutStats>[], zone: string, from?: string, to?: string) {
  const best = new Map<string, number>();
  const recent = [] as { date: string; key: string; name: string; value: number; unit: string; workout_id: string }[];
  for (const workout of [...workouts].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id))) {
    const date=dayIn(workout.at,zone);
    if(to&&date>to)continue;
    for (const item of workout.movements) {
      const metric = item.mode==='load'||item.mode==='added_load'?[item.load,'кг'] as const
        :item.mode==='bodyweight'?[item.best_reps,'повт.'] as const
        :item.mode==='time'?[item.max_seconds,'с'] as const
        :item.mode==='distance'?[item.max_distance,'м'] as const:null;
      if(!metric||metric[0]===null)continue;
      const [value,unit]=metric, previous=best.get(item.key);
      if(previous===undefined||value>previous){
        best.set(item.key,value);
        if(previous!==undefined&&(!from||date>=from))recent.push({date,key:item.key,name:item.name,value,unit,workout_id:workout.id});
      }
    }
  }
  return recent.reverse();
}

export function analyze(rows: Saved[], zone: string, from?: string, to?: string, age: number | null = null) {
  const groups = new Map<string, Saved[]>();
  const all = rows.filter(row => !row.deleted_at);
  for (const row of all) {
    const date = dayIn(row.recorded_at, zone);
    if ((from && date < from) || (to && date > to)) continue;
    const entries = groups.get(date);
    if (entries) entries.push(row);
    else groups.set(date, [row]);
  }
  const workouts = [] as ReturnType<typeof workoutStats>[];
  const byExercise = new Map<string, ({ workout_id: string; date: string } & ReturnType<typeof workoutStats>['movements'][number])[]>();
  const muscles = new Map<string, number>();
  const foods = new Map<string,{name:string;count:number}>();
  const mealsByType=new Map<string,number>();
  const waterByHour = Array.from({ length: 24 }, () => null as number | null);
  const series = [...groups.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([date, entries]) => {
    const newest = [...entries].sort((a,b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));
    const sleep = entries.filter(row => row.type === 'sleep');
    const nutrition = entries.filter(row => row.type === 'meal');
    for(const entry of nutrition) {
      const key=entry.data.name.trim().toLocaleLowerCase('ru');
      const value=foods.get(key)??{name:entry.data.name,count:0};
      value.count++;
      foods.set(key,value);
      const meal=entry.data.meal?.trim()||'Без указания приёма';
      mealsByType.set(meal,(mealsByType.get(meal)??0)+1);
    }
    const liquids = entries.filter(row => row.type === 'water');
    const recovery = entries.filter(row => row.type === 'recovery');
    const movement = entries.filter(row => row.type === 'activity');
    const night = newest.find(row => row.type === 'sleep' && row.data.kind === 'night');
    const latestWeight = newest.find(row => row.type === 'body_weight');
    const measures = newest.filter(row => row.type === 'measurement');
    const sessions = newest.filter((row): row is Workout => row.type === 'workout' && row.data.status === 'finished').map(workoutStats).reverse();
    for (const workout of sessions) {
      workouts.push(workout);
      for (const exercise of workout.movements) {
        const points = byExercise.get(exercise.key) ?? [];
        points.push({ ...exercise, workout_id: workout.id, date });
        byExercise.set(exercise.key, points);
        const distinct = [...new Set(exercise.muscles)];
        for (const target of distinct) muscles.set(target, (muscles.get(target) ?? 0) + exercise.sets / distinct.length);
      }
    }
    for (const water of liquids) {
      const hour = Math.floor(minuteIn(water.recorded_at, zone) / 60);
      waterByHour[hour] = (waterByHour[hour] ?? 0) + water.data.ml;
    }
    return {
      date, weight: latestWeight?.data.value ?? null, measurements: Object.fromEntries(measures.reverse().map(row => [row.data.metric, row.data.value])),
      kcal: total(finite(nutrition.map(row => row.data.kcal))), protein: total(finite(nutrition.map(row => row.data.protein))),
      fat: total(finite(nutrition.map(row => row.data.fat))), carbs: total(finite(nutrition.map(row => row.data.carbs))),
      estimated_meals: nutrition.filter(row => row.confidence === 'estimated').length, meals: nutrition.length || null,
      water: total(liquids.map(row => row.data.ml)), sleep: total(sleep.map(sleepMinutes)),
      bedtime: night?.type === 'sleep' ? minuteIn(night.data.start, zone) : null,
      wake: night?.type === 'sleep' ? minuteIn(night.data.end, zone) : null,
      fatigue: mean(finite(recovery.map(row => row.data.fatigue))), readiness: mean(finite(recovery.map(row => row.data.readiness))),
      mood: mean(finite(recovery.map(row => row.data.mood))), hrv: mean(finite(recovery.map(row => row.data.hrv_ms))),
      pulse: mean(finite(recovery.map(row => row.data.resting_bpm))),
      soreness: mean(finite(recovery.map(row => row.data.soreness))), stress: mean(finite(recovery.map(row => row.data.stress))),
      sleep_quality: mean(finite(sleep.map(row => row.data.quality))),
      fiber: total(finite(nutrition.map(row => row.data.fiber))), sugar: total(finite(nutrition.map(row => row.data.sugar))),
      full_meals: nutrition.filter(row=>[row.data.kcal,row.data.protein,row.data.fat,row.data.carbs].every(value=>value!==undefined)).length,
      steps: total(finite(movement.map(row => row.data.steps))), active_minutes: total(finite(movement.map(row => row.data.active_minutes))),
      sessions: sessions.length, volume: total(finite(sessions.map(session => session.volume))),
      best_e1rm: max(finite(sessions.flatMap(session => session.movements.map(exercise => exercise.e1rm)))),
      types: [...new Set(entries.map(row => row.type))],
    };
  });
  const metric = (name: 'kcal' | 'protein' | 'fat' | 'carbs' | 'water' | 'sleep' | 'steps' | 'active_minutes' | 'meals') => total(finite(series.map(row => row[name])));
  const average = (name: 'kcal' | 'protein' | 'fat' | 'carbs' | 'water' | 'sleep' | 'steps' | 'active_minutes' | 'meals') => rounded(mean(finite(series.map(row => row[name]))));
  const weights = finite(series.map(row => row.weight));
  const metrics = [...new Set(series.flatMap(row => Object.keys(row.measurements)))].map(metric => {
    const points = series.filter(row => row.measurements[metric] !== undefined).map(row => ({ date: row.date, value: row.measurements[metric] }));
    return { metric, points, mean: rounded(mean(points.map(point => point.value))), change: points.length > 1 ? rounded(points.at(-1)!.value - points[0].value) : null };
  });
  const first = from ?? series[0]?.date;
  const last = to ?? series.at(-1)?.date;
  const calendarDays = first && last && first <= last ? Math.round((Date.parse(last) - Date.parse(first)) / 86400000) + 1 : null;
  const sleepThreshold = sleepMinimum(age);
  type Metric = 'sleep' | 'mood' | 'readiness' | 'volume' | 'fatigue' | 'kcal' | 'steps' | 'weight';
  const sameDay = (a: Metric, b: Metric) => correlation(series.flatMap(row => row[a] !== null && row[b] !== null ? [[row[a]!, row[b]!] as [number, number]] : []));
  // Strength is compared within the same exercise, equipment and load mode.
  const dayIndex = new Map(series.map(row => [row.date, row]));
  const exercises = [...byExercise.values()].map(points => {
    const byDate = new Map<string, number>();
    for (const point of points) if (point.e1rm !== null) byDate.set(point.date, Math.max(byDate.get(point.date) ?? 0, point.e1rm));
    const best = max(finite(points.map(point => point.load)));
    return {
      key: points[0].key, exercise_id: points[0].exercise_id, name: points[0].name, mode: points[0].mode, equipment: points[0].equipment, points,
      best_load: best, personal_record: best === null ? null : points.find(point => point.load === best)?.date,
      best_e1rm: max(finite(points.map(point => point.e1rm))),
      change: points[0].load !== null && points.at(-1)!.load !== null && points.length > 1 ? rounded(points.at(-1)!.load! - points[0].load) : null,
      sleep_strength: correlation([...byDate.entries()].flatMap(([date, value]) => {
        const sleep = dayIndex.get(date)?.sleep;
        return sleep == null ? [] : [[sleep, value] as [number, number]];
      })),
      rest_strength: correlation([...byDate.entries()].flatMap(([date, value]) => {
        const previous = dayIndex.get(shiftDay(date, -1));
        return previous ? [[previous.sessions ? 0 : 1, value] as [number, number]] : [];
      })),
    };
  });
  return {
    from: first ?? null, to: last ?? null, series, workouts, exercises, measurements: metrics,
    muscles: [...muscles.entries()].sort((a,b) => b[1] - a[1]).map(([muscle, sets]) => ({ muscle, sets: rounded(sets) })),
    water_by_hour: waterByHour, missing_days: calendarDays === null ? null : calendarDays - series.length, recorded_days: series.length,
    nutrition: { foods: [...foods.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)).slice(0,12),
      meal_types:[...mealsByType].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count) },
    personal_records:workoutRecords(workouts,zone,from,to),
    averages: { kcal: average('kcal'), protein: average('protein'), fat: average('fat'), carbs: average('carbs'), water: average('water'), sleep: average('sleep'), meals: average('meals') },
    totals: { kcal: metric('kcal'), protein: metric('protein'), fat: metric('fat'), carbs: metric('carbs'), water: metric('water'), steps: metric('steps'), active_minutes: metric('active_minutes'),
      sessions: workouts.length, volume: total(finite(workouts.map(row => row.volume))), sets: workouts.reduce((count,row) => count + row.sets,0),
      reps: total(finite(workouts.map(row => row.reps))), duration: total(finite(workouts.map(row => row.duration))) },
    weight_change: weights.length > 1 ? rounded(weights.at(-1)! - weights[0]) : null,
    sleep: { minimum: sleepThreshold, shortage_minutes: sleepThreshold === null ? null : rounded(mean(finite(series.map(row => row.sleep)).map(value => Math.max(0,sleepThreshold - value)))),
      bedtime_spread: clockSpread(finite(series.map(row => row.bedtime))), wake_spread: clockSpread(finite(series.map(row => row.wake))) },
    relations: { sleep_recovery: sameDay('sleep','readiness'), sleep_load: sameDay('sleep','volume'), sleep_mood: sameDay('sleep','mood'),
      load_fatigue: sameDay('volume','fatigue'), kcal_steps: sameDay('kcal','steps'), kcal_weight: sameDay('kcal','weight') },
  };
}

export function recoveryScore(rows: Saved[], zone: string, today: string, age: number | null) {
  const localDays = new Map<string, Saved[]>();
  for (const row of rows.filter(row => !row.deleted_at)) {
    const date = dayIn(row.recorded_at, zone);
    if (date > today || date < shiftDay(today,-28)) continue;
    const entries = localDays.get(date) ?? [];
    entries.push(row);
    localDays.set(date, entries);
  }
  const current = localDays.get(today) ?? [];
  const bedtime = current.filter(row => row.type === 'sleep');
  const recent = current.filter(row => row.type === 'recovery').sort((a,b) => Date.parse(b.recorded_at)-Date.parse(a.recorded_at));
  const factors: { label: string; score: number; observed: string }[] = [];
  const minimum = sleepMinimum(age);
  const sleep = total(bedtime.map(sleepMinutes));
  if (sleep !== null && minimum) factors.push({ label: 'Сон', score: Math.min(100, sleep / minimum * 100), observed: sleep + ' мин. за сутки' });
  const subjective = recent[0]?.data;
  const ratings = finite([subjective?.readiness, subjective?.energy, subjective?.fatigue ? 11-subjective.fatigue : null, subjective?.soreness ? 11-subjective.soreness : null]);
  if (ratings.length) factors.push({ label: 'Самочувствие', score: (mean(ratings)!-1)*100/9, observed: ratings.length + ' оценок по шкале 1–10' });
  const sessions = [...localDays.entries()].filter(([date]) => date >= shiftDay(today,-2))
    .flatMap(([,rows]) => rows.filter(row => row.type === 'workout' && row.data.status === 'finished'));
  const intensity = finite(sessions.map(row => row.type === 'workout' ? row.data.difficulty : null));
  if (intensity.length) factors.push({ label: 'Нагрузка за 3 дня', score: Math.max(0,100-mean(intensity)!*5-sessions.length*5), observed: sessions.length + ' завершённых тренировок' });
  for (const key of ['resting_bpm','hrv_ms'] as const) {
    const baseline = [...localDays.entries()].filter(([date]) => date < today)
      .flatMap(([,data]) => {
        const value = mean(finite(data.map(row => row.type === 'recovery' ? row.data[key] : null)));
        return value === null ? [] : [value];
      });
    const value = subjective?.[key], usual = mean(baseline);
    if (baseline.length >= 7 && usual && value !== undefined) {
      const adverse = key === 'resting_bpm' ? (value-usual)/usual : (usual-value)/usual;
      factors.push({ label: key === 'resting_bpm' ? 'Пульс покоя' : 'HRV', score: Math.max(0,100-Math.max(0,adverse)*220), observed: 'сравнение с ' + baseline.length + ' днями' });
    }
  }
  return { score: factors.length >= 2 ? Math.round(mean(factors.map(f => f.score))!) : null,
    confidence: factors.length >= 4 ? 'high' : factors.length >= 2 ? 'limited' : 'insufficient',
    factors: factors.map(f => ({ ...f, score: Math.round(f.score) })), medical_diagnosis: false };
}

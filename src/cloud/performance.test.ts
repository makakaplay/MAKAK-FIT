import { describe, expect, it } from 'vitest';
import { analyze } from '../../supabase/functions/health/analytics';
import type { Input, Saved } from '../../supabase/functions/health/schema';
import { calendarDays, mealSummary, muscleSummary, rollingWeight, trainingHighlights } from './performance';

function row<T extends Input['type']>(type: T, data: Extract<Input, { type: T }>['data'], date: string, id = date): Saved {
  return { id, profile_id: 'p', type, data, source: 'manual', confidence: 'measured', idempotency_key: 'fixture-key',
    revision: 1, deleted_at: null, recorded_at: date, created_at: date, updated_at: date } as Saved;
}

describe('performance analytics', () => {
  it('uses local calendar windows without filling missed weigh-ins', () => {
    const weights = [
      { date: '2026-11-28', weight: 67 }, { date: '2026-11-30', weight: 70 },
      { date: '2026-12-05', weight: null }, { date: '2026-12-06', weight: 72 },
    ];
    expect(rollingWeight(weights)).toEqual([
      { date: '2026-11-28', value: 67 }, { date: '2026-11-30', value: 68.5 }, { date: '2026-12-06', value: 71 },
    ]);
  });

  it('retains explicit zero macros, measures completeness, and compares only complete macro estimates', () => {
    const meals = [
      row('meal', { name: 'Рис', kcal: 400, protein: 10, fat: 0, carbs: 20, meal: 'Обед' }, '2026-12-01T10:00:00Z'),
      row('meal', { name: 'Кефир', kcal: 200 }, '2026-12-01T16:00:00Z'),
    ];
    const stats = mealSummary(meals, 'Europe/Moscow');
    expect(stats.complete).toBe(1);
    expect(stats.kcal).toBe(600);
    expect(stats.macros).toEqual({ protein: 10, fat: 0, carbs: 20 });
    expect(stats.disagreements.map(item => item.data.name)).toEqual(['Рис']);
    expect(stats.groups.map(item => item.name)).toEqual(['Обед', 'Без указания приёма']);
  });

  it('counts workout dates and working sets by normalized muscle, with comparable strength points', () => {
    const workout = (date: string, load: number) => row('workout', { title: 'Верх', status: 'finished', exercises: [
      { exercise_id: 'press', name: 'Жим', equipment: 'barbell', mode: 'load', muscles: ['Chest', 'грудь'],
        sets: [{ kind: 'work', load_kg: load, reps: 6 }, { kind: 'warmup', load_kg: 30, reps: 10 }] },
    ] }, date);
    const stats = analyze([workout('2026-12-01T18:00:00Z', 50), workout('2026-12-03T18:00:00Z', 55)], 'Europe/Moscow');
    expect(muscleSummary(stats.workouts, 'Europe/Moscow').get('chest')).toMatchObject({ sets: 2, workouts: 2, interval: 2 });
    expect(trainingHighlights(stats.exercises)).toMatchObject([{ change: 5, previous: 50, current: 55, reps: 6 }]);
  });

  it('lays out complete calendar weeks and starts on Monday', () => {
    const days = calendarDays('2026-12-06', 'month');
    expect(days[0]).toBe('2026-11-30');
    expect(days.at(-1)).toBe('2027-01-03');
    expect(calendarDays('2026-12-06', 'week')).toEqual(days.slice(0, 7));
  });
});

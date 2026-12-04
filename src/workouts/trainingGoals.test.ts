import { expect, it } from 'vitest'
import { activityGoals } from './goalProgress'
import type { WorkoutRow } from './engine'

it('считает тренировочные дни один раз и включает воскресенье в неделю понедельника', () => {
  const recorded = (id: string, date: string, done: boolean): WorkoutRow => ({
    id, date, data: { title: id, startedAt: 1, endedAt: 2, pausedMs: 0, note: '', exercises: [{
      id: 'item', exerciseId: 'push-up', name: 'Отжимания', muscle: 'Грудь', mode: 'body', rest: 90,
      sets: [{ id: 'set', kind: 'work', reps: 6, doneAt: done ? 2 : undefined }],
    }] },
  })
  expect(activityGoals([
    recorded('four', '2026-12-03', true), recorded('five', '2026-12-04', true), recorded('same', '2026-12-04', true),
    recorded('six', '2026-12-05', false), recorded('future', '2026-12-07', true), recorded('old', '2026-11-29', true),
  ], '2026-12-06')).toEqual({ week: 2, month: 2, current: 0, best: 2 })
})

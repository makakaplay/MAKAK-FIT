import { describe, expect, it } from 'vitest'
import { activeSeconds, computeRecords, newSet, restSeconds, sessionTotals } from './engine'
import type { Workout } from './engine'
import { exerciseCatalog } from './catalog'

const workout: Workout = {
  title: 'Пробная тренировка', startedAt: 1_000, pausedMs: 0, exercises: [], note: '',
}

describe('учёт тренировки', () => {
  it('восстанавливает время из отметок и исключает паузы', () => {
    expect(activeSeconds({ ...workout, pausedAt: 11_000, pausedMs: 3_000 }, 30_000)).toBe(7)
    expect(activeSeconds({ ...workout, endedAt: 21_000, pausedMs: 3_000 }, 30_000)).toBe(17)
    expect(restSeconds({ total: 60, endsAt: 61_000 }, 20_999)).toBe(41)
    expect(restSeconds({ total: 60, remaining: 21 }, 90_000)).toBe(21)
    expect(restSeconds({ total: 60, endsAt: 61_000 }, 90_000)).toBe(0)
  })

  it('считает выполненные подходы и не включает разминку в рекорды', () => {
    const data: Workout = {
      ...workout, endedAt: 16_000,
      exercises: [{
        id: 'item', exerciseId: 'bench-press', name: 'Жим', muscle: 'Грудь', mode: 'weight', rest: 90,
        sets: [
          { ...newSet(), kind: 'warmup', kg: 55, reps: 12, doneAt: 1_200 },
          { ...newSet(), kg: 40, reps: 8, doneAt: 2_500 },
          { ...newSet(), kg: 80, reps: 10 },
        ],
      }],
    }
    expect(sessionTotals(data)).toEqual({ planned: 3, completed: 2, reps: 20, volume: 320, seconds: 0, distance: 0 })
    const records = computeRecords([{ id: 'workout', date: '2026-01-02', data }])
    expect(records.find((record) => record.kind === 'weight')?.value).toBe(40)
    expect(records.find((record) => record.kind === 'estimated')?.value).toBe(50.67)
    expect(records.find((record) => record.kind === 'volume')?.value).toBe(320)
  })

  it('содержит более двухсот упражнений без повторяющихся имён или идентификаторов', () => {
    expect(exerciseCatalog.length).toBeGreaterThanOrEqual(200)
    expect(new Set(exerciseCatalog.map((item) => item.id)).size).toBe(exerciseCatalog.length)
    expect(new Set(exerciseCatalog.map((item) => item.name)).size).toBe(exerciseCatalog.length)
    expect(exerciseCatalog.every((item) => item.name && item.technique && item.mistakes && item.caution)).toBe(true)
  })
})

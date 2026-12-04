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
    expect(sessionTotals(data)).toMatchObject({ planned: 3, completed: 2, reps: 20, volume: 320, seconds: 0, distance: 0 })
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

  it('считает 5790 кг и 126 повторений для контрольной тренировки', () => {
    const data: Workout = { ...workout, exercises: [[50, 10], [40, 12], [80, 10], [15, 10]].map(([kg, reps], index) => ({
      id: `item-${index}`, exerciseId: `exercise-${index}`, name: `Упражнение ${index}`, muscle: 'Всё тело', mode: 'weight', rest: 90,
      sets: Array.from({ length: 3 }, () => ({ ...newSet({ kg, reps }), doneAt: 2000 })),
    })) }
    expect(sessionTotals(data)).toMatchObject({ exercises: 4, completed: 12, work: 12, reps: 126, volume: 5790 })
  })

  it('сохраняет старый ручной рекорд без режима в истории жима', () => {
    const rows = [{ id: 'later', date: '2026-01-03', data: { ...workout, exercises: [
      { id: 'bench', exerciseId: 'bench-press', name: 'Жим', muscle: 'Грудь', mode: 'weight' as const, rest: 90,
        sets: [{ ...newSet({ kg: 90, reps: 3 }), doneAt: 2000 }] },
    ] } }]
    const entries = computeRecords(rows, [{ id: 'manual', exerciseId: 'bench-press', exercise: 'Жим', kind: 'weight', value: 100,
      date: '2026-01-02', source: 'manual' }])
    expect(entries.filter(entry => entry.kind === 'weight').map(entry => entry.value)).toEqual([100])
  })

  it('разделяет рабочий тоннаж, разминку, отягощение для собственного веса и помощь', () => {
    const data: Workout = { ...workout, exercises: [
      { id: 'a', exerciseId: 'lift', name: 'Подъём', muscle: 'Спина', mode: 'weight', rest: 90, sets: [
        { ...newSet({ kind: 'warmup', kg: 20, reps: 10 }), doneAt: 2000 },
        { ...newSet({ kind: 'drop', kg: 30, reps: 5, side: 'left', underLoad: 14 }), doneAt: 3000 },
        newSet({ kg: 500, reps: 100 }),
      ] },
      { id: 'b', exerciseId: 'lift', name: 'Подъём', muscle: 'Спина', mode: 'body', rest: 90,
        sets: [{ ...newSet({ addedKg: 8, reps: 5, underLoad: 25 }), doneAt: 4000 }] },
      { id: 'c', exerciseId: 'lift', name: 'Подъём', muscle: 'Спина', mode: 'assisted', rest: 90,
        sets: [{ ...newSet({ kg: 40, reps: 6 }), doneAt: 4500 }] },
    ] }
    expect(sessionTotals(data)).toMatchObject({ exercises: 3, warmup: 1, work: 2, drop: 1, reps: 26, workingReps: 16,
      volume: 150, totalVolume: 350, addedVolume: 40, underLoad: 39 })
    const best = computeRecords([{ id: 'workout', date: '2026-01-02', data }]).filter(record => record.kind === 'reps')
    expect(best).toHaveLength(3)
    expect(best).toEqual(expect.arrayContaining([
      expect.objectContaining({ mode: 'weight', side: 'left', value: 5 }),
      expect.objectContaining({ mode: 'body', value: 5 }),
      expect.objectContaining({ mode: 'assisted', value: 6 }),
    ]))
  })
})

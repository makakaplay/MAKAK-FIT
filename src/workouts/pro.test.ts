import { describe, it, expect } from 'vitest'
import { plateLoad, previousSets, matchingSet, estimatedMax, exerciseTrend, muscleLoad, copyLoad } from './pro'
import type { WorkoutRow, WorkoutSet } from './engine'
const sets: WorkoutSet[] = [
  { id: 'a', kind: 'warmup', kg: 20, reps: 12, doneAt: 1 },
  { id: 'b', kind: 'work', kg: 60, reps: 8, doneAt: 2 },
  { id: 'c', kind: 'work', kg: 55, reps: 10, doneAt: 3 },
  { id: 'd', kind: 'work', kg: 100, reps: 1 },
]
const row: WorkoutRow = { id: 'session', date: '2026-03-05', data: { title: 'Test', startedAt: 1, pausedMs: 0, note: '', exercises: [{ id: 'x', exerciseId: 'bench', name: 'Bench', muscle: 'Грудь', mode: 'weight', rest: 90, sets }] } }
describe('Workout PRO', () => {
  it('calculates symmetrical loading and handles unreachable weights', () => {
    expect(plateLoad(80, 20)).toEqual({ actual: 80, remainder: 0, plates: [{kg: 25, count: 1}, {kg: 5, count: 1}] })
    expect(plateLoad(81, 20, [20, 5, 2.5, 1.25])?.actual).toBe(80)
    expect(plateLoad(10, 20)).toBeUndefined()
    expect(plateLoad(20, 20)?.plates).toEqual([])
    expect(plateLoad(40, 20, [])?.remainder).toBe(20)
    expect(plateLoad(32, 20, [4, 3])?.plates).toEqual([{kg: 3, count: 2}])
  })
  it('uses the last completed session and matches set type', () => {
    const previous = previousSets([row], 'bench')
    expect(previous).toHaveLength(3)
    expect(matchingSet(previous, 'work', 1)?.kg).toBe(55)
    expect(matchingSet(previous, 'warmup', 0)?.kg).toBe(20)
    expect(matchingSet(previous, 'drop', 0)).toBeUndefined()
    expect(copyLoad(previous[1])).not.toHaveProperty('doneAt')
  })
  it('excludes incomplete sets and warmups from analytics', () => {
    expect(exerciseTrend([row], 'bench')[0]).toMatchObject({ weight: 60, reps: 10, volume: 1030, sets: 2, estimated: 76 })
    expect(muscleLoad([row.data])).toEqual([{ muscle: 'Грудь', sets: 2, volume: 1030 }])
    expect(estimatedMax(80, 1)).toBe(80)
    expect(estimatedMax(80, 11)).toBeUndefined()
  })
})

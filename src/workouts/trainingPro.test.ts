import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createBackup, readBackup } from '../backup/format'
import { changeActiveWorkout, deleteAllRecords, exportRecords, WorkoutConflict } from '../store'
import { exerciseCatalog, exerciseMatches } from './catalog'
import { computeRecords, sessionTotals } from './engine'
import type { WorkoutRow } from './engine'
import { displayWeight, kilograms, previousComparables } from './liveExperience'
import { createTrainingFile, readTrainingFile, reviewTraining, trainingCsv, trainingImport } from './trainingTransfer'
import { trainingStats } from './TrainingAnalytics'

const exercise = {
  id: 'item', exerciseId: 'bench-press', name: 'Жим', muscle: 'Грудь', mode: 'weight' as const, rest: 90,
  sets: [
    { id: 'w1', kind: 'work' as const, kg: 55, reps: 12 },
    { id: 'w2', kind: 'work' as const, kg: 40, reps: 8, doneAt: 2500 },
    { id: 'warm', kind: 'warmup' as const, kg: 80, reps: 10, doneAt: 3500 },
  ],
}
const workout: WorkoutRow = {
  id: 'first', date: '2026-03-05', data: { title: '=2+2', startedAt: 1000, endedAt: 9000, pausedMs: 2000, note: '', exercises: [exercise] },
}

describe('Training Pro', () => {
  it('finds completed results by mode, workout recency and original position', () => {
    const old = { ...workout, data: { ...workout.data, startedAt: 100, exercises: [{ ...exercise, sets: [{ ...exercise.sets[0], doneAt: 500 }] }] } }
    const match = previousComparables([old, workout])
    expect(match('bench-press', 'weight', 0, 'work', 0)?.kg).toBe(55)
    expect(match('bench-press', 'weight', 0, 'work', 1)?.kg).toBe(40)
    expect(match('bench-press', 'weight', 0, 'work', 2)).toBeUndefined()
    expect(match('bench-press', 'assisted', 0, 'work', 1)).toBeUndefined()
    expect(match('bench-press', 'weight', 1, 'work', 0)).toBeUndefined()
  })

  it('searches each term across equipment, aliases and unaccented Russian text', () => {
    const found = exerciseCatalog.filter(item => exerciseMatches(item, 'ЛЁЖА штанга bench'))
    expect(found.map(item => item.id)).toContain('bench-press')
    expect(found.map(item => item.id)).not.toContain('dumbbell-bench')
    expect(exerciseCatalog.some(item => exerciseMatches(item, 'copenhagen adduction'))).toBe(true)
  })

  it('counts completed drop sets once and excludes warm-up and assistance from tonneage', () => {
    const assistance = { ...exercise, id: 'assist', mode: 'assisted' as const, sets: [{ ...exercise.sets[1], id: 'help' }] }
    const data = { ...workout.data, exercises: [exercise, assistance, { ...exercise, id: 'drop', sets: [{ ...exercise.sets[1], id: 'drop1', kind: 'drop' as const }] }] }
    const totals = trainingStats([{ ...workout, data }])
    expect(totals).toMatchObject({ sessions: 1, seconds: 6, sets: 3, reps: 24, volume: 640 })
    expect(sessionTotals(data).volume).toBe(640)
    expect(computeRecords([{ ...workout, data }]).find(item => item.kind === 'volume')?.value).toBe(640)
    expect(displayWeight(kilograms(88.185, true), true)).toBe(88.185)
    expect(kilograms(40, true)).toBeCloseTo(18.143695, 6)
  })

  it('rejects concurrent draft starts, stale edits and duplicate finalization', async () => {
    await deleteAllRecords()
    const active: WorkoutRow = { ...workout, id: 'current', data: { ...workout.data, endedAt: undefined } }
    const starts = await Promise.allSettled([changeActiveWorkout(undefined, active), changeActiveWorkout(undefined, active)])
    expect(starts.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected'])
    const changed = { ...active, data: { ...active.data, revision: 'new', note: 'saved' } }
    await changeActiveWorkout(active, changed)
    await expect(changeActiveWorkout(active, active)).rejects.toBeInstanceOf(WorkoutConflict)
    await changeActiveWorkout(changed, undefined, workout)
    await expect(changeActiveWorkout(changed, undefined, { ...workout, id: 'duplicate' })).rejects.toBeInstanceOf(WorkoutConflict)
    expect((await exportRecords()).workouts.map(item => item.id)).toEqual(['first'])
    expect((await exportRecords()).activeWorkout).toBeUndefined()
  })

  it('preserves new fields in full backups and prevents accidental overwrite during exchange', async () => {
    const row: WorkoutRow = { ...workout, data: { ...workout.data, exercises: [{ ...exercise, note: 'Гриф 20 кг', superset: 'A',
      sets: [{ ...exercise.sets[1], rpe: 9.5, failure: true }] }] } }
    const backup = await createBackup({ workouts: [row] })
    expect((await readBackup(backup)).data.workouts[0]).toEqual(row)
    for (const zip of [false, true]) {
      const file = await readTrainingFile(createTrainingFile('workouts', row, [], zip))
      expect(reviewTraining(file, { workouts: [row] })).toMatchObject({ exists: true, unknown: [] })
      expect(() => trainingImport(file, { workouts: [row] }, false)).toThrow()
      const [copy] = trainingImport(file, { workouts: [row] }, true).workouts as WorkoutRow[]
      expect(copy.id).not.toBe(row.id)
      expect(copy.data.exercises[0].sets[0]).toMatchObject({ rpe: 9.5, failure: true })
      expect(copy.data.exercises[0].sets[0].id).not.toBe(row.data.exercises[0].sets[0].id)
    }
    expect(new TextDecoder().decode(trainingCsv(row))).toContain(`"'=2+2"`)
  })
})

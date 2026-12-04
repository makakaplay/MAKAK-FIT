import { externalVolume } from './engine'
import type { Mode, WorkoutRow, WorkoutSet, SetKind, SetSide, Workout } from './engine'

export function previousSets(history: WorkoutRow[], exerciseId: string): WorkoutSet[] {
  const latest = [...history].sort((a, b) => b.data.startedAt - a.data.startedAt).find(row =>
    row.data.exercises.some(exercise => exercise.exerciseId === exerciseId && exercise.sets.some(set => set.doneAt !== undefined)))
  return latest?.data.exercises.filter(exercise => exercise.exerciseId === exerciseId)
    .flatMap(exercise => exercise.sets.filter(set => set.doneAt !== undefined)) ?? []
}
export function matchingSet(previous: WorkoutSet[], kind: SetKind, index: number): WorkoutSet | undefined {
  const matching = previous.filter(set => set.kind === kind)
  return matching[index] ?? matching.at(-1)
}
export function copyLoad(set?: WorkoutSet): Partial<WorkoutSet> {
  return set ? { kg: set.kg, reps: set.reps, seconds: set.seconds, distance: set.distance, addedKg: set.addedKg } : {}
}
export function estimatedMax(kg?: number, reps?: number): number | undefined {
  if (!kg || !reps || !Number.isFinite(kg) || !Number.isInteger(reps) || kg <= 0 || reps < 1 || reps > 10) return undefined
  return Math.round((reps === 1 ? kg : kg * (1 + reps / 30)) * 100) / 100
}

export const standardPlates = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5]
export function plateLoad(total: number, bar: number, available = standardPlates) {
  if (!Number.isFinite(total) || !Number.isFinite(bar) || total < bar || bar < 0 || total > 2000) return undefined
  // Integer grams avoid floating point errors; dynamic programming finds the
  // closest achievable load not exceeding the target, with fewest plates.
  const target = Math.floor(Math.round((total - bar) * 1000) / 2)
  const unit = 50
  const limit = Math.floor(target / unit)
  const sizes = [...new Set(available)].filter(p => Number.isFinite(p) && p > 0 && p <= 50 && Math.abs(p * 1000 / unit - Math.round(p * 1000 / unit)) < 1e-8).sort((a, b) => b - a)
  const weights = sizes.map(p => Math.round(p * 1000 / unit))
  const best = new Int32Array(limit + 1).fill(1000000)
  const choice = new Int32Array(limit + 1).fill(-1)
  best[0] = 0
  for (let i = 1; i <= limit; i++) {
    for (let j = 0; j < weights.length; j++) {
      const weight = weights[j]
      if (i >= weight && best[i - weight] + 1 < best[i]) {
        best[i] = best[i - weight] + 1
        choice[i] = j
      }
    }
  }
  let achieved = limit
  while (achieved > 0 && choice[achieved] < 0) achieved--
  const counts = new Map<number, number>()
  for (let n = achieved; n > 0;) {
    const j = choice[n]
    counts.set(sizes[j], (counts.get(sizes[j]) ?? 0) + 1)
    n -= weights[j]
  }
  const actual = Math.round((bar + achieved * unit * 2 / 1000) * 1000) / 1000
  return { actual, remainder: Math.max(0, Math.round((total - actual) * 1000) / 1000),
    plates: sizes.filter(p => counts.has(p)).map(kg => ({ kg, count: counts.get(kg)! })) }
}

export function exerciseTrend(history: WorkoutRow[], exerciseId: string, mode: Mode = 'weight', side: SetSide = 'both') {
  return history.flatMap(row => {
    const sets = row.data.exercises.filter(exercise => exercise.exerciseId === exerciseId && exercise.mode === mode)
      .flatMap(exercise => exercise.sets.filter(set => set.doneAt !== undefined && set.kind !== 'warmup' && (set.side ?? 'both') === side))
    if (!sets.length) return []
    const average = (field: 'rpe' | 'rir' | 'kg') => {
      const values = sets.flatMap(set => set[field] === undefined ? [] : [set[field]])
      return values.length ? values.reduce((total, value) => total + value, 0) / values.length : undefined
    }
    const estimated = mode === 'weight' ? Math.max(0, ...sets.filter(set => set.kind === 'work').map(set => estimatedMax(set.kg, set.reps) ?? 0)) : 0
    return [{ id: row.id, date: row.date, stamp: row.data.startedAt,
      weight: mode === 'weight' ? Math.max(0, ...sets.map(set => set.kg ?? 0)) : 0,
      assistance: mode === 'assisted' && sets.some(set => set.kg !== undefined) ? Math.max(0, ...sets.map(set => set.kg ?? 0)) : undefined,
      reps: ['weight', 'body', 'assisted'].includes(mode) ? Math.max(0, ...sets.map(set => set.reps ?? 0)) : 0,
      volume: Math.round(sets.reduce((sum, set) => sum + externalVolume(mode, set), 0) * 100) / 100,
      estimated,
      relative: estimated && row.data.bodyWeight ? estimated / row.data.bodyWeight : undefined,
      averageWeight: mode === 'weight' ? average('kg') : undefined,
      added: mode === 'body' ? Math.max(0, ...sets.map(set => set.addedKg ?? 0)) : 0,
      rpe: average('rpe'), rir: average('rir'),
      underLoad: sets.reduce((total, set) => total + (set.underLoad ?? 0), 0),
      seconds: mode === 'time' || mode === 'distance' ? Math.max(0, ...sets.map(set => set.seconds ?? 0)) : 0,
      distance: mode === 'distance' ? Math.max(0, ...sets.map(set => set.distance ?? 0)) : 0,
      sets: sets.length }]
  }).sort((a, b) => a.stamp - b.stamp)
}

export function muscleLoad(workouts: Workout[]) {
  const totals = new Map<string, { muscle: string; sets: number; volume: number }>()
  for (const workout of workouts) for (const exercise of workout.exercises) {
    const item = totals.get(exercise.muscle) ?? { muscle: exercise.muscle, sets: 0, volume: 0 }
    for (const set of exercise.sets) {
      if (set.doneAt === undefined || set.kind === 'warmup') continue
      item.sets++
      item.volume += externalVolume(exercise.mode, set)
    }
    if (item.sets) totals.set(exercise.muscle, item)
  }
  return [...totals.values()].map(item => ({ ...item, volume: Math.round(item.volume * 100) / 100 }))
    .sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle, 'ru'))
}

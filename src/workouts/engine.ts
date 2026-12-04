export type Mode = 'weight' | 'body' | 'time' | 'distance' | 'assisted'
export type SetKind = 'warmup' | 'work' | 'drop'
export type SetSide = 'both' | 'left' | 'right'
export const sideLabels = { both: 'Обе стороны', left: 'Левая сторона', right: 'Правая сторона' } as const

export interface WorkoutSet {
  id: string
  kind: SetKind
  kg?: number
  reps?: number
  seconds?: number
  distance?: number
  rir?: number
  rpe?: number
  side?: SetSide
  addedKg?: number
  underLoad?: number
  tempo?: string
  negatives?: number
  note?: string
  failure?: boolean
  doneAt?: number
}

export interface WorkoutExercise {
  id: string
  exerciseId: string
  name: string
  sourceName?: string
  muscle: string
  mode: Mode
  rest: number
  superset?: string
  note?: string
  targetMin?: number
  targetMax?: number
  sets: WorkoutSet[]
}

export interface RestTimer {
  total: number
  endsAt?: number
  remaining?: number
  afterSetId?: string
}

export interface Workout {
  title: string
  startedAt: number
  endedAt?: number
  durationUnknown?: boolean
  pausedAt?: number
  pausedMs: number
  note: string
  exercises: WorkoutExercise[]
  rest?: RestTimer
  revision?: string
  focus?: boolean
  stopwatchStartedAt?: number
  stopwatchSeconds?: number
  bodyWeight?: number
  rating?: number
  programId?: string
  planId?: string
}

export interface WorkoutRow {
  id: string
  date: string
  data: Workout
}

export function newSet(values: Partial<WorkoutSet> = {}): WorkoutSet {
  return { kind: 'work', ...values, id: crypto.randomUUID(), doneAt: undefined }
}

export function activeSeconds(workout: Workout, now: number): number {
  const end = workout.pausedAt ?? workout.endedAt ?? now
  return Math.max(0, Math.floor((end - workout.startedAt - workout.pausedMs) / 1000))
}

export function restSeconds(rest: RestTimer | undefined, now: number): number {
  if (!rest) return 0
  if (rest.endsAt === undefined) return rest.remaining ?? 0
  return Math.min(rest.total, Math.max(0, Math.ceil((rest.endsAt - now) / 1000)))
}

export function duration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds % 3600 / 60)
  const tail = String(seconds % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${tail}` : `${minutes}:${tail}`
}

export function externalVolume(mode: Mode, set: WorkoutSet, includeWarmup = false) {
  return mode === 'weight' && (includeWarmup || set.kind !== 'warmup') ? (set.reps ?? 0) * (set.kg ?? 0) : 0
}

export function sessionTotals(workout: Workout, round = true) {
  const totals = { exercises: 0, planned: 0, completed: 0, work: 0, warmup: 0, drop: 0, reps: 0, workingReps: 0,
    volume: 0, totalVolume: 0, addedVolume: 0, seconds: 0, distance: 0, underLoad: 0 }
  for (const exercise of workout.exercises) {
    totals.planned += exercise.sets.length
    const completed = exercise.sets.filter(set => set.doneAt !== undefined)
    if (completed.length) totals.exercises += 1
    for (const set of completed) {
      totals.completed += 1
      totals[set.kind] += 1
      if (exercise.mode === 'weight' || exercise.mode === 'body' || exercise.mode === 'assisted') {
        const reps = set.reps ?? 0
        totals.reps += reps
        if (set.kind !== 'warmup') {
          totals.workingReps += reps
          if (exercise.mode === 'body') totals.addedVolume += reps * (set.addedKg ?? 0)
        }
      }
      totals.volume += externalVolume(exercise.mode, set)
      totals.totalVolume += externalVolume(exercise.mode, set, true)
      if (exercise.mode === 'time' || exercise.mode === 'distance') totals.seconds += set.seconds ?? 0
      if (exercise.mode === 'distance') totals.distance += set.distance ?? 0
      totals.underLoad += set.underLoad ?? 0
    }
  }
  if (round) for (const key of ['volume', 'totalVolume', 'addedVolume', 'distance'] as const) totals[key] = Math.round(totals[key] * 100) / 100
  return totals
}

export const recordLabels = {
  weight: ['Максимальный вес', 'кг'],
  reps: ['Максимум повторений', 'повт.'],
  setVolume: ['Лучший подход по объёму', 'кг'],
  estimated: ['Оценка 1ПМ', 'кг'],
  volume: ['Максимальный объём за тренировку', 'кг'],
  time: ['Максимальная продолжительность подхода', 'с'],
  distance: ['Максимальная дистанция подхода', 'км'],
} as const

export type RecordKind = keyof typeof recordLabels

export interface PersonalRecord {
  id: string
  exerciseId: string
  exercise: string
  kind: RecordKind
  value: number
  date: string
  kg?: number
  reps?: number
  source: 'workout' | 'manual'
  workoutId?: string
  mode?: Mode
  side?: SetSide
}

export function computeRecords(workouts: WorkoutRow[], manual: PersonalRecord[] = []): PersonalRecord[] {
  const best = new Map<string, PersonalRecord>()
  function consider(record: PersonalRecord) {
    if (!Number.isFinite(record.value) || record.value <= 0) return
    const key = JSON.stringify([record.exerciseId, record.kind, record.mode ?? '', record.side ?? 'both'])
    const existing = best.get(key)
    if (!existing || record.value > existing.value || (record.value === existing.value && record.date < existing.date)) {
      best.set(key, record)
    }
  }
  const ambiguous = new Set(manual.filter(record => record.mode === undefined && record.kind === 'reps').map(record => record.exerciseId))
  const repModes = new Map<string, Set<Mode>>()
  if (ambiguous.size) for (const row of workouts) for (const exercise of row.data.exercises) {
    if (!ambiguous.has(exercise.exerciseId) || !['weight', 'body', 'assisted'].includes(exercise.mode)) continue
    const seen = repModes.get(exercise.exerciseId) ?? new Set<Mode>()
    seen.add(exercise.mode)
    repModes.set(exercise.exerciseId, seen)
  }
  for (const entry of manual) {
    const modes = repModes.get(entry.exerciseId)
    const inferred = entry.kind === 'distance' ? 'distance' : entry.kind === 'time' ? 'time' : entry.kind !== 'reps' ? 'weight'
      : modes?.size === 1 ? modes.values().next().value : undefined
    consider({ ...entry, mode: entry.mode ?? inferred })
  }
  for (const row of workouts) {
    const volumes = new Map<string, { exercise: WorkoutExercise; side: SetSide; value: number }>()
    for (const exercise of row.data.exercises) {
      const base = { exerciseId: exercise.exerciseId, exercise: exercise.name, date: row.date, source: 'workout' as const, workoutId: row.id, mode: exercise.mode }
      for (const set of exercise.sets) {
        if (set.doneAt === undefined || set.kind === 'warmup') continue
        const side = set.side ?? 'both'
        const kg = exercise.mode === 'weight' ? set.kg ?? 0 : 0
        const reps = ['weight', 'body', 'assisted'].includes(exercise.mode) ? set.reps ?? 0 : 0
        const values: Partial<Record<RecordKind, number>> = {
          weight: kg, reps, setVolume: kg * reps, time: ['time', 'distance'].includes(exercise.mode) ? set.seconds : undefined, distance: exercise.mode === 'distance' ? set.distance : undefined,
          estimated: set.kind === 'work' && kg && reps >= 1 && reps <= 10 ? (reps === 1 ? kg : kg * (1 + reps / 30)) : undefined,
        }
        for (const [kind, value] of Object.entries(values) as [RecordKind, number | undefined][]) {
          if (value) consider({ ...base, side, id: `${row.id}:${set.id}:${kind}`, kind, kg: set.kg, reps: set.reps, value: Math.round(value * 100) / 100 })
        }
        if (exercise.mode === 'weight') {
          const key = JSON.stringify([exercise.exerciseId, side])
          const volume = volumes.get(key) ?? { exercise, side, value: 0 }
          volume.value += externalVolume(exercise.mode, set)
          volumes.set(key, volume)
        }
      }
    }
    for (const { exercise, side, value } of volumes.values()) {
      consider({ id: `${row.id}:${exercise.exerciseId}:${side}:volume`, exerciseId: exercise.exerciseId, exercise: exercise.name, mode: exercise.mode, side,
        kind: 'volume', value: Math.round(value * 100) / 100, date: row.date, source: 'workout', workoutId: row.id })
    }
  }
  return [...best.values()].sort((first, second) => second.date.localeCompare(first.date) || first.exercise.localeCompare(second.exercise, 'ru'))
}

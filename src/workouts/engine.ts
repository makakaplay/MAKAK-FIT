export type Mode = 'weight' | 'body' | 'time' | 'distance' | 'assisted'
export type SetKind = 'warmup' | 'work' | 'drop'

export interface WorkoutSet {
  id: string
  kind: SetKind
  kg?: number
  reps?: number
  seconds?: number
  distance?: number
  rir?: number
  rpe?: number
  side?: 'both' | 'left' | 'right'
  note?: string
  failure?: boolean
  doneAt?: number
}

export interface WorkoutExercise {
  id: string
  exerciseId: string
  name: string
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
}

export interface Workout {
  title: string
  startedAt: number
  endedAt?: number
  pausedAt?: number
  pausedMs: number
  note: string
  exercises: WorkoutExercise[]
  rest?: RestTimer
  revision?: string
  focus?: boolean
  stopwatchStartedAt?: number
  stopwatchSeconds?: number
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

export function externalVolume(mode: Mode, set: WorkoutSet) {
  return mode === 'weight' && set.kind !== 'warmup' ? (set.reps ?? 0) * (set.kg ?? 0) : 0
}

export function sessionTotals(workout: Workout) {
  const totals = { planned: 0, completed: 0, reps: 0, volume: 0, seconds: 0, distance: 0 }
  for (const exercise of workout.exercises) {
    totals.planned += exercise.sets.length
    for (const set of exercise.sets) {
      if (set.doneAt === undefined) continue
      totals.completed += 1
      if (exercise.mode === 'weight' || exercise.mode === 'body' || exercise.mode === 'assisted') totals.reps += set.reps ?? 0
      totals.volume += externalVolume(exercise.mode, set)
      if (exercise.mode === 'time' || exercise.mode === 'distance') totals.seconds += set.seconds ?? 0
      if (exercise.mode === 'distance') totals.distance += set.distance ?? 0
    }
  }
  totals.volume = Math.round(totals.volume * 100) / 100
  totals.distance = Math.round(totals.distance * 100) / 100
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
}

export function computeRecords(workouts: WorkoutRow[], manual: PersonalRecord[] = []): PersonalRecord[] {
  const best = new Map<string, PersonalRecord>()
  function consider(record: PersonalRecord) {
    if (!Number.isFinite(record.value) || record.value <= 0) return
    const key = `${record.exerciseId}:${record.kind}`
    const existing = best.get(key)
    if (!existing || record.value > existing.value || (record.value === existing.value && record.date < existing.date)) {
      best.set(key, record)
    }
  }
  for (const entry of manual) consider(entry)
  for (const row of workouts) {
    const volumes = new Map<string, { exercise: WorkoutExercise; value: number }>()
    for (const exercise of row.data.exercises) {
      const base = { exerciseId: exercise.exerciseId, exercise: exercise.name, date: row.date, source: 'workout' as const, workoutId: row.id }
      const volume = volumes.get(exercise.exerciseId) ?? { exercise, value: 0 }
      for (const set of exercise.sets) {
        if (set.doneAt === undefined || set.kind === 'warmup') continue
        const kg = exercise.mode === 'weight' ? set.kg ?? 0 : 0
        const reps = ['weight', 'body', 'assisted'].includes(exercise.mode) ? set.reps ?? 0 : 0
        const values: Partial<Record<RecordKind, number>> = {
          weight: kg, reps, setVolume: kg * reps, time: ['time', 'distance'].includes(exercise.mode) ? set.seconds : undefined, distance: exercise.mode === 'distance' ? set.distance : undefined,
          estimated: set.kind === 'work' && kg && reps >= 1 && reps <= 10 ? (reps === 1 ? kg : kg * (1 + reps / 30)) : undefined,
        }
        for (const [kind, value] of Object.entries(values) as [RecordKind, number | undefined][]) {
          if (value) consider({ ...base, id: `${row.id}:${set.id}:${kind}`, kind, kg: set.kg, reps: set.reps, value: Math.round(value * 100) / 100 })
        }
        volume.value += kg * reps
      }
      volumes.set(exercise.exerciseId, volume)
    }
    for (const [exerciseId, { exercise, value }] of volumes) {
      consider({ id: `${row.id}:${exerciseId}:volume`, exerciseId, exercise: exercise.name,
        kind: 'volume', value: Math.round(value * 100) / 100, date: row.date, source: 'workout', workoutId: row.id })
    }
  }
  return [...best.values()].sort((first, second) => second.date.localeCompare(first.date) || first.exercise.localeCompare(second.exercise, 'ru'))
}

import type { WorkoutRow } from './engine'

const day = 86_400_000

export function activityGoals(history: WorkoutRow[], date: string) {
  const end = Date.parse(date) / day
  const monday = end - (new Date(end * day).getUTCDay() + 6) % 7
  const monthStart = Date.parse(date.slice(0, 7) + '-01') / day
  const days = new Set(history.filter(row => row.date <= date && row.data.exercises
    .some(exercise => exercise.sets.some(set => set.doneAt !== undefined))).map(row => Date.parse(row.date) / day))
  const result = { week: 0, month: 0, current: 0, best: 0 }
  let previous = -Infinity
  let series = 0
  for (const date of [...days].sort((a, b) => a - b)) {
    if (date >= monday) result.week++
    if (date >= monthStart) result.month++
    series = date === previous + 1 ? series + 1 : 1
    result.best = Math.max(result.best, series)
    if (date >= end - 1) result.current = series
    previous = date
  }
  return result
}

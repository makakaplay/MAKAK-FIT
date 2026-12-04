import { today } from '../store'

export function scheduleDates(start: string, weeks: number, days: readonly number[]) {
  const date = new Date(start + 'T12:00')
  if (!Number.isFinite(date.getTime()) || today(date) !== start || !Number.isInteger(weeks) || weeks < 1 || weeks > 12) return []
  if (!days.length) return [start]
  const result: string[] = []
  for (let offset = 0; offset < weeks * 7; offset++) {
    if (days.includes(date.getDay())) result.push(today(date))
    date.setDate(date.getDate() + 1)
  }
  return result
}

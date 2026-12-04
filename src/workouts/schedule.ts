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

export type TrainingSlot = { day: number; template: string }

export function cycleSchedule(start: string, weeks: number, slots: readonly TrainingSlot[], occupied: readonly string[]) {
  const sessions: { date: string; template: string }[] = []
  const skipped: string[] = []
  const byDay = new Map(slots.map(slot => [slot.day, slot.template]))
  if (!slots.length || byDay.size !== slots.length || slots.some(slot => !Number.isInteger(slot.day) || slot.day < 0 || slot.day > 6)) {
    return { sessions, skipped }
  }
  const booked = new Set(occupied)
  for (const date of scheduleDates(start, weeks, [...byDay.keys()])) {
    const weekday = new Date(date + 'T12:00').getDay()
    const template = byDay.get(weekday)
    if (!template) continue
    if (booked.has(date)) skipped.push(date)
    else sessions.push({ date, template })
  }
  return { sessions, skipped }
}

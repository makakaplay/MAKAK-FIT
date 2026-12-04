import { parseTable } from '../healthImport'
import { today } from '../store'
import { normalizeExerciseSearch } from './catalog'
import type { Exercise } from './catalog'
import type { SetKind, SetSide, WorkoutExercise, WorkoutRow, WorkoutSet } from './engine'

type Source = 'Hevy' | 'Strong' | 'CSV'
type Row = Omit<WorkoutSet, 'id' | 'doneAt'> & {
  start: number
  end?: number
  session: string
  title: string
  exercise: string
  group?: string
  exerciseNote?: string
  workoutNote: string
  order?: number
}
type ParsedHistory = { source: Source; rows: Row[]; names: string[]; sessions: number }
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const kinds: Record<string, SetKind> = { normal: 'work', work: 'work', warmup: 'warmup', drop: 'drop', dropset: 'drop', failure: 'work', f: 'work', w: 'warmup', d: 'drop' }

function timestamp(raw: string) {
  const english = /^(\d{1,2}) ([a-z]{3}) (\d{4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?)$/i.exec(raw)
  let value = raw
  if (english) {
    const [, day, month, year, time] = english
    value = year + '-' + String(months.indexOf(month.toLowerCase()) + 1).padStart(2, '0')
      + '-' + day.padStart(2, '0') + 'T' + time.padStart(time.length === 4 ? 5 : time.length, '0')
  }
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?)(Z|[+-]\d{2}:\d{2})?)?$/.exec(value)
  if (!match) throw new Error('Дата должна быть в ISO или в формате Hevy с английским месяцем.')
  const [, date, clock = '00:00', zone = ''] = match
  const isoDay = new Date(date)
  const stamp = Date.parse(date + 'T' + clock + zone)
  if (!Number.isFinite(stamp) || !Number.isFinite(isoDay.getTime()) || isoDay.toISOString().slice(0, 10) !== date || clock.startsWith('24:')) {
    throw new Error('Некорректная дата или время.')
  }
  return stamp
}

function number(raw: string, label: string, max: number, integer = false) {
  if (!raw) return undefined
  const value = Number(raw.replace(',', '.'))
  if (!/^\d+(?:[.,]\d+)?$/.test(raw) || !Number.isFinite(value) || value > max || (integer && !Number.isInteger(value))) {
    throw new Error('Некорректное значение в колонке ' + label + '.')
  }
  return value
}

function strongDuration(value: string) {
  if (!value) return undefined
  const match = /^(?:(\d+)h\s*)?(?:(\d+)m\s*)?(?:(\d+)s)?$/.exec(value)
  if (!match) throw new Error('Продолжительность Strong должна быть в виде 1h 20m 10s.')
  const seconds = Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0)
  if (seconds > 86_400) throw new Error('Продолжительность тренировки превышает 24 часа.')
  return seconds
}

export function parseHistoryCsv(text: string): ParsedHistory {
  const table = parseTable(text)
  const headers = table.shift()?.map(value => value.trim().toLowerCase()) ?? []
  const has = (...fields: string[]) => fields.every(field => headers.includes(field))
  if (new Set(headers).size !== headers.length || headers.length > 100 || !table.length) throw new Error('Проверьте заголовки и строки CSV.')
  const source: Source = has('start_time', 'title', 'exercise_title', 'set_index') ? 'Hevy'
    : has('date', 'workout name', 'exercise name', 'set order') ? 'Strong' : 'CSV'
  if (source === 'CSV' && !has('date', 'title', 'exercise')) throw new Error('Нужны заголовки Hevy, Strong или date,title,exercise для обычного CSV.')
  const indexes = new Map(headers.map((header, index) => [header, index]))
  const rows = table.map((fields, index): Row => {
    try {
      if (fields.length !== headers.length) throw new Error('Число колонок не совпадает с заголовками.')
      const get = (name: string) => (fields[indexes.get(name) ?? -1] ?? '').trim()
      const start = timestamp(get(source === 'Hevy' ? 'start_time' : 'date'))
      const title = get(source === 'Strong' ? 'workout name' : 'title')
      const exercise = get(source === 'Hevy' ? 'exercise_title' : source === 'Strong' ? 'exercise name' : 'exercise')
      if (!title || !exercise || title.length > 200 || exercise.length > 200) throw new Error('Укажите название тренировки и упражнения до 200 символов.')
      const duration = source === 'Strong' ? strongDuration(get('workout duration')) : undefined
      const endField = get('end_time')
      const end = endField ? timestamp(endField) : duration === undefined ? undefined : start + duration * 1000
      if (end !== undefined && (end < start || end - start > 86_400_000)) throw new Error('Проверьте время окончания тренировки.')
      const type = get(source === 'Strong' ? 'set type' : 'set_type').toLowerCase()
      const setOrder = get(source === 'Strong' ? 'set order' : 'set_index')
      if (setOrder && !/^\d+$/.test(setOrder) && !(source === 'Strong' && /^[wdf]$/i.test(setOrder))) {
        throw new Error('Порядок подхода должен быть целым числом.')
      }
      const marker = type || (source === 'Strong' && /^[wdf]$/i.test(setOrder) ? setOrder.toLowerCase() : 'work')
      const kind = Object.hasOwn(kinds, marker) ? kinds[marker] : undefined
      if (!kind) throw new Error('Неизвестный тип подхода.')
      const kg = number(get(source === 'Hevy' ? 'weight_kg' : source === 'Strong' ? 'weight' : 'kg'), 'вес', source === 'Strong' ? 4500 : 2000)
      const reps = number(get('reps'), 'повторения', 999, true)
      const seconds = number(get(source === 'Hevy' ? 'duration_seconds' : 'seconds'), 'секунды', 86400, true)
      const distance = number(get(source === 'Strong' ? 'distance' : 'distance_km'), 'дистанция', 1000)
      const rpe = number(get('rpe'), 'RPE', 10)
      const rir = number(get('rir'), 'RIR', 20, true)
      const side = get('side')
      if (side && !['both', 'left', 'right'].includes(side)) throw new Error('Неизвестная сторона подхода.')
      if (rpe !== undefined && (rpe < 1 || !Number.isInteger(rpe * 2))) throw new Error('Некорректное значение RPE.')
      return {
        start, end, session: JSON.stringify([get('session_id'), start, title]), title, exercise, kg, reps, seconds, distance, rpe, rir,
        side: (side || undefined) as SetSide | undefined, kind, failure: ['failure', 'f'].includes(marker) ? true : undefined,
        group: get('superset_id').slice(0, 30) || undefined, workoutNote: get('description') || get('workout notes'),
        exerciseNote: get('exercise_notes') || undefined, note: get('notes') || get('set_note') || undefined,
        order: /^\d+$/.test(setOrder) ? number(setOrder, 'порядок подходов', 999, true) : undefined,
      }
    } catch (reason) { throw new Error('Строка ' + (index + 2) + '. ' + (reason instanceof Error ? reason.message : String(reason))) }
  })
  const names = [...new Set(rows.map(row => row.exercise))].sort((a, b) => a.localeCompare(b, 'ru'))
  const sessions = new Set(rows.map(row => row.session)).size
  if (sessions > 5000 || names.length > 500) throw new Error('Один файл может содержать до 5 000 тренировок и 500 разных названий упражнений.')
  return { source, rows, names, sessions }
}

export function suggestCsvExercises(parsed: ParsedHistory, catalog: Exercise[]) {
  const index = new Map<string, Exercise | undefined>()
  for (const item of catalog) for (const label of [item.name, item.id, ...item.aliases.split(/[,;|]/)]) {
    const key = normalizeExerciseSearch(label)
    if (key) index.set(key, index.has(key) && index.get(key)?.id !== item.id ? undefined : item)
  }
  const result = new Map<string, Exercise>()
  for (const name of parsed.names) {
    const item = index.get(normalizeExerciseSearch(name))
    if (item) result.set(name, item)
  }
  return result
}

export async function importCsvHistory(parsed: ParsedHistory, matches: Map<string, Exercise>, existing: WorkoutRow[], unit?: 'kg' | 'lb', distanceUnit?: 'km' | 'mi') {
  if (parsed.source === 'Strong' && ((!unit && parsed.rows.some(row => row.kg !== undefined))
    || (!distanceUnit && parsed.rows.some(row => row.distance !== undefined)))) {
    throw new Error('Проверьте единицы веса и дистанции в файле Strong.')
  }
  const sessions = new Map<string, Row[]>()
  for (const row of parsed.rows) {
    const group = sessions.get(row.session) ?? []
    group.push(row)
    sessions.set(row.session, group)
  }
  const candidateRows = await Promise.all([...sessions.values()].map(async session => {
    const seen = new Set<string>()
    const rows = session.filter(row => {
      if (row.order === undefined) return true
      const key = JSON.stringify(row)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    const [first] = rows
    const fingerprint = new TextEncoder().encode(JSON.stringify([
      parsed.source, rows.map(row => JSON.stringify(row)).sort(),
      parsed.source === 'Strong' && rows.some(row => row.kg) ? unit : null,
      parsed.source === 'Strong' && rows.some(row => row.distance) ? distanceUnit : null,
    ]))
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', fingerprint))
    const id = 'csv-' + Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('')
    const exercises: WorkoutExercise[] = []
    let active: WorkoutExercise | undefined
    let original = ''
    let previousOrder: number | undefined
    const end = first.end ?? first.start
    for (const row of rows) {
      if (row.end !== first.end || row.workoutNote !== first.workoutNote) throw new Error('В одной тренировке расходятся данные о времени или заметке.')
      const match = matches.get(row.exercise)
      if (!match) throw new Error('Сопоставьте упражнение «' + row.exercise + '».')
      if (!active || original !== row.exercise || (row.order !== undefined && previousOrder !== undefined && row.order <= previousOrder)) {
        active = { id: id + '-e' + exercises.length, exerciseId: match.id, name: match.name, muscle: match.muscle,
          mode: match.mode, rest: 90, sets: [], note: row.exerciseNote, superset: row.group, sourceName: row.exercise }
        exercises.push(active)
        original = row.exercise
      }
      previousOrder = row.order
      const kg = row.kg === undefined ? undefined : Math.round(row.kg * (unit === 'lb' && parsed.source === 'Strong' ? 0.45359237 : 1) * 1_000_000) / 1_000_000
      const distance = row.distance === undefined ? undefined : row.distance * (distanceUnit === 'mi' && parsed.source === 'Strong' ? 1.609344 : 1)
      const { mode } = match
      const countsReps = mode === 'weight' || mode === 'body' || mode === 'assisted'
      if (countsReps ? !row.reps || (mode !== 'body' && kg === undefined) || (row.seconds ?? 0) > 0 || (distance ?? 0) > 0
        : (row.reps ?? 0) > 0 || (kg ?? 0) > 0 || (!row.seconds && (mode !== 'distance' || !distance))) {
        throw new Error('Данные для «' + row.exercise + '» несовместимы с выбранным типом нагрузки.')
      }
      if ((kg ?? 0) > 2000 || (distance ?? 0) > 1000 || (mode === 'time' && (distance ?? 0) > 0)) throw new Error('Проверьте единицы или диапазон.')
      active.sets.push({ id: active.id + '-s' + active.sets.length, kind: row.kind, doneAt: end, kg: mode === 'body' ? undefined : kg,
        addedKg: mode === 'body' ? kg : undefined, reps: row.reps, seconds: row.seconds, distance, note: row.note,
        rpe: row.rpe, rir: row.rir, side: row.side, failure: row.failure })
      if (active.sets.length > 1000 || exercises.length > 500) throw new Error('В одной тренировке превышен лимит упражнений или подходов.')
    }
    return { id, date: today(new Date(first.start)), data: { title: first.title, startedAt: first.start, endedAt: end,
      durationUnknown: first.end === undefined || undefined, pausedMs: 0, note: first.workoutNote, exercises } } satisfies WorkoutRow
  }))
  const known = new Set(existing.map(row => row.id))
  const rows = candidateRows.filter(row => !known.has(row.id))
  return { rows, duplicates: candidateRows.length - rows.length }
}

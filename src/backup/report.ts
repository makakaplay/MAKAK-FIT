import type { Dataset, Row } from '../store'
import { metrics, wellbeingFields, type BodyEntry, type Food, type MealEntry, type SleepEntry, type WaterEntry, type WellbeingEntry } from '../journals/model'
import { activeSeconds, computeRecords, recordLabels, sessionTotals, type PersonalRecord, type WorkoutRow } from '../workouts/engine'
import { encodeText } from './zip'

type Cell = string | number | boolean | null | undefined
type CustomExercise = Row & {
  name: string
  aliases?: string[]
  muscle: string
  secondary?: string[]
  equipment?: string | string[]
  mode: string
  level: string
  technique: string | string[]
  mistakes: string | string[]
  caution: string | string[]
  notes?: string
}
type HealthRecord = Row & {
  key: string
  source: string
  start: string
  end?: string
  value?: number
  unit?: string
  origin?: string
  recordId?: string
  importedAt?: string
}
type Activity = Row & { date?: string; steps?: number; minutes?: number; distance?: number; note?: string }
type Profile = Row & { name: string; age?: number }

function rows<T extends Row>(data: Dataset, name: string) {
  return (data[name] ?? []) as T[]
}

function toCell(value: Cell): string {
  if (value === undefined || value === null) return ''
  const raw = String(value)
  const formula = /^[\t\r\n]|^[\s\p{Cc}\u200b-\u200f\u202a-\u202e\u2060-\u206f]*[=+@\-＝＋＠－]/u
  const protectedValue = typeof value === 'string' && formula.test(raw) ? "'" + raw : raw
  return '"' + protectedValue.replaceAll('"', '""') + '"'
}

function csv(headers: string[], records: Cell[][]) {
  return encodeText('\uFEFF' + [headers, ...records].map(row => row.map(toCell).join(';')).join('\r\n') + '\r\n')
}

function escapeHtml(value: Cell) {
  return String(value ?? '—').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function iso(value: number | undefined) {
  if (value === undefined) return undefined
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined
}

function list(value: string | string[] | undefined) {
  return Array.isArray(value) ? value.join(', ') : value
}

function table(title: string, headers: Cell[], data: Cell[][]) {
  const head = headers.map(label => '<th scope="col">' + escapeHtml(label) + '</th>').join('')
  const body = data.map(record => '<tr>' + record.map(item => '<td>' + escapeHtml(item) + '</td>').join('') + '</tr>').join('')
  return '<section><h2>' + escapeHtml(title) + '</h2>' + (data.length
    ? '<div class="scroll"><table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>'
    : '<p>Записей пока нет.</p>') + '</section>'
}

function graph(title: string, unit: string, series: { date: string; value: number }[]) {
  const recent = series.slice(-12)
  if (!recent.length) return ''
  const maximum = Math.max(1, ...recent.map(point => point.value))
  const bars = recent.map(({ date, value }) => '<div class="bar"><span>' + escapeHtml(date) + '</span><meter min="0" max="'
    + maximum + '" value="' + value + '" aria-label="' + escapeHtml(date) + '"></meter><span>'
    + escapeHtml(Math.round(value * 10) / 10 + ' ' + unit) + '</span></div>').join('')
  return '<section><h2>' + escapeHtml(title) + '</h2>' + bars + '</section>'
}

function renderReport(data: Dataset, createdAt: string, workouts: WorkoutRow[], records: PersonalRecord[]) {
  const profile = rows<Profile>(data, 'profile')[0]
  const sleep = rows<SleepEntry>(data, 'sleep')
  const nutrition = rows<MealEntry>(data, 'nutrition')
  const water = rows<WaterEntry>(data, 'water')
  const measurements = rows<BodyEntry>(data, 'bodyMeasurements')
  const ascending = <T extends { date: string }>(data: T[]) => [...data].sort((a, b) => a.date.localeCompare(b.date))
  const nights = sleep.filter(entry => entry.kind === 'night' || entry.kind === undefined)
  const average = nights.length && Math.round(nights.reduce((total, entry) => total + entry.minutes, 0) / nights.length)
  const hidden = (data.journalSettings?.[0] as { hideBodyCharts?: boolean } | undefined)?.hideBodyCharts
  const hideWeight = hidden ?? (profile?.age !== undefined && profile.age < 18)
  const hideCalories = profile?.age === undefined || profile.age < 18 || (data.journalSettings?.[0] as { hideCalories?: boolean } | undefined)?.hideCalories === true
  const date = new Intl.DateTimeFormat('ru', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(createdAt))
  const days = new Map<string, { kcal: number; protein: number; fat: number; carbs: number }>()
  for (const entry of nutrition) {
    const totals = days.get(entry.date) ?? { kcal: 0, protein: 0, fat: 0, carbs: 0 }
    totals.kcal += entry.kcal
    totals.protein += entry.protein
    totals.fat += entry.fat
    totals.carbs += entry.carbs
    days.set(entry.date, totals)
  }
  const showNutrition = table('Питание по дням', ['Дата', ...(hideCalories ? [] : ['ккал']), 'Белки, г', 'Жиры, г', 'Углеводы, г'],
    [...days].sort(([first], [second]) => first.localeCompare(second)).map(([day, item]) => [day,
      ...(hideCalories ? [] : [Math.round(item.kcal)]), Math.round(item.protein), Math.round(item.fat), Math.round(item.carbs)]))
  const showWorkouts = table('История тренировок', ['Дата', 'Название', 'Длительность, мин', 'Подходы', 'Нагрузка, кг'],
    ascending(workouts).map(row => {
      const totals = sessionTotals(row.data)
      return [row.date, row.data.title, row.data.endedAt === undefined ? undefined : Math.round(activeSeconds(row.data, row.data.endedAt) / 60), totals.completed, totals.volume]
    }))
  const showSleep = table('Сон', ['Дата пробуждения', 'Начало', 'Окончание', 'Минуты', 'Качество', 'Источник'],
    ascending(sleep).map(row => [row.date, row.startLocal || row.start, row.endLocal || row.end, row.minutes, row.quality, row.source]))
  const showRecords = table('Личные рекорды', ['Дата', 'Упражнение', 'Показатель', 'Значение', 'Единица'], records.map(row =>
    [row.date, row.exercise, recordLabels[row.kind]?.[0], row.value, recordLabels[row.kind]?.[1]]))
  const sleepChart = graph('Продолжительность последних ночей', 'мин', ascending(nights).map(row => ({ date: row.date, value: row.minutes })))
  const bodyChart = hideWeight ? '' : graph('Вес по последним замерам', 'кг',
    ascending(measurements).filter((row): row is BodyEntry & { weight: number } => typeof row.weight === 'number')
      .map(row => ({ date: row.date, value: row.weight })))
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>MAKAK FIT — отчёт</title><style>
:root{color-scheme:dark;font:16px/1.5 system-ui,sans-serif;background:#0b0d12;color:#f8fafc}body{max-width:70rem;margin:auto;padding:clamp(1rem,5vw,4rem)}h1,h2,p{margin:0 0 .75rem}header,section{margin-bottom:1.75rem;background:#191e2b;border:1px solid #343959;border-radius:1rem;padding:clamp(1rem,4vw,2rem)}strong{color:#c4b5fd}table{width:100%;border-collapse:collapse;white-space:nowrap}th,td{text-align:left;padding:.6rem;border-bottom:1px solid #343959}.scroll{overflow:auto}.bar{display:grid;grid-template-columns:7rem minmax(2rem,1fr) 5rem;gap:.5rem;align-items:center;margin:.45rem 0}.bar meter{width:100%;height:1.2rem;accent-color:#8b5cf6}
</style></head><body><header><p><strong>MAKAK FIT</strong></p><h1>Отчёт${profile ? ' · ' + escapeHtml(profile.name) : ''}</h1>
<p>Создан ${escapeHtml(date)}</p><p>Тренировок: ${workouts.length} · Записей питания: ${nutrition.length} · Записей сна: ${sleep.length}</p>
${nights.length ? `<p>Средняя продолжительность ночного сна: ${average} мин.</p>` : ''}
${water.length ? `<p>Вода в дневнике: ${water.reduce((sum, item) => sum + item.ml, 0)} мл.</p>` : ''}</header>
${showWorkouts}${showNutrition}${showSleep}${sleepChart}${bodyChart}${showRecords}</body></html>`
}

export function reportFiles(data: Dataset, createdAt: string) {
  const workouts = rows<WorkoutRow>(data, 'workouts')
  const records = computeRecords(workouts, rows<PersonalRecord>(data, 'manualRecords'))
  const health = rows<HealthRecord>(data, 'healthRecords')
  const healthHeaders = ['ID', 'Показатель', 'Начало', 'Окончание', 'Значение', 'Единица', 'Источник', 'Устройство / приложение', 'ID источника', 'Время импорта']
  const healthRow = (row: HealthRecord) => [row.id, row.key, row.start, row.end, row.value, row.unit, row.source, row.origin, row.recordId, row.importedAt]
  const nutritionHeaders = ['Ккал', 'Белки, г', 'Жиры, г', 'Углеводы, г', 'Клетчатка, г', 'Кальций, мг', 'Железо, мг']
  const nutritionRow = (row: Food | MealEntry) => [row.kcal, row.protein, row.fat, row.carbs, row.fiber, row.calciumMg, row.ironMg]
  const details = workouts.flatMap(workout => workout.data.exercises.flatMap(exercise => exercise.sets.map(set =>
    [workout.id, workout.date, exercise.id, exercise.exerciseId, exercise.name, exercise.superset, set.id, set.kind, set.kg,
      set.reps, set.seconds, set.distance, set.rir, set.rpe, set.side, iso(set.doneAt), set.note])))
  return new Map<string, Uint8Array<ArrayBuffer>>([
    ['workouts.csv', csv(['ID', 'Дата', 'Название', 'Начало', 'Окончание', 'Длительность, с', 'Подходы', 'Объём, кг', 'Заметка'], workouts.map(row => {
      const total = sessionTotals(row.data)
      return [row.id, row.date, row.data.title, iso(row.data.startedAt), iso(row.data.endedAt),
        row.data.endedAt === undefined ? undefined : activeSeconds(row.data, row.data.endedAt), total.completed, total.volume, row.data.note]
    }))],
    ['workout_sets.csv', csv(['ID тренировки', 'Дата', 'ID упражнения в тренировке', 'ID упражнения', 'Упражнение', 'Суперсет', 'ID подхода',
      'Тип', 'Вес, кг', 'Повторения', 'Время, с', 'Расстояние, км', 'RIR', 'RPE', 'Сторона', 'Отмечен', 'Заметка'], details)],
    ['exercises.csv', csv(['ID', 'Название', 'Альтернативные названия', 'Основные мышцы', 'Дополнительные мышцы', 'Оборудование',
      'Тип нагрузки', 'Сложность', 'Техника', 'Ошибки', 'Меры предосторожности', 'Заметка'], rows<CustomExercise>(data, 'exercises').map(row =>
      [row.id, row.name, list(row.aliases), row.muscle, list(row.secondary), list(row.equipment), row.mode, row.level,
        list(row.technique), list(row.mistakes), list(row.caution), row.notes]))],
    ['personal_records.csv', csv(['ID', 'Дата', 'ID упражнения', 'Упражнение', 'Показатель', 'Значение', 'Единица', 'Вес, кг', 'Повторения', 'Источник', 'ID тренировки'],
      records.map(row => [row.id, row.date, row.exerciseId, row.exercise, recordLabels[row.kind]?.[0], row.value, recordLabels[row.kind]?.[1],
        row.kg, row.reps, row.source, row.workoutId]))],
    ['nutrition.csv', csv(['ID', 'Дата', 'Приём пищи', 'Продукт', 'Бренд', 'Масса порции, г', ...nutritionHeaders, 'Источник'], rows<MealEntry>(data, 'nutrition').map(row =>
      [row.id, row.date, row.meal, row.name, row.brand, row.grams, ...nutritionRow(row), row.source]))],
    ['products.csv', csv(['ID', 'Продукт', 'Бренд', 'Штрихкод', 'Источник', ...nutritionHeaders.map(header => header + ' на 100 г')],
      rows<Food>(data, 'products').map(row => [row.id, row.name, row.brand, row.barcode, row.source, ...nutritionRow(row)]))],
    ['water.csv', csv(['ID', 'Дата', 'Вода, мл'], rows<WaterEntry>(data, 'water').map(row => [row.id, row.date, row.ml]))],
    ['sleep.csv', csv(['ID', 'Дата пробуждения', 'Тип', 'Отбой', 'Начало', 'Окончание', 'Местное начало', 'Местное окончание', 'Длительность, мин',
      'Пробуждения', 'Качество', 'Энергия', 'Источник', 'Заметка'], rows<SleepEntry>(data, 'sleep').map(row =>
      [row.id, row.date, row.kind, row.bed, row.start, row.end, row.startLocal, row.endLocal, row.minutes,
        row.awakenings, row.quality, row.energy, row.source, row.note]))],
    ['sleep_stages.csv', csv(healthHeaders, health.filter(row => /sleep.?stage/i.test(row.key)).map(healthRow))],
    ['body_measurements.csv', csv(['ID', 'Дата', ...metrics.map(metric => `${metric.label}, ${metric.unit}`), 'Пользовательский замер', 'Значение', 'Заметка'],
      rows<BodyEntry>(data, 'bodyMeasurements').map(row => [row.id, row.date, ...metrics.map(metric => row[metric.key]), row.customName, row.customValue, row.note]))],
    ['wellbeing.csv', csv(['ID', 'Дата', ...wellbeingFields.map(field => field.label), 'Болезненные ощущения', 'Заметка'], rows<WellbeingEntry>(data, 'wellbeing').map(row =>
      [row.id, row.date, ...wellbeingFields.map(field => row[field.key]), row.pain, row.note]))],
    ['activity.csv', csv(['ID', 'Дата', 'Шаги', 'Минуты', 'Расстояние, км', 'Показатель', 'Значение', 'Единица', 'Начало', 'Окончание', 'Источник', 'Заметка'], [
      ...rows<Activity>(data, 'activity').map(row => [row.id, row.date, row.steps, row.minutes, row.distance, undefined, undefined, undefined, undefined, undefined, 'Ручная запись', row.note]),
      ...health.filter(row => /step|distance|energy|activity|workout/i.test(row.key)).map(row =>
        [row.id, row.start.slice(0, 10), undefined, undefined, undefined, row.key, row.value, row.unit, row.start, row.end, row.source]),
    ])],
    ['heart_rate.csv', csv(healthHeaders, health.filter(row => /heartrate|heart.rate|pulse|hrv/i.test(row.key)).map(healthRow))],
    ['report.html', encodeText(renderReport(data, createdAt, workouts, records))],
  ])
}

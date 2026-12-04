import type { SleepEntry, WellbeingEntry } from '../journals/model'
import type { WorkoutRow } from './engine'
import type { Program } from './Programs'
import { exerciseTrend, previousSets } from './pro'
import { sleepDays, sleepReference } from '../journals/sleepPro'

export interface CoachProfile {
  age?: number; experience?: string; pause?: string; goals?: string[];
  frequency?: number; duration?: number; equipment?: string; healthNotes?: string;
}
export interface CoachInput {
  profile?: CoachProfile; sleeps: readonly SleepEntry[]; checkin?: WellbeingEntry;
  history: WorkoutRow[]; now: number; date: string;
}
export type CoachLevel = 'stop' | 'rest' | 'cautious' | 'unknown' | 'steady'
export function dateOffset(date: string, days: number) {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
const rating = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 5
export function coachAssessment(input: CoachInput) {
  const { profile, sleeps, checkin, history, now, date } = input
  const age = profile?.age
  const adult = typeof age === 'number' && Number.isFinite(age) && age >= 18
  const sleepMinimum = sleepReference(age) ?? 480
  const factors: string[] = []
  const missing: string[] = []
  const recent = history.filter(row => row.date >= dateOffset(date, -6) && row.date <= date && (row.data.endedAt ?? row.data.startedAt) <= now)
  const past = history.filter(row => row.date <= date && (row.data.endedAt ?? row.data.startedAt) <= now && row.data.exercises.some(exercise => exercise.sets.some(set => set.doneAt !== undefined)))
  const last = [...past].sort((a,b) => b.date.localeCompare(a.date) || b.data.startedAt - a.data.startedAt)[0]
  const gap = last ? Math.max(0, Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(last.date + 'T12:00:00Z')) / 86400000)) : undefined
  const returning = gap === undefined || gap >= 14
  const days = sleepDays(sleeps, date, 7, now)
  const nights = new Map(days.flatMap(day => day.night === undefined ? [] : [[day.date, day.night] as const]))
  const latest = nights.get(date)
  const shortNights = [...nights.values()].filter(minutes => minutes < sleepMinimum).length
  const current = checkin?.date === date ? checkin : undefined
  const rated = !!current && [current.energy, current.fatigue, current.stress, current.soreness].filter(rating).length >= 2
  if (latest !== undefined) factors.push('Последняя записанная ночь: ' + Math.floor(latest / 60) + ' ч ' + Math.round(latest % 60) + ' мин.')
  else missing.push('Сон за последнюю ночь')
  if (nights.size >= 3 && shortNights >= 2) factors.push('Несколько коротких ночей за последнюю неделю: ' + shortNights + ' из ' + nights.size + '.')
  if (!rated) missing.push('Сегодняшнее самочувствие (хотя бы два показателя)')
  if (age === undefined) missing.push('Возраст')
  if (!adult) factors.push('Для подростков и при неизвестном возрасте автоматическое повышение веса отключено.')
  if (gap === undefined) factors.push('Нет подтверждённой истории тренировок в приложении.')
  else if (returning) factors.push('С последней записанной тренировки прошло ' + gap + ' дн.')
  else factors.push('Тренировок за последние 7 дней: ' + recent.length + '.')
  const lowEnergy = rating(current?.energy) && current.energy <= 2
  const highFatigue = rating(current?.fatigue) && current.fatigue >= 4
  const highStress = rating(current?.stress) && current.stress >= 4
  const highSoreness = rating(current?.soreness) && current.soreness >= 4
  if (lowEnergy) factors.push('Низкая энергия.')
  if (highFatigue) factors.push('Выраженная усталость.')
  if (highStress) factors.push('Высокий стресс.')
  if (highSoreness) factors.push('Выраженная мышечная болезненность.')
  if (profile?.healthNotes?.trim()) factors.push('В профиле указаны ограничения здоровья; помощник не интерпретирует их и не назначает нагрузку.')
  const heavy = past.filter(row => (row.data.endedAt ?? row.data.startedAt) >= now - 48 * 3600000 && row.data.exercises.some(ex => ex.sets.some(set => set.doneAt !== undefined && set.kind !== 'warmup' && ((set.rpe ?? 0) >= 9 || set.rir === 0)))).length
  if (heavy) factors.push('Недавних тренировок с отмеченными тяжёлыми подходами: ' + heavy + '.')
  let level: CoachLevel
  if (current?.pain?.trim()) { level = 'stop'; factors.push('Сегодня в дневнике отмечена боль.') }
  else if ((latest !== undefined && latest < 300) || highFatigue || (lowEnergy && highSoreness)) level = 'rest'
  else if ((latest !== undefined && latest < sleepMinimum) || highStress || highSoreness || lowEnergy || heavy || returning || shortNights >= 2 || profile?.healthNotes?.trim() || profile?.experience === 'Начинаю') level = 'cautious'
  else if (missing.length) level = 'unknown'
  else level = 'steady'
  const copy: Record<CoachLevel, [string,string]> = {
    stop: ['Нагрузка требует внимания', 'Не продолжайте упражнение, вызывающее боль. При сильной, новой или сохраняющейся боли обратитесь за медицинской помощью.'],
    rest: ['В приоритете отдых', 'Не увеличивайте нагрузку. Отложите тяжёлую тренировку, уделите время сну и восстановлению; при сохраняющемся плохом самочувствии обратитесь к специалисту.'],
    cautious: ['Консервативный режим', 'Не повышайте рабочие веса автоматически. Рассмотрите лёгкую сессию или отдых; остановитесь при ухудшении самочувствия.'],
    unknown: ['Недостаточно данных', 'Заполните дневники. По неполным записям нельзя надёжно оценить готовность к нагрузке.'],
    steady: ['План можно пересмотреть', 'В имеющихся записях нет выбранных сигналов усталости. Это не подтверждает безопасность нагрузки. Сверьтесь с самочувствием и тренером; не стремитесь к максимальным попыткам.'],
  }
  return { level, label: copy[level][0], advice: copy[level][1], factors, missing, adult, returning, gap, nights: nights.size, recent: recent.length }
}

export function weightReference(history: WorkoutRow[], exerciseId: string, assessment: ReturnType<typeof coachAssessment>) {
  const weights = history.map(row => ({ ...row, data: { ...row.data, exercises: row.data.exercises.filter(item => item.mode === 'weight') } }))
  const set = previousSets(weights, exerciseId).filter(s => s.kind === 'work' && typeof s.kg === 'number' && Number.isFinite(s.kg) && s.kg >= 0 && Number.isInteger(s.reps) && (s.reps ?? 0) > 0).at(-1)
  if (!set || assessment.returning || assessment.level !== 'steady' || !assessment.adult) return undefined
  return { kg: set.kg!, reps: set.reps!, note: 'Исторический рабочий подход, не назначение веса. Не повышайте вес автоматически.' }
}
export function progressionReference(history: WorkoutRow[], item: Program['exercises'][number], assessment: ReturnType<typeof coachAssessment>) {
  const min = item.minReps, max = item.maxReps
  if (!assessment.adult || assessment.returning || assessment.level !== 'steady' || !min || !max || min > max) return undefined
  const dated = new Set<string>()
  const recent = [...history].sort((a, b) => b.data.startedAt - a.data.startedAt).flatMap(row => {
    if (dated.has(row.date)) return []
    const exercises = row.data.exercises.filter(ex => ex.exerciseId === item.exerciseId && ex.mode === 'weight')
    if (exercises.length !== 1) return []
    const sets = exercises[0].sets.filter(set => set.kind === 'work' && (!set.side || set.side === 'both'))
    if (sets.length !== item.sets || sets.some(set => set.doneAt === undefined || !set.kg || !set.reps)) return []
    dated.add(row.date)
    return [sets]
  }).slice(0, 2)
  const [last, before] = recent
  const kg = last?.[0]?.kg
  if (!kg || last.some(set => set.kg !== kg)) return undefined
  const low = Math.min(...last.map(set => set.reps ?? 0))
  const reserve = (set: (typeof last)[number]) => !set.failure && (set.rir !== undefined || set.rpe !== undefined)
    && (set.rir === undefined || set.rir >= 2) && (set.rpe === undefined || set.rpe <= 8)
  const step = Math.min(2.5, Math.floor(kg * 0.025 * 2) / 2)
  if (step > 0 && kg + step <= 2000 && before && [...last, ...before].every(set => set.kg === kg && (set.reps ?? 0) >= max && reserve(set))) {
    return { kg: kg + step, reps: min, sets: item.sets, reason: 'В двух тренировках все рабочие подходы достигли верхней границы с запасом. Если такой шаг доступен, можно начать с нижней границы повторов.' }
  }
  if (low >= min && low < max && last.every(reserve)) return { kg, reps: low + 1, sets: item.sets, reason: 'Сохраните вес. На последней тренировке в каждом рабочем подходе оставался запас.' }
  return { kg, reps: Math.min(low, max), sets: item.sets, reason: 'Ориентир из последней сопоставимой тренировки. Данных для повышения пока недостаточно.' }
}
export function plateauObservations(history: WorkoutRow[]) {
  const ids = new Map<string,string>()
  for (const row of history) for (const exercise of row.data.exercises) if (exercise.mode === 'weight') ids.set(exercise.exerciseId, exercise.name)
  return [...ids].flatMap(([id, name]) => {
    const points = exerciseTrend(history, id).filter(p => p.estimated > 0).slice(-4)
    if (points.length !== 4 || new Set(points.map(p => p.date)).size < 4) return []
    const values = points.map(p => p.estimated)
    const first = values[0]
    if (first <= 0 || Math.max(...values) > first * 1.03 || Math.min(...values) < first * 0.97) return []
    return [{ id, name, sessions: points.length, firstDate: points[0].date, lastDate: points[3].date }]
  }).slice(0, 8)
}
export function conservativeDraft(program: Program, assessment: ReturnType<typeof coachAssessment>, id: string): Program | undefined {
  if (assessment.missing.length || assessment.level === 'stop' || assessment.level === 'rest' || assessment.level === 'unknown') return undefined
  const reduce = assessment.level === 'cautious' || assessment.returning || !assessment.adult
  if(!program.exercises.length)return undefined
  return { ...program, id, archived: false, coachDraft: true, title: ('Черновик · ' + program.title).slice(0,100),
    description: 'Черновик для обсуждения с тренером. Вес выбирается вручную; не является назначением нагрузки.',
    exercises: program.exercises.map(item => ({ ...item, kg: undefined, sets: reduce ? Math.max(1, Math.min(2, Math.ceil(item.sets / 2))) : item.sets })) }
}

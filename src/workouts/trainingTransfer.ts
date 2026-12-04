import { validateArchiveDomains } from '../backup/domain'
import { openZip, writeZip } from '../backup/zip'
import { newId, validateDataset } from '../store'
import type { Dataset, Row } from '../store'
import { exerciseCatalog } from './catalog'
import type { Exercise } from './catalog'
import type { WorkoutRow } from './engine'
import type { Program } from './Programs'

export type TrainingKind = 'programs' | 'workouts'
type TrainingFile = { format: 'makak-fit-training'; version: 1; kind: TrainingKind; data: Dataset }
const builtIn = new Set(exerciseCatalog.map(item => item.id))
const fileName = 'training.json'
export const transferLimit = 5_000_000

function refs(kind: TrainingKind, row: Row) {
  const items = kind === 'programs' ? (row as Program).exercises : (row as WorkoutRow).data.exercises
  return [...new Set(items.map(item => item.exerciseId))]
}

export function createTrainingFile(kind: TrainingKind, row: Row, exercises: Exercise[], zip: boolean) {
  const referenced = new Set(refs(kind, row))
  const portable = kind === 'workouts' ? {
    ...row, data: { ...(row as WorkoutRow).data, planId: undefined, rest: undefined, focus: undefined, revision: undefined,
      stopwatchStartedAt: undefined, stopwatchSeconds: undefined },
  } : row
  const bundle: TrainingFile = { format: 'makak-fit-training', version: 1, kind, data: {
    [kind]: [portable], exercises: exercises.filter(item => !builtIn.has(item.id) && referenced.has(item.id)),
  } }
  const bytes = new TextEncoder().encode(JSON.stringify(bundle, null, 2))
  if (bytes.length > transferLimit) throw new Error('Файл программы превышает 5 МБ.')
  return zip ? writeZip(new Map([[fileName, bytes]])) : bytes
}

export async function readTrainingFile(bytes: Uint8Array): Promise<TrainingFile> {
  if (bytes.length > transferLimit) throw new Error('Файл превышает 5 МБ.')
  if (bytes[0] === 80 && bytes[1] === 75) {
    const files = await openZip(bytes, { files: 1, expandedBytes: transferLimit })
    const raw = files.get(fileName)
    if (!raw || files.size !== 1 || raw.length > transferLimit) throw new Error('В ZIP должен быть один файл training.json размером до 5 МБ.')
    bytes = raw
  }
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as Partial<TrainingFile> | null
  if (value?.format !== 'makak-fit-training' || value.version !== 1 || (value.kind !== 'programs' && value.kind !== 'workouts')) {
    throw new Error('Неизвестный формат или версия файла тренировки.')
  }
  const data = validateArchiveDomains(validateDataset(value.data))
  if (Object.keys(data).some(key => key !== value.kind && key !== 'exercises') ||
    data[value.kind]?.length !== 1 || (data.exercises?.length ?? 0) > 500) throw new Error('В файле должны быть одна запись и связанные упражнения.')
  const row = data[value.kind][0]
  const referenced = new Set(refs(value.kind, row))
  if (data.exercises?.some(item => builtIn.has(item.id) || !referenced.has(item.id))) throw new Error('В файле есть постороннее или встроенное упражнение.')
  if (value.kind === 'workouts') {
    const workout = row as WorkoutRow
    if (workout.id === 'current' || workout.data.endedAt === undefined) throw new Error('Для обмена нужна завершённая тренировка.')
    const { data: workoutData } = workout
    for (const field of ['planId', 'rest', 'focus', 'revision', 'stopwatchStartedAt', 'stopwatchSeconds'] as const) delete workoutData[field]
    const ids = new Set<string>()
    for (const item of workoutData.exercises) for (const id of [item.id, ...item.sets.map(set => set.id)]) {
      if (ids.has(id)) throw new Error('В тренировке повторяются идентификаторы подходов или упражнений.')
      ids.add(id)
    }
  }
  return { format: 'makak-fit-training', version: 1, kind: value.kind, data }
}

export function reviewTraining(file: TrainingFile, local: Dataset) {
  const row = file.data[file.kind][0]
  const localExercises = new Map((local.exercises ?? []).map(item => [item.id, item]))
  const incoming = new Map((file.data.exercises ?? []).map(item => [item.id, item]))
  const unknown = refs(file.kind, row).filter(id => !builtIn.has(id) && !localExercises.has(id) && !incoming.has(id))
  const changed = [...incoming].filter(([id, item]) => localExercises.has(id)
    && JSON.stringify(localExercises.get(id)) !== JSON.stringify(item)).map(([id]) => id)
  const exists = Boolean(local[file.kind]?.some(item => item.id === row.id))
  return { row, unknown, changed, exists }
}

export function trainingImport(file: TrainingFile, local: Dataset, copy: boolean): Dataset {
  const { row, unknown, changed, exists } = reviewTraining(file, local)
  if (unknown.length) throw new Error('Отсутствуют связанные упражнения: ' + unknown.join(', '))
  if ((exists || changed.length) && !copy) throw new Error('Запись или упражнение с этим ID уже существует.')
  const ids = new Map(changed.map(id => [id, 'custom-' + newId()]))
  const exercises = (file.data.exercises ?? []).filter(item => ids.has(item.id) || !local.exercises?.some(existing => existing.id === item.id))
    .map(item => ({ ...item, id: ids.get(item.id) ?? item.id }))
  const id = copy ? newId() : row.id
  if (file.kind === 'programs') {
    const program = row as Program
    const imported: Program = { ...program, id, exercises: program.exercises.map(item => ({ ...item, exerciseId: ids.get(item.exerciseId) ?? item.exerciseId })) }
    return { programs: [imported], exercises }
  }
  const workout = row as WorkoutRow
  const imported: WorkoutRow = { ...workout, id, data: { ...workout.data, exercises: workout.data.exercises.map(item => ({
    ...item, exerciseId: ids.get(item.exerciseId) ?? item.exerciseId,
    id: copy ? newId() : item.id, sets: copy ? item.sets.map(set => ({ ...set, id: newId() })) : item.sets,
  })) } }
  return { workouts: [imported], exercises }
}

export function trainingCsv(row: WorkoutRow | WorkoutRow[]) {
  const headings = ['Дата', 'Тренировка', 'Упражнение', 'Режим', 'Группа', 'Подход', 'Тип', 'Внешний вес (кг)', 'Помощь (кг)', 'Повторы', 'Время (с)', 'Дистанция (км)', 'RIR', 'RPE', 'Отказ', 'Заметка',
    'ID тренировки', 'ID упражнения', 'Сторона', 'Отягощение (кг)', 'Темп', 'Под нагрузкой (с)', 'Негативные повторы']
  const rows = (Array.isArray(row) ? row : [row]).flatMap(row => row.data.exercises.flatMap(item => item.sets.flatMap((set, i) => set.doneAt === undefined ? [] : [[
    row.date, row.data.title, item.name, item.mode, item.superset, i + 1, set.kind,
    item.mode === 'weight' ? set.kg : undefined, item.mode === 'assisted' ? set.kg : undefined, set.reps, set.seconds,
    set.distance, set.rir, set.rpe, set.failure ? 'Да' : '', [item.note, set.note].filter(Boolean).join(' · '), row.id, item.exerciseId,
    set.side, set.addedKg, set.tempo, set.underLoad, set.negatives,
  ]])))
  const quote = (field: string | number | undefined) => {
    const text = String(field ?? '')
    const safe = typeof field === 'string' && /^(?:\s*[=+\-@＝＋－＠]|[\t\r\n])/.test(text) ? "'" + text : text
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  return new TextEncoder().encode('\uFEFF' + [headings, ...rows].map(line => line.map(quote).join(';')).join('\r\n'))
}

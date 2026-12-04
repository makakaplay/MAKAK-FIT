import { newId } from '../store'
import type { Dataset } from '../store'
import type { Exercise } from '../workouts/catalog'
import type { WorkoutRow } from '../workouts/engine'
import { offerDownload } from './download'
import { createBackup } from './format'
import { equalRow } from './transferReview'

export function isDraftArchive(data: Dataset) {
  return data.activeWorkout?.length === 1 && Object.keys(data).every(key => key === 'activeWorkout' || key === 'exercises')
}

export function draftChanges(archive: Dataset, local: Dataset): Dataset {
  if (!isDraftArchive(archive)) throw new Error('В архиве ожидается один черновик.')
  const [draft] = archive.activeWorkout as WorkoutRow[]
  const existing = new Map((local.exercises ?? []).map(item => [item.id, item]))
  const incoming = archive.exercises ?? []
  for (const item of incoming) {
    const saved = existing.get(item.id)
    if (saved && !equalRow(saved, item)) throw new Error('Обнаружено различающееся пользовательское упражнение. Сохраните обе записи перед восстановлением.')
  }
  const row: WorkoutRow = { ...draft, data: { ...draft.data, revision: newId() } }
  return { activeWorkout: [row], exercises: incoming.filter(item => !existing.has(item.id)) }
}

export async function offerDraftBackup(entry: WorkoutRow, catalog: Exercise[]) {
  const used = new Set(entry.data.exercises.map(item => item.exerciseId))
  const bytes = await createBackup({
    activeWorkout: [entry],
    exercises: catalog.filter(item => item.id.startsWith('custom-') && used.has(item.id)),
  }, { photos: true })
  const download = await offerDownload(bytes, 'MAKAK_FIT_Черновик.zip')
  if (download.kind === 'web') setTimeout(() => URL.revokeObjectURL(download.href), 5000)
}

import { useState } from 'react'
import { offerDownload } from '../backup/download'
import { HistoryImport } from './HistoryImport'
import { exportRecords, importRecords, useCollection } from '../store'
import { useExercises } from './Library'
import type { WorkoutRow } from './engine'
import type { Program } from './Programs'
import { createTrainingFile, readTrainingFile, reviewTraining, trainingCsv, trainingImport, transferLimit } from './trainingTransfer'
import type { TrainingKind } from './trainingTransfer'

export function TrainingExchange() {
  const programs = useCollection<Program>('programs')
  const history = useCollection<WorkoutRow>('workouts')
  const exercises = useExercises()
  const [kind, setKind] = useState<TrainingKind>('programs')
  const [id, setId] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<{ file: Awaited<ReturnType<typeof readTrainingFile>>; review: ReturnType<typeof reviewTraining>; expected: Awaited<ReturnType<typeof exportRecords>> }>()
  const rows = kind === 'programs' ? programs : history
  const selected = rows.find(row => row.id === id)

  async function save(format: 'json' | 'zip' | 'csv') {
    if (!selected || busy) return
    setBusy(true)
    setMessage('')
    try {
      const bytes = format === 'csv' ? trainingCsv(selected as WorkoutRow) : createTrainingFile(kind, selected, exercises, format === 'zip')
      const result = await offerDownload(bytes, 'MAKAK_FIT_' + (kind === 'programs' ? 'Program' : 'Workout') + '.' + format,
        format === 'json' ? 'application/json' : format === 'csv' ? 'text/csv;charset=utf-8' : 'application/zip')
      if (result.kind === 'web') setTimeout(() => URL.revokeObjectURL(result.href), 5000)
      setMessage('Файл подготовлен.')
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Не удалось создать файл.') }
    finally { setBusy(false) }
  }

  async function inspect(input: File) {
    setBusy(true)
    setMessage('')
    setPreview(undefined)
    try {
      if (input.size > transferLimit) throw new Error('Файл превышает 5 МБ.')
      const file = await readTrainingFile(new Uint8Array(await input.arrayBuffer()))
      const expected = await exportRecords()
      setPreview({ file, review: reviewTraining(file, expected), expected })
    } catch (reason) { setMessage(reason instanceof SyntaxError ? 'Файл JSON повреждён.' : reason instanceof Error ? reason.message : 'Не удалось прочитать файл.') }
    finally { setBusy(false) }
  }

  async function saveHistory() {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const result = await offerDownload(trainingCsv(history), 'MAKAK_FIT_История.csv', 'text/csv;charset=utf-8')
      if (result.kind === 'web') setTimeout(() => URL.revokeObjectURL(result.href), 5000)
      setMessage('История подготовлена.')
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Не удалось экспортировать историю.') }
    finally { setBusy(false) }
  }

  async function apply(copy: boolean) {
    if (!preview || busy) return
    setBusy(true)
    try {
      await importRecords(trainingImport(preview.file, preview.expected, copy), 'update', preview.expected)
      setPreview(undefined)
      setMessage('Запись импортирована.')
    } catch (reason) {
      const latest = await exportRecords().catch(() => undefined)
      if (latest) setPreview({ file: preview.file, review: reviewTraining(preview.file, latest), expected: latest })
      setMessage(reason instanceof Error ? reason.message : 'Не удалось импортировать запись.')
    } finally { setBusy(false) }
  }

  return <section className="panel stack">
    <h1 className="workout-page-title">Обмен тренировками</h1>
    <p className="muted">Передайте отдельную тренировку или программу вместе с её пользовательскими упражнениями.</p>
    <div className="grid workout-form-grid">
      <label className="field">Раздел<select value={kind} onChange={event => { setKind(event.target.value as TrainingKind); setId('') }}>
        <option value="programs">Программы</option><option value="workouts">Тренировки</option>
      </select></label>
      <label className="field">Запись<select value={id} onChange={event => setId(event.target.value)}>
        <option value="">Выберите</option>{rows.map(row => <option key={row.id} value={row.id}>{'data' in row ? row.date + ' · ' + row.data.title : row.title}</option>)}
      </select></label>
    </div>
    <div className="row workout-actions">
      <button className="btn" disabled={!selected || busy} onClick={() => void save('json')}>Экспорт JSON</button>
      <button className="btn" disabled={!selected || busy} onClick={() => void save('zip')}>Экспорт ZIP</button>
      {kind === 'workouts' && <button className="btn" disabled={!selected || busy} onClick={() => void save('csv')}>Таблица CSV</button>}
      <button className="btn" disabled={!history.length || busy} onClick={() => void saveHistory()}>Отчёт по всей истории CSV</button>
    </div>
    <label className="field">Открыть файл JSON или ZIP<input type="file" accept=".json,.zip" disabled={busy} onChange={event => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (file) void inspect(file)
    }}/></label>
    {preview && <article className="workout-list-row stack">
      <h2>Проверка импорта</h2>
      <strong>{preview.file.kind === 'programs' ? (preview.review.row as Program).title : (preview.review.row as WorkoutRow).data.title}</strong>
      <p className="muted">Пользовательские упражнения в файле · {preview.file.data.exercises?.length ?? 0}</p>
      {preview.review.unknown.length > 0 && <p role="alert">Нет связанных упражнений · {preview.review.unknown.join(', ')}</p>}
      {(preview.review.exists || preview.review.changed.length > 0) && <p>Совпадают идентификаторы. Можно сохранить отдельную копию.</p>}
      <div className="row workout-actions">
        <button className="btn primary" disabled={busy || preview.review.unknown.length > 0 || preview.review.exists || preview.review.changed.length > 0} onClick={() => void apply(false)}>Импортировать</button>
        <button className="btn" disabled={busy || preview.review.unknown.length > 0} onClick={() => void apply(true)}>Сохранить копию</button>
        <button className="btn" disabled={busy} onClick={() => setPreview(undefined)}>Отмена</button>
      </div>
    </article>}
    {message && <p role="status">{message}</p>}
    <HistoryImport catalog={exercises}/>
  </section>
}

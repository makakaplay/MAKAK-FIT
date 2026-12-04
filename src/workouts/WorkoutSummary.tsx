import { useMemo, useState } from 'react'
import { offerDownload } from '../backup/download'
import { useCollection } from '../store'
import { activeSeconds, computeRecords, duration, recordLabels, sessionTotals, sideLabels } from './engine'
import type { PersonalRecord, WorkoutRow } from './engine'
import { useExercises } from './Library'
import { createTrainingFile } from './trainingTransfer'

function exercisesForComparison(row: WorkoutRow) {
  return JSON.stringify(row.data.exercises.flatMap(item => {
    const sides = new Set(item.sets.filter(set => set.doneAt !== undefined && set.kind !== 'warmup').map(set => set.side ?? 'both'))
    return sides.size ? [JSON.stringify([item.exerciseId, item.mode, [...sides].sort()])] : []
  }).sort())
}

function previousComparable(row: WorkoutRow, history: WorkoutRow[]) {
  const key = exercisesForComparison(row)
  if (key === '[]') return undefined
  return history.find(other => other.id !== row.id && other.data.startedAt < row.data.startedAt && exercisesForComparison(other) === key)
}

const num = (value: number) => value.toLocaleString('ru', { maximumFractionDigits: 2 })
const time = (stamp: number) => new Date(stamp).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })

async function cardImage(row: WorkoutRow, totals: ReturnType<typeof sessionTotals>) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 630
  const context = canvas.getContext('2d')
  if (!context) throw new Error('В текущем браузере недоступна графика.')
  const background = context.createLinearGradient(0, 0, canvas.width, canvas.height)
  background.addColorStop(0, '#161b27')
  background.addColorStop(1, '#283d26')
  context.fillStyle = background
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#ccf56c'
  context.fillRect(65, 64, 54, 7)
  context.font = 'bold 36px system-ui, sans-serif'
  context.fillText('MAKAK FIT', 65, 129)
  context.fillStyle = '#f6f7fa'
  context.font = 'bold 54px system-ui, sans-serif'
  const title = row.data.title
  let visible = title
  while (context.measureText(visible).width > 940) visible = visible.slice(0, -2) + '…'
  context.fillText(visible, 65, 238)
  context.font = '28px system-ui, sans-serif'
  context.fillStyle = '#bcc6bc'
  context.fillText(row.date, 65, 296)
  const metrics = [
    { value: row.data.endedAt !== undefined && !row.data.durationUnknown ? duration(activeSeconds(row.data, row.data.endedAt)) : '—', label: 'Длительность' },
    { value: String(totals.completed), label: 'Подходы' },
    { value: num(totals.volume) + ' кг', label: 'Рабочий тоннаж' },
  ]
  metrics.forEach(({ value, label }, i) => {
    const x = 65 + i * 320
    context.fillStyle = '#111a17'
    context.fillRect(x, 364, 306, 163)
    context.fillStyle = '#f6f7fa'
    context.font = 'bold 48px system-ui, sans-serif'
    context.fillText(value, x + 23, 436, 260)
    context.fillStyle = '#bcc6bc'
    context.font = '25px system-ui, sans-serif'
    context.fillText(label, x + 23, 489)
  })
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Не удалось создать изображение.')
  return new Uint8Array(await blob.arrayBuffer())
}

export function WorkoutSummary({ row, history }: { row: WorkoutRow; history: WorkoutRow[] }) {
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const catalog = useExercises()
  const manual = useCollection<PersonalRecord>('manualRecords')
  const totals = useMemo(() => sessionTotals(row.data), [row.data])
  const previous = useMemo(() => previousComparable(row, history), [row, history])
  const before = previous ? sessionTotals(previous.data) : undefined
  const records = useMemo(() => computeRecords(history, manual).filter(record => record.workoutId === row.id), [history, manual, row.id])

  async function send(format: 'zip' | 'png', share = false) {
    if (busy) return
    setBusy(true)
    setStatus('')
    try {
      const name = 'MAKAK_FIT_' + row.date + '.' + format
      const bytes = format === 'zip' ? createTrainingFile('workouts', row, catalog, true) : await cardImage(row, totals)
      const mime = format === 'png' ? 'image/png' : 'application/zip'
      const file = new File([bytes], name, { type: mime })
      if (share && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: row.data.title })
      else {
        const download = await offerDownload(bytes, name, mime)
        if (download.kind === 'web') setTimeout(() => URL.revokeObjectURL(download.href), 5000)
      }
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) setStatus(reason instanceof Error ? reason.message : 'Не удалось подготовить файл.')
    } finally { setBusy(false) }
  }

  return <section className="workout-list-row stack">
    <div className="workout-metric-grid">
      <div><strong>{totals.exercises}</strong><span>Выполненные упражнения</span></div>
      <div><strong>{totals.work} / {totals.warmup} / {totals.drop}</strong><span>Рабочие / разминка / дроп-сеты</span></div>
      <div><strong>{totals.reps}</strong><span>Повторения</span></div>
    </div>
    <p>{time(row.data.startedAt)}{row.data.endedAt !== undefined && !row.data.durationUnknown ? ' — ' + time(row.data.endedAt) : ''}{row.data.rating && ' · Оценка ' + row.data.rating + '/5'}</p>
    <p className="muted">Тоннаж с разминкой {num(totals.totalVolume)} кг
      {totals.addedVolume > 0 && ' · Отягощение в упражнениях с собственным весом ' + num(totals.addedVolume) + ' кг'}
      {totals.underLoad > 0 && ' · Под нагрузкой ' + duration(totals.underLoad)}
      {row.data.bodyWeight && ' · Вес тела ' + num(row.data.bodyWeight) + ' кг'}</p>
    {previous && before && <details>
      <summary>Сравнить с тренировкой от {previous.date}</summary>
      <p>{previous.data.title}. Совпадают упражнения, режимы нагрузки и стороны.</p>
      <p>Подходы {before.completed} → {totals.completed} · Повторы {before.reps} → {totals.reps} · Рабочий тоннаж {num(before.volume)} → {num(totals.volume)} кг</p>
    </details>}
    {records.length > 0 && <details>
      <summary>Действующие личные рекорды · {records.length}</summary>
      <ul>{records.map(record => <li key={record.id}>{record.exercise} · {recordLabels[record.kind][0]} · {num(record.value)} {recordLabels[record.kind][1]}{record.side && record.side !== 'both' && ' · ' + sideLabels[record.side]}</li>)}</ul>
    </details>}
    <div className="row workout-actions">
      <button type="button" className="btn" disabled={busy || row.data.endedAt === undefined} onClick={() => void send('zip')}>Экспортировать тренировку ZIP</button>
      <button type="button" className="btn" disabled={busy} onClick={() => void send('png')}>Скачать карточку PNG</button>
      {typeof navigator.share === 'function' && <button type="button" className="btn" disabled={busy} onClick={() => void send('png', true)}>Поделиться карточкой</button>}
    </div>
    {status && <p role="status">{status}</p>}
  </section>
}

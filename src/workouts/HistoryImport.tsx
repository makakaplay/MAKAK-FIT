import { useMemo, useState } from 'react'
import { validateArchiveDomains } from '../backup/domain'
import { offerDownload } from '../backup/download'
import { exportRecords, importRecords, validateDataset } from '../store'
import { normalizeExerciseSearch } from './catalog'
import type { Exercise } from './catalog'
import type { WorkoutRow } from './engine'
import { importCsvHistory, parseHistoryCsv, suggestCsvExercises } from './historyCsv'
import { transferLimit } from './trainingTransfer'

const template = 'date,title,exercise,kg,reps,end_time,seconds,distance_km,set_type,rpe,rir,side,description\n'

export function HistoryImport({ catalog }: { catalog: Exercise[] }) {
  const [file, setFile] = useState<ReturnType<typeof parseHistoryCsv>>()
  const [matches, setMatches] = useState(new Map<string, Exercise>())
  const [unit, setUnit] = useState<'' | 'kg' | 'lb'>('')
  const [distance, setDistance] = useState<'' | 'km' | 'mi'>('')
  const [selected, setSelected] = useState('')
  const [find, setFind] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState<{ expected: Awaited<ReturnType<typeof exportRecords>>; rows: WorkoutRow[]; duplicates: number }>()
  const choices = useMemo(() => {
    const query = normalizeExerciseSearch(find)
    if (!query) return []
    return catalog.filter(item => normalizeExerciseSearch(item.name + ' ' + item.aliases + ' ' + item.id).includes(query)).slice(0, 20)
  }, [catalog, find])
  const missing = file?.names.filter(name => !matches.has(name)) ?? []
  const current = selected || missing[0] || ''

  async function inspect(input: File) {
    setBusy(true)
    setMessage('')
    setFile(undefined)
    setPreview(undefined)
    setSelected('')
    setFind('')
    setUnit('')
    setDistance('')
    try {
      if (input.size > transferLimit) throw new Error('Файл превышает 5 МБ.')
      const parsed = parseHistoryCsv(new TextDecoder('utf-8', { fatal: true }).decode(await input.arrayBuffer()))
      setMatches(suggestCsvExercises(parsed, catalog))
      setFile(parsed)
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Не удалось прочитать CSV.') }
    finally { setBusy(false) }
  }

  async function prepare() {
    if (!file || missing.length || busy) return
    setBusy(true)
    setMessage('')
    try {
      const expected = await exportRecords()
      const batch = await importCsvHistory(file, matches, (expected.workouts ?? []) as WorkoutRow[], unit || undefined, distance || undefined)
      setPreview({ ...batch, expected })
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Не удалось проверить импорт.') }
    finally { setBusy(false) }
  }

  async function apply() {
    if (!preview?.rows.length || busy) return
    setBusy(true)
    try {
      const data: unknown = JSON.parse(JSON.stringify({ workouts: preview.rows }))
      await importRecords(validateArchiveDomains(validateDataset(data)), 'update', preview.expected)
      setMessage('Импортировано тренировок ' + preview.rows.length + '. Пропущено совпадений ' + preview.duplicates + '.')
      setFile(undefined)
      setPreview(undefined)
    } catch (reason) {
      setPreview(undefined)
      setMessage(reason instanceof Error ? reason.message : 'Не удалось импортировать. Повторите проверку.')
    } finally { setBusy(false) }
  }

  return <section className="workout-list-row stack">
    <h2>Импорт истории CSV</h2>
    <p className="muted">Hevy, Strong или обычный CSV. Даты без часового пояса читаются по местному времени. Сопоставьте названия перед импортом.</p>
    <button type="button" className="btn align-start" onClick={() => void offerDownload(new TextEncoder().encode(template), 'MAKAK_FIT_Шаблон.csv', 'text/csv;charset=utf-8')
      .then(result => { if (result.kind === 'web') setTimeout(() => URL.revokeObjectURL(result.href), 5000) })
      .catch(() => setMessage('Не удалось выгрузить шаблон.'))}>Скачать шаблон CSV</button>
    <label className="field">Открыть файл CSV<input type="file" accept=".csv,text/csv" disabled={busy} onChange={event => {
      const input = event.target.files?.[0]
      event.target.value = ''
      if (input) void inspect(input)
    }}/></label>
    {file && !preview && <>
      <p>{file.source} · тренировок {file.sessions} · подходов {file.rows.length} · осталось сопоставить {missing.length}</p>
      {file.rows.some(row => row.end === undefined) && <p className="muted">Для части тренировок в файле отсутствует время окончания. Их длительность будет неизвестна.</p>}
      {file.source === 'Strong' && <div className="grid workout-form-grid">
        <label className="field">Вес в файле<select value={unit} onChange={event => setUnit(event.target.value as typeof unit)}>
          <option value="">Не указан</option><option value="kg">Килограммы</option><option value="lb">Фунты</option>
        </select></label>
        <label className="field">Дистанция в файле<select value={distance} onChange={event => setDistance(event.target.value as typeof distance)}>
          <option value="">Не указана</option><option value="km">Километры</option><option value="mi">Мили</option>
        </select></label>
      </div>}
      <details open={missing.length > 0 || undefined}>
        <summary>Сопоставление упражнений</summary>
        <label className="field">Название из CSV<select value={current} onChange={event => { setSelected(event.target.value); setFind('') }}>
          <option value="">Выберите</option>{file.names.map(name => <option value={name} key={name}>{name} · {matches.get(name)?.name ?? 'Нет соответствия'}</option>)}
        </select></label>
        {current && <>
          <label className="field">Найти в библиотеке<input type="search" value={find} onChange={event => setFind(event.target.value)}/></label>
          <div className="row workout-actions">{choices.map(item => <button type="button" className="btn" key={item.id} onClick={() => {
            setMatches(previous => new Map(previous).set(current, item))
            setSelected('')
            setFind('')
          }}>{item.name}</button>)}</div>
          {find && !choices.length && <p className="muted">Упражнение не найдено. Его можно создать в личной библиотеке.</p>}
        </>}
      </details>
      <button type="button" className="btn primary align-start" disabled={busy || missing.length > 0} onClick={() => void prepare()}>Проверить импорт CSV</button>
    </>}
    {preview && <div className="stack">
      <h3>Предпросмотр истории</h3>
      <p>Новых тренировок {preview.rows.length} · совпадений {preview.duplicates}</p>
      <ul>{preview.rows.slice(0, 8).map(row => <li key={row.id}>{row.date} · {row.data.title} · упражнений {row.data.exercises.length}</li>)}</ul>
      <div className="row workout-actions">
        <button type="button" className="btn primary" disabled={!preview.rows.length || busy} onClick={() => void apply()}>Импортировать историю</button>
        <button type="button" className="btn" disabled={busy} onClick={() => setPreview(undefined)}>Вернуться к сопоставлению</button>
        <button type="button" className="btn" disabled={busy} onClick={() => { setFile(undefined); setPreview(undefined) }}>Отмена</button>
      </div>
    </div>}
    {message && <p role="status">{message}</p>}
  </section>
}

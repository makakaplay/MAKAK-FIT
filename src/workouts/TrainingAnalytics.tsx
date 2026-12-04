import { useMemo, useState } from 'react'
import { today } from '../store'
import { useProfile } from '../profile'
import type { Exercise } from './catalog'
import { exerciseCatalog } from './catalog'
import { activeSeconds, computeRecords, duration, externalVolume, recordLabels } from './engine'
import type { WorkoutRow } from './engine'
import { ExerciseProgress, setKinds, setLabel } from './ProPanels'

const num = (value: number) => value.toLocaleString('ru', { maximumFractionDigits: 2 })

function usePeriod(defaultDays: string) {
  const [period, setPeriod] = useState(defaultDays)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const first = new Date()
  first.setDate(first.getDate() - Number(period) + 1)
  const lower = period === 'custom' ? from : period === 'all' ? '' : today(first)
  const upper = period === 'custom' ? to : period === 'all' ? '9999-12-31' : today()
  const controls = <div className="grid workout-form-grid">
    <label className="field">Период<select value={period} onChange={event => setPeriod(event.target.value)}>
      <option value="7">7 дней</option><option value="30">30 дней</option><option value="all">Всё время</option><option value="custom">Свой период</option>
    </select></label>
    {period === 'custom' && <>
      <label className="field">С даты<input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)}/></label>
      <label className="field">По дату<input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)}/></label>
    </>}
  </div>
  return { controls, lower, upper: upper || '9999-12-31' }
}

export function ExerciseHistory({ exercise, history, openWorkout }: { exercise: Exercise; history: WorkoutRow[]; openWorkout?: (id: string) => void }) {
  const { controls, lower, upper } = usePeriod('all')
  const [limit, setLimit] = useState(12)
  const pounds = useProfile()?.units === 'imperial'
  const sessions = useMemo(() => history.filter(row => row.date >= lower && row.date <= upper)
    .flatMap(row => {
      const exercises = row.data.exercises.filter(item => item.exerciseId === exercise.id && item.mode === exercise.mode
        && item.sets.some(set => set.doneAt !== undefined))
      return exercises.length ? [{ ...row, data: { ...row.data, exercises } }] : []
    }).sort((a, b) => b.data.startedAt - a.data.startedAt), [history, exercise.id, exercise.mode, lower, upper])
  const records = useMemo(() => computeRecords(sessions), [sessions])
  return <section className="stack exercise-history">
    <h2>История упражнения</h2>
    {controls}
    <ExerciseProgress history={sessions} exerciseId={exercise.id} mode={exercise.mode}/>
    {records.length > 0 && <details>
      <summary>Лучшие результаты за период</summary>
      <ul>{records.map(record => <li key={record.id}>{recordLabels[record.kind][0]} · {num(record.value)} {recordLabels[record.kind][1]}</li>)}</ul>
    </details>}
    {sessions.length === 0 && <p className="empty">В этом периоде нет завершённых подходов.</p>}
    {sessions.slice(0, limit).map(row => <article className="stack workout-list-row" key={row.id}>
      <div className="row between"><strong>{row.data.title}</strong><time dateTime={row.date}>{row.date}</time></div>
      {row.data.exercises.map(item => <div key={item.id}>
        {item.note && <p>{item.note}</p>}
        <ol>{item.sets.filter(set => set.doneAt !== undefined).map(set => <li key={set.id}>
          {[setKinds[set.kind], setLabel(set, pounds, exercise.mode), set.rir !== undefined && 'RIR ' + set.rir,
            set.rpe !== undefined && 'RPE ' + set.rpe, set.failure && 'До отказа', set.note].filter(Boolean).join(' · ')}
        </li>)}</ol>
      </div>)}
      {openWorkout && <button type="button" className="btn align-start" onClick={() => openWorkout(row.id)}>Открыть тренировку</button>}
    </article>)}
    {sessions.length > limit && <button className="btn" onClick={() => setLimit(current => current + 12)}>Показать ещё</button>}
  </section>
}

const catalog = new Map(exerciseCatalog.map(item => [item.id, item]))
export function trainingStats(rows: readonly WorkoutRow[]) {
  const totals = { sessions: rows.length, seconds: 0, sets: 0, reps: 0, volume: 0 }
  const groups = new Map<string, { sets: number; volume: number; exercises: Map<string, { name: string; sets: number }> }>()
  const secondary = new Map<string, number>()
  for (const row of rows) {
    totals.seconds += activeSeconds(row.data, row.data.endedAt ?? row.data.startedAt)
    for (const item of row.data.exercises) {
      const completed = item.sets.filter(set => set.doneAt !== undefined && set.kind !== 'warmup')
      if (!completed.length) continue
      const group = groups.get(item.muscle) ?? { sets: 0, volume: 0, exercises: new Map() }
      const exercise = group.exercises.get(item.exerciseId) ?? { name: item.name, sets: 0 }
      for (const set of completed) {
        const volume = externalVolume(item.mode, set)
        group.volume += volume
        totals.volume += volume
        if (['weight', 'body', 'assisted'].includes(item.mode)) totals.reps += set.reps ?? 0
      }
      group.sets += completed.length
      exercise.sets += completed.length
      totals.sets += completed.length
      group.exercises.set(item.exerciseId, exercise)
      groups.set(item.muscle, group)
      const other = new Set((catalog.get(item.exerciseId)?.secondary ?? '').split(',').map(name => name.trim()).filter(name => name && name !== item.muscle))
      for (const name of other) secondary.set(name, (secondary.get(name) ?? 0) + completed.length)
    }
  }
  return { ...totals, groups, secondary }
}

const muscleMarkers = [
  { label: 'Плечи', x: 30, y: 30 }, { label: 'Грудь', x: 51, y: 36 },
  { label: 'Бицепс', x: 22, y: 45 }, { label: 'Трицепс', x: 77, y: 45 },
  { label: 'Пресс', x: 49, y: 53 }, { label: 'Ягодицы', x: 66, y: 65 },
  { label: 'Квадрицепсы', x: 36, y: 71 }, { label: 'Икры', x: 65, y: 86 },
] as const

function MuscleMap({ current, onChange, groups }: {
  current: string; onChange: (name: string) => void; groups: ReturnType<typeof trainingStats>['groups']
}) {
  return <div className="training-muscle-map" aria-label="Схема мышечных групп макаки">
    <svg viewBox="0 0 160 235" aria-hidden="true">
      <g fill="none" stroke="var(--line)" strokeLinecap="round" strokeLinejoin="round">
        <path d="M92 146 C144 159 149 130 134 121" strokeWidth="9"/>
        <path d="M64 133 L56 172 L51 214 M96 133 L104 172 L109 214" strokeWidth="26"/>
        <path d="M50 72 L33 108 L25 140 M110 72 L127 108 L135 140" strokeWidth="23"/>
      </g>
      <path d="M47 64 Q80 49 113 64 L105 117 Q102 145 80 152 Q58 145 55 117 Z" fill="var(--raised)" stroke="var(--line)" strokeWidth="2"/>
      <g fill="var(--raised)" stroke="var(--line)" strokeWidth="2">
        <circle cx="58" cy="33" r="10"/><circle cx="102" cy="33" r="10"/>
        <ellipse cx="80" cy="33" rx="25" ry="27"/>
      </g>
      <ellipse cx="80" cy="43" rx="15" ry="12" fill="var(--muted)" opacity=".75"/>
      <g fill="var(--text)"><circle cx="71" cy="30" r="2"/><circle cx="89" cy="30" r="2"/></g>
    </svg>
    {muscleMarkers.map(marker => <button type="button" className="muscle-map-marker" key={marker.label}
      aria-label={'На схеме · ' + marker.label} aria-pressed={marker.label === current}
      disabled={!groups.has(marker.label)} title={marker.label} style={{ left: marker.x + '%', top: marker.y + '%' }}
      onClick={() => onChange(marker.label)}/>)}
  </div>
}

export function TrainingAnalytics({ history }: { history: WorkoutRow[] }) {
  const { controls, lower, upper } = usePeriod('30')
  const [selectedMuscle, selectMuscle] = useState('')
  const result = useMemo(() => trainingStats(history.filter(row => row.date >= lower && row.date <= upper)), [history, lower, upper])
  const previous = useMemo(() => {
    if (!lower || upper === '9999-12-31' || upper < lower) return undefined
    const day = 86400000
    const first = Date.parse(lower)
    const span = Date.parse(upper) - first + day
    const start = new Date(first - span).toISOString().slice(0, 10)
    return trainingStats(history.filter(row => row.date >= start && row.date < lower))
  }, [history, lower, upper])
  const sorted = [...result.groups.entries()].sort(([, a], [, b]) => b.sets - a.sets)
  const active = result.groups.get(selectedMuscle)
  return <section className="panel stack">
    <h1 className="workout-page-title">Силовая аналитика</h1>
    {controls}
    <div className="workout-metric-grid strength-metrics">
      <div><strong>{result.sessions}</strong><span>Тренировки</span></div>
      <div><strong>{duration(result.seconds)}</strong><span>Длительность</span></div>
      <div><strong>{result.sets}</strong><span>Рабочие подходы</span></div>
      <div><strong>{result.reps}</strong><span>Повторения</span></div>
      <div><strong>{num(result.volume)} кг</strong><span>Тоннаж</span></div>
    </div>
    {previous && <details><summary>Предыдущий период такой же длины</summary>
      <p>{previous.sessions} тренировок · {duration(previous.seconds)} · {previous.sets} подходов · {previous.reps} повторений · {num(previous.volume)} кг</p>
    </details>}
    {result.sessions === 0 && <p className="empty">В этом периоде нет завершённых тренировок.</p>}
    <div className="training-muscles">
      <MuscleMap current={selectedMuscle} onChange={selectMuscle} groups={result.groups}/>
      <div className="stack"><h2>Подходы по мышцам</h2>
        {sorted.map(([name, group]) => <button type="button" className="btn row between" key={name}
          aria-pressed={name === selectedMuscle} onClick={() => selectMuscle(name)}><strong>{name}</strong><span>{group.sets}</span></button>)}
      </div>
    </div>
    {active && <div className="stack" aria-live="polite">
      <h3>{selectedMuscle} · {num(active.volume)} кг</h3>
      <ul>{[...active.exercises].map(([id, item]) => <li key={id}>{item.name} · {item.sets} подх.</li>)}</ul>
    </div>}
    {result.secondary.size > 0 && <details><summary>Дополнительные мышцы</summary>
      <p className="muted">Упражнение может учитываться в нескольких строках.</p>
      <ul>{[...result.secondary].sort((a, b) => b[1] - a[1]).map(([name, sets]) => <li key={name}>{name} · {sets} подх.</li>)}</ul>
    </details>}
    <p className="muted">Тоннаж равен внешнему весу × повторы. Разминка, вес тела и помощь тренажёра исключены. Рабочие и дроп-подходы учитываются по одному разу, по основной группе.</p>
  </section>
}

import { useMemo, useRef, useState } from 'react'
import { exportRecords, importRecords, newId, today, useCollection } from '../store'
import { normalizeExerciseSearch } from './catalog'
import type { Program } from './Programs'
import { cycleSchedule } from './schedule'
import { trainingCycles } from './trainingCycles'

type Plan = { id: string; date: string; programId?: string }
const days = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']

export function TrainingCyclesPanel({ programs, onClose }: { programs: Program[]; onClose: () => void }) {
  const occupied = useCollection<Plan>('plannedWorkouts')
  const [query, setQuery] = useState('')
  const [level, setLevel] = useState('')
  const [id, setId] = useState('')
  const [date, setDate] = useState(today)
  const [weeks, setWeeks] = useState(4)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const writing = useRef(false)
  const templates = useMemo(() => new Map(programs.map(item => [item.id, item])), [programs])
  const selected = trainingCycles.find(item => item.id === id)
  const preview = selected && cycleSchedule(date, weeks, selected.slots, occupied.map(item => item.date))
  const visible = trainingCycles.filter(item => (!level || item.level === level) &&
    normalizeExerciseSearch([item.title, item.goal, item.equipment].join(' ')).includes(normalizeExerciseSearch(query)))

  async function save() {
    if (!selected || !preview?.sessions.length || writing.current) return
    writing.current = true
    setBusy(true)
    setMessage('')
    try {
      const expected = await exportRecords()
      const latest = (expected.plannedWorkouts ?? []) as Plan[]
      const schedule = cycleSchedule(date, weeks, selected.slots, latest.map(item => item.date))
      if (JSON.stringify(schedule) !== JSON.stringify(preview)) throw new Error('Календарь изменился. Проверьте обновлённый список дат.')
      const cycleId = newId()
      const plannedWorkouts = schedule.sessions.map(session => {
        const program = templates.get(session.template)
        if (!program) throw new Error('Связанный шаблон недоступен.')
        return { id: newId(), date: session.date, programId: program.id, title: program.title, notes: selected.title + '. ' + selected.progression }
      })
      const cycle = { id: cycleId, kind: 'training-cycle', title: selected.title, start: date, weeks, planIds: plannedWorkouts.map(item => item.id) }
      await importRecords({ plannedWorkouts, recommendations: [cycle] }, 'update', expected)
      setMessage('Тренировок добавлено: ' + plannedWorkouts.length + '. Пропущено занятых дат: ' + schedule.skipped.length + '.')
      setId('')
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Не удалось сохранить цикл.') }
    finally { writing.current = false; setBusy(false) }
  }

  return <section className="panel stack">
    <div className="row workout-heading"><h1 className="workout-page-title">Готовые многонедельные программы</h1>
      <button className="btn" type="button" onClick={onClose}>К шаблонам</button>
    </div>
    {message && <p role="status">{message}</p>}
    {selected && preview && <form className="workout-list-row stack" onSubmit={event => { event.preventDefault(); void save() }}>
      <h2>{selected.title}</h2>
      <div className="grid workout-form-grid">
        <label className="field">Начало программы<input type="date" min={today()} value={date} required onChange={event => setDate(event.target.value)}/></label>
        <label className="field">Недель в программе<input type="number" min={1} max={12} value={weeks || ''} required onChange={event => setWeeks(Number(event.target.value))}/></label>
      </div>
      <p>Тренировок в календаре {preview.sessions.length} · занятых дат {preview.skipped.length}</p>
      <details><summary>Предпросмотр дат</summary>
        <ul>{preview.sessions.map(item => <li key={item.date}>{item.date} · {templates.get(item.template)?.title}</li>)}</ul>
        {preview.skipped.length > 0 && <p>Занятые даты {preview.skipped.join(', ')}</p>}
      </details>
      <div className="row workout-actions">
        <button className="btn primary" disabled={!preview.sessions.length || busy || date < today()}>Сохранить программу в календаре</button>
        <button className="btn" type="button" disabled={busy} onClick={() => setId('')}>Отмена</button>
      </div>
    </form>}
    <div className="grid workout-form-grid">
      <label className="field">Поиск цикла<input type="search" value={query} onChange={event => setQuery(event.target.value)}/></label>
      <label className="field">Опыт<select value={level} onChange={event => setLevel(event.target.value)}>
        <option value="">Любой</option>{[...new Set(trainingCycles.map(item => item.level))].map(item => <option key={item}>{item}</option>)}
      </select></label>
    </div>
    {!visible.length && <p>Подходящих программ нет.</p>}
    <div className="grid workout-program-grid">
      {visible.map(plan => <article className="workout-list-row stack" key={plan.id}>
        <h2>{plan.title}</h2>
        <p>{plan.goal} · {plan.level}</p>
        <p>{plan.slots.length} дн./нед. · {plan.weeks} нед. · {plan.minutes} мин за тренировку</p>
        <p>{plan.equipment}</p>
        <details><summary>Расписание и прогрессия</summary>
          <ul>{plan.slots.map(slot => <li key={slot.day}>{days[slot.day]} · {templates.get(slot.template)?.title}</li>)}</ul>
          <p>{plan.progression}</p>
        </details>
        <button className="btn align-start" type="button" disabled={busy} onClick={() => {
          setId(plan.id); setWeeks(plan.weeks); setMessage(''); window.scrollTo(0, 0)
        }}>Запланировать цикл</button>
      </article>)}
    </div>
  </section>
}

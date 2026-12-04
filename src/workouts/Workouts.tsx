import { useMemo, useState } from 'react'
import { deleteRecord, newId, putRecord, today, useCollection } from '../store'
import { activeSeconds, computeRecords, duration, newSet, recordLabels, sessionTotals } from './engine'
import type { PersonalRecord, RecordKind, WorkoutRow } from './engine'
import { Library, useExercises } from './Library'
import { Live, makeExercise } from './Live'
import { builtInPrograms, Programs, workoutTemplate } from './Programs'
import type { Program } from './Programs'
import './workouts.css'
import { PlateCalculator, MuscleSummary } from './ProPanels'
import { useCoach } from './Coach'
import { conservativeDraft } from './coach'

interface WorkoutsProps {
  page: string
  navigate: (page: string) => void
}

const sections = [
  ['workouts', 'Тренировки'], ['library', 'Упражнения'], ['programs', 'Программы'], ['records', 'Рекорды'],
]

export function Workouts({ page, navigate }: WorkoutsProps) {
  const [detail, setDetail] = useState('')
  const [message, setMessage] = useState('')
  const [recentRecords, setRecentRecords] = useState(0)
  const [source, setSource] = useState('')
  const [startBusy, setStartBusy] = useState(false)
  const [tools, setTools] = useState(false)
  const storedHistory=useCollection<WorkoutRow>('workouts')
  const history=useMemo(()=>[...storedHistory].sort((a,b)=>b.data.startedAt-a.data.startedAt),[storedHistory])
  const active = useCollection<WorkoutRow>('activeWorkout').find((item) => item.id === 'current')
  const programs = useCollection<Program>('programs').filter((program) => !program.archived)
  const catalog = useExercises()
  const {assessment}=useCoach()
  const selectedWorkout = history.find((row) => row.id === detail)

  async function start(title: string, program?: Program, previous?: WorkoutRow) {
    if (active) { navigate('live'); return }
    if (startBusy) return
    setStartBusy(true)
    setMessage('')
    setRecentRecords(0)
    const now = Date.now()
    try {
      if(program?.coachDraft){
        const refreshed=conservativeDraft(program,assessment,program.id)
        if(!refreshed){setMessage('Черновик тренера недоступен при текущем самочувствии или неполных записях. Проверьте сон и самочувствие.');return}
        program={...refreshed,title:program.title}
      }
      const exercises = previous ? previous.data.exercises.map((exercise) => ({
        ...exercise, id: newId(), sets: exercise.sets.map((set) => newSet(set)),
      })) : (program?.exercises ?? []).flatMap((item) => {
        const exercise = catalog.find((row) => row.id === item.exerciseId)
        return exercise ? [makeExercise(exercise, program?.coachDraft ? [] : history, item.sets, { kg: item.kg, reps: item.minReps, rest: item.rest })] : []
      })
      if (program?.exercises.length && exercises.length !== program.exercises.length) {
        setMessage('В программе есть удалённые упражнения. Замените их перед запуском.')
        return
      }
      await putRecord('activeWorkout', {
        id: 'current', date: today(new Date(now)), data: { title, startedAt: now, pausedMs: 0, exercises, note: '' },
      } satisfies WorkoutRow)
      setDetail('')
      setSource('')
      navigate('live')
    } catch {
      setMessage('Не удалось начать тренировку.')
    } finally {
      setStartBusy(false)
    }
  }

  function go(target: string) {
    setDetail('')
    setMessage('')
    setRecentRecords(0)
    navigate(target)
  }

  if (page === 'live' && active) {
    return <Live entry={active} history={history} saved={(id, records) => {
      setDetail(id)
      setMessage('Тренировка сохранена.')
      setRecentRecords(records)
      navigate('workouts')
    }} canceled={() => { setMessage('Черновик удалён.'); navigate('workouts') }} />
  }

  return (
    <div className="workout-domain stack">
      <nav className="row workout-actions" aria-label="Разделы тренировок">
        {sections.map(([key, title]) => <button key={key} type="button" className={`btn${key === page ? ' primary' : ''}`}
          aria-current={key === page ? 'page' : undefined} onClick={() => go(key)}>{title}</button>)}
      </nav>
      {message && <p className="workout-status" role="status">{message}</p>}
      {recentRecords > 0 && <p className="workout-record-toast" role="status">✦ Новые личные рекорды · {recentRecords}</p>}
      {page === 'library' ? <Library /> : page === 'programs' ? <Programs start={(title, program) => void start(title, program)} />
        : page === 'records' ? <Records history={history} /> : selectedWorkout ? <WorkoutDetails
          key={selectedWorkout.id}
          justSaved={message==='Тренировка сохранена.'}
          newRecords={recentRecords}
          row={selectedWorkout}
          close={() => { setDetail(''); setMessage(''); setRecentRecords(0) }}
          start={() => void start(selectedWorkout.data.title, undefined, selectedWorkout)}
          report={setMessage}
        /> : <>
          <section className="panel stack workout-start-panel">
            <div className="workout-start-copy"><p className="eyebrow">Дневник тренировок</p>
              <h1 className="workout-page-title">{active ? 'Тренировка в процессе' : 'Начать тренировку'}</h1>
              <p className="muted">{active ? active.data.title : 'Выберите свободную тренировку, готовую программу или свой шаблон.'}</p>
            </div>
            {active ? <button className="btn primary" onClick={() => navigate('live')}>Вернуться в LIVE</button> : <>
              <div className="row workout-actions">
                <button className="btn primary" disabled={startBusy} onClick={() => void start('Свободная тренировка')}>＋ Свободная тренировка</button>
                <button className="btn" aria-expanded={source === 'starter'} onClick={() => setSource(source === 'starter' ? '' : 'starter')}>Готовая программа</button>
                <button className="btn" aria-expanded={source === 'saved'} onClick={() => setSource(source === 'saved' ? '' : 'saved')}>Мой шаблон</button>
                {history.length > 0 && <button className="btn" disabled={startBusy}
                  onClick={() => void start(history[0].data.title, undefined, history[0])}>Повторить предыдущую</button>}
              </div>
              {(source === 'starter' || source === 'saved') && (
                <div className="workout-choice-list">
                  {(source === 'starter' ? builtInPrograms : programs).map((program) => <button className="btn" key={program.id}
                    disabled={startBusy} onClick={() => void start(program.title, program)}>{program.title}</button>)}
                  {source === 'saved' && programs.length === 0 && <button className="btn" onClick={() => go('programs')}>Создать первый шаблон</button>}
                </div>
              )}
            </>}
          </section>
          <button type="button" className="btn" onClick={() => navigate('coach')}>Тренер MAKAK · подобрать черновик</button>
          <button type="button" className="btn" aria-expanded={tools} onClick={() => setTools(!tools)}>{tools ? 'Скрыть инструменты PRO' : 'Инструменты PRO · блины и нагрузка'}</button>
          {tools && <><PlateCalculator/><MuscleSummary workouts={history.filter(row => row.date >= today(new Date(Date.now() - 6 * 86400000)) && row.date <= today()).map(row => row.data)}/><p className="muted">Нагрузка за последние 7 календарных дней.</p></>}
          <section className="panel stack">
            <div className="row workout-heading"><h2>История тренировок</h2><span className="muted">{history.length}</span></div>
            {history.length === 0 && <p className="empty">Завершённые тренировки появятся здесь.</p>}
            <div className="workout-exercise-list">
              {history.map((row) => {
                const totals = sessionTotals(row.data)
                return <button className="workout-text-button workout-list-row" key={row.id} onClick={() => setDetail(row.id)}>
                  <strong>{row.data.title || 'Тренировка'}</strong>
                  <span className="muted">{formatDate(row.date)} · {duration(activeSeconds(row.data, row.data.endedAt ?? row.data.startedAt))} · {totals.completed} подх.</span>
                </button>
              })}
            </div>
          </section>
        </>}
    </div>
  )
}

function formatDate(date: string): string {
  const stamp = new Date(`${date}T12:00:00`)
  return Number.isNaN(stamp.getTime()) ? date : stamp.toLocaleDateString('ru', { day: 'numeric', month: 'long', year: 'numeric' })
}

function WorkoutDetails({ row, close, start, report, justSaved,newRecords }: { row: WorkoutRow; close: () => void; start: () => void; report: (message: string) => void; justSaved:boolean;newRecords:number }) {
  const [title, setTitle] = useState(row.data.title)
  const [date, setDate] = useState(row.date)
  const [note, setNote] = useState(row.data.note)
  const [edit, setEdit] = useState(false)
  const [saving, setSaving] = useState(false)
  const totals = sessionTotals(row.data)
  return (
    <section className="panel stack">
      <div className="row workout-actions">
        <button className="btn" onClick={close}>← К истории</button>
        <button className="btn" onClick={start}>Повторить</button>
        <button className="btn" onClick={() => void putRecord('programs', workoutTemplate(row.data))
          .then(() => report('Тренировка сохранена как шаблон.')).catch(() => report('Не удалось сохранить шаблон.'))}>Сохранить как шаблон</button>
      </div>
      {justSaved&&<div className="live-finish-hero"><p className="eyebrow">MAKAK FIT · SESSION COMPLETE</p><h2>Тренировка завершена</h2><p>{totals.completed} из {totals.planned} подходов записано · {newRecords} новых личных рекордов</p><progress value={totals.completed} max={totals.planned||1} aria-label="Итог выполненных подходов"/><p className="muted">История сохранена на устройстве. Отдохните и оцените самочувствие.</p></div>}
      <div><p className="eyebrow">{formatDate(row.date)}</p><h1 className="workout-page-title">{row.data.title}</h1></div>
      <div className="workout-metric-grid">
        <div><strong>{duration(activeSeconds(row.data, row.data.endedAt ?? row.data.startedAt))}</strong><span>Время</span></div>
        <div><strong>{totals.completed}</strong><span>Подходы</span></div>
        <div><strong>{totals.volume.toLocaleString('ru')} кг</strong><span>Тоннаж</span></div>
      </div>
      {row.data.exercises.map((exercise) => <article className="workout-list-row" key={exercise.id}>
        <h3>{exercise.name}</h3>
        <ol>{exercise.sets.map((set) => (
          <li key={set.id}>
            {[set.kg !== undefined && `${set.kg} кг`, set.reps !== undefined && `${set.reps} повт.`,
              set.seconds !== undefined && duration(set.seconds), set.distance !== undefined && `${set.distance} км`,
              set.doneAt === undefined ? 'Не выполнен' : 'Выполнен'].filter(Boolean).join(' · ')}
          </li>
        ))}</ol>
      </article>)}
      <MuscleSummary workouts={[row.data]}/>
      {row.data.note && <p>{row.data.note}</p>}
      {edit && <form className="stack" onSubmit={(event) => {
        event.preventDefault()
        if (!title.trim()) return
        setSaving(true)
        void putRecord('workouts', { ...row, date, data: { ...row.data, title: title.trim(), note } })
          .then(() => { setEdit(false); report('Изменения сохранены.') }).catch(() => report('Не удалось сохранить изменения.'))
          .finally(() => setSaving(false))
      }}>
        <label className="field">Название <input required value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className="field">Дата <input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label className="field">Заметка <textarea maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <button className="btn primary" disabled={saving}>Сохранить изменения</button>
      </form>}
      <div className="row workout-actions">
        <button className="btn" onClick={() => setEdit(!edit)}>{edit ? 'Отмена' : 'Изменить запись'}</button>
        <button className="btn danger" onClick={() => {
          if (window.confirm('Удалить тренировку из истории?')) void deleteRecord('workouts', row.id).then(close).catch(() => report('Не удалось удалить тренировку.'))
        }}>Удалить тренировку</button>
      </div>
    </section>
  )
}

function Records({ history }: { history: WorkoutRow[] }) {
  const manual = useCollection<PersonalRecord>('manualRecords')
  const catalog = useExercises()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(false)
  const [exerciseId, setExerciseId] = useState('')
  const [kind, setKind] = useState<RecordKind>('weight')
  const [message, setMessage] = useState('')
  const records = computeRecords(history, manual).filter((record) => record.exercise.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')))
  return (
    <section className="panel stack">
      <div className="row workout-heading"><h1 className="workout-page-title">Личные рекорды</h1><button className="btn" onClick={() => setEditing(!editing)}>
        {editing ? 'Закрыть форму' : '＋ Записать рекорд'}
      </button></div>
      <p className="muted">Оценка 1ПМ рассчитывается отдельно по рабочим подходам до 10 повторений по формуле Эпли.</p>
      {editing && <form className="stack" onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const exercise = catalog.find((item) => item.id === exerciseId)
        const value = Number(form.get('value'))
        const date = String(form.get('date'))
        if (!exercise || !(value > 0) || !date) return
        const kg = form.get('kg') ? Number(form.get('kg')) : undefined
        const reps = form.get('reps') ? Number(form.get('reps')) : undefined
        void putRecord('manualRecords', { id: newId(), exerciseId, exercise: exercise.name, kind, value, date,
          kg: kind === 'weight' ? value : kg, reps: kind === 'reps' ? value : reps, source: 'manual' } satisfies PersonalRecord)
          .then(() => { setEditing(false); setMessage('Рекорд сохранён.') }).catch(() => setMessage('Не удалось сохранить рекорд.'))
      }}>
        <div className="grid workout-form-grid">
          <label className="field">Упражнение <select required value={exerciseId} onChange={(event) => setExerciseId(event.target.value)}>
            <option value="">Выберите</option>{catalog.map((exercise) => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}
          </select></label>
          <label className="field">Тип <select value={kind} onChange={(event) => setKind(event.target.value as RecordKind)}>
            {Object.entries(recordLabels).map(([id, [label]]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <label className="field">Результат, {recordLabels[kind][1]} <input required name="value" type="number" step={kind === 'reps' ? 1 : 0.001} min={kind === 'reps' ? 1 : 0.001} max={1000000} /></label>
          <label className="field">Дата <input required name="date" type="date" max={today()} defaultValue={today()} /></label>
          <label className="field">Вес подхода, кг <input name="kg" type="number" step={0.01} min={0} max={2000} /></label>
          <label className="field">Повторения в подходе <input name="reps" type="number" min={1} max={999} /></label>
        </div>
        <button className="btn primary">Сохранить рекорд</button>
      </form>}
      {message && <p role="status">{message}</p>}
      <label className="field">Фильтр по упражнению <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      {records.length === 0 && <p className="empty">Рекордов по выбранным упражнениям пока нет.</p>}
      <div className="grid workout-program-grid">
        {records.map((record) => (
          <article className="workout-fieldset stack" key={record.id}>
            <div><p className="eyebrow">{recordLabels[record.kind][0]}</p><h3>{record.exercise}</h3></div>
            <strong className="workout-record-number">{record.value.toLocaleString('ru')} <small>{recordLabels[record.kind][1]}</small></strong>
            <p className="muted">{formatDate(record.date)} · {record.source === 'manual' ? 'Введено вручную' : 'Тренировка'}</p>
            {record.source === 'manual' && <button className="btn" onClick={() => {
              if (window.confirm('Удалить записанный вручную результат?')) void deleteRecord('manualRecords', record.id).catch(() => setMessage('Не удалось удалить рекорд.'))
            }}>Удалить запись</button>}
          </article>
        ))}
      </div>
    </section>
  )
}

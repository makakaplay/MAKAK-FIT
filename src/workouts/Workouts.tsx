import { useMemo, useRef, useState } from 'react'
import { changeActiveWorkout, deleteRecord, newId, patchRecord, putRecord, today, useCollection, WorkoutConflict } from '../store'
import { activeSeconds, computeRecords, duration, newSet, recordLabels, sessionTotals, sideLabels } from './engine'
import type { PersonalRecord, RecordKind, Workout, WorkoutRow } from './engine'
import { modes } from './catalog'
import { WorkoutSummary } from './WorkoutSummary'
import { TrainingGoals } from './TrainingGoals'
import { Library, useExercises } from './Library'
import { Live, canComplete, detachedWorkoutDraft, makeExercise } from './Live'
import { offerDraftBackup } from '../backup/draftRecovery'
import { builtInPrograms, Programs, workoutTemplate } from './Programs'
import type { Program } from './Programs'
import './workouts.css'
import { PlateCalculator, MuscleSummary, StrengthCalculator, setKinds, setLabel } from './ProPanels'
import { useCoach } from './Coach'
import { TrainingAnalytics } from './TrainingAnalytics'
import { TrainingExchange } from './TrainingExchange'
import { useProfile } from '../profile'
import { conservativeDraft } from './coachRules'

interface WorkoutsProps {
  page: string
  planId?: string
  navigate: (page: string) => void
}

const sections = [
  ['workouts', 'Тренировки'], ['library', 'Упражнения'], ['programs', 'Программы'], ['records', 'Рекорды'], ['strength', 'Аналитика'], ['training-exchange', 'Обмен'],
]

export function Workouts({ page, navigate, planId }: WorkoutsProps) {
  const [detail, setDetail] = useState('')
  const [message, setMessage] = useState('')
  const [recentRecords, setRecentRecords] = useState(0)
  const [source, setSource] = useState('')
  const [startBusy, setStartBusy] = useState(false)
  const starting = useRef(false)
  const [preview, setPreview] = useState<Program | null>(null)
  const [tools, setTools] = useState(false)
  const storedHistory=useCollection<WorkoutRow>('workouts')
  const history=useMemo(()=>[...storedHistory].sort((a,b)=>b.data.startedAt-a.data.startedAt),[storedHistory])
  const active = useCollection<WorkoutRow>('activeWorkout').find((item) => item.id === 'current')
  const unsaved = !active ? detachedWorkoutDraft() : undefined
  const programs = useCollection<Program>('programs').filter((program) => !program.archived)
  const catalog = useExercises()
  const profile = useProfile()
  const weighIns = useCollection<{ id: string; date: string; weight?: number }>('bodyMeasurements')
  const plans = useCollection<{id: string; date: string; title: string; programId?: string}>('plannedWorkouts')
  const {assessment}=useCoach()
  const selectedWorkout = history.find((row) => row.id === detail)
  const selectedPlan = plans.find(plan => plan.id === planId)
  const selectedProgram = [...programs, ...builtInPrograms].find(item => item.id === selectedPlan?.programId)
  const finishedPlan = planId ? history.find(row => row.data.planId === planId) : undefined

  async function start(title: string, program?: Program, previous?: WorkoutRow, plan?: string) {
    if (active) { navigate('live'); return }
    if (starting.current) return
    starting.current = true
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
        ...exercise, id: newId(), sets: exercise.sets.map((set) => newSet({ ...set, rir: undefined, rpe: undefined, failure: undefined, note: undefined, underLoad: undefined, negatives: undefined })),
      })) : (program?.exercises ?? []).flatMap((item) => {
        const exercise = catalog.find((row) => row.id === item.exerciseId)
        return exercise ? [makeExercise(exercise, item.sets, { kg: program?.coachDraft ? undefined : item.kg, reps: item.minReps, maxReps: item.maxReps,
          rest: item.rest, note: item.note, superset: item.superset, warmupSets: item.warmupSets })] : []
      })
      if (program?.exercises.length && exercises.length !== program.exercises.length) {
        setMessage('В программе есть удалённые упражнения. Замените их перед запуском.')
        return
      }
      const date = today(new Date(now))
      const latestWeight = weighIns.filter(row => row.date <= date && (row.weight ?? 0) > 0 && (row.weight ?? 0) <= 750)
        .sort((a, b) => b.date.localeCompare(a.date))[0]?.weight
      await changeActiveWorkout(undefined, {
        id: 'current', date, data: { title, startedAt: now, pausedMs: 0, exercises, note: '',
          bodyWeight: latestWeight ?? profile?.weight, programId: program?.id ?? previous?.data.programId, planId: plan },
      } satisfies WorkoutRow)
      setDetail('')
      setSource('')
      setPreview(null)
      navigate('live')
    } catch (failure) {
      if (failure instanceof WorkoutConflict) navigate('live')
      else setMessage('Не удалось начать тренировку.')
    } finally {
      starting.current = false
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
      {unsaved && <section className="panel stack">
        <h2>Несохранённый черновик в этой вкладке</h2>
        <p>Активная запись в базе изменилась. Вы можете выгрузить доступные здесь подходы отдельным ZIP.</p>
        <button className="btn primary align-start" type="button" onClick={() => void offerDraftBackup(unsaved, catalog)
          .then(() => setMessage('Черновик готов к скачиванию.')).catch(() => setMessage('Не удалось экспортировать черновик.'))}>Экспортировать черновик ZIP</button>
      </section>}
      {recentRecords > 0 && <p className="workout-record-toast" role="status">✦ Новые личные рекорды · {recentRecords}</p>}
      {page === 'workouts' && planId && <section className="panel stack">
        <h2>{selectedPlan?.title ?? 'Тренировка в календаре'}</h2>
        <p>{selectedPlan?.date ?? 'Запись календаря недоступна.'}</p>
        {finishedPlan ? <button className="btn align-start" onClick={() => { setDetail(finishedPlan.id); navigate('workouts') }}>Открыть результат</button>
          : selectedPlan && <button className="btn primary align-start" type="button" disabled={startBusy || Boolean(selectedPlan.programId && !selectedProgram)}
            onClick={() => void start(selectedPlan.title, selectedProgram, undefined, selectedPlan.id)}>Начать по календарю</button>}
        {selectedPlan?.programId && !selectedProgram && !finishedPlan && <p className="muted">Шаблон удалён или архивирован.</p>}
        <button className="btn align-start" type="button" onClick={() => navigate(selectedPlan ? 'calendar?date=' + selectedPlan.date : 'calendar')}>В календарь</button>
      </section>}
      {page === 'library' ? <Library openWorkout={id => { setDetail(id); navigate('workouts') }} /> : page === 'programs' ? <Programs start={(title, program) => void start(title, program)} />
        : page === 'records' ? <Records history={history} /> : page === 'strength' ? <TrainingAnalytics history={history} /> : page === 'training-exchange' ? <TrainingExchange/> : selectedWorkout ? <WorkoutDetails
          key={selectedWorkout.id}
          justSaved={message==='Тренировка сохранена.'}
          newRecords={recentRecords}
          row={selectedWorkout}
          history={history}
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
              {plans.length > 0 && <details>
                <summary>Запланированные тренировки</summary>
                <div className="workout-choice-list">{[...plans].sort((a,b) => a.date.localeCompare(b.date)).slice(0, 20).map(plan => {
                  const program = [...programs, ...builtInPrograms].find(item => item.id === plan.programId)
                  return <button className="btn" key={plan.id} disabled={startBusy || Boolean(plan.programId && !program)}
                    onClick={() => navigate('workouts?plan=' + encodeURIComponent(plan.id))}>{plan.date} · {plan.title}{plan.programId && !program && ' · шаблон недоступен'}</button>
                })}</div>
              </details>}
              {(source === 'starter' || source === 'saved') && (
                <div className="workout-choice-list">
              {(source === 'starter' ? builtInPrograms : programs).map((program) => <button className="btn" key={program.id}
                    disabled={startBusy} onClick={() => setPreview(program)}>{program.title}</button>)}
                  {source === 'saved' && programs.length === 0 && <button className="btn" onClick={() => go('programs')}>Создать первый шаблон</button>}
                </div>
              )}
              {preview && <article className="workout-list-row stack">
                <h2>{preview.title}</h2>
                <ol>{preview.exercises.map((item, index) => <li key={index}>{catalog.find(exercise => exercise.id === item.exerciseId)?.name ?? 'Упражнение недоступно'} · {item.sets} подх. · {item.rest} с отдыха</li>)}</ol>
                <div className="row workout-actions"><button className="btn primary" disabled={startBusy} onClick={() => void start(preview.title, preview)}>Начать по шаблону</button><button className="btn" onClick={() => setPreview(null)}>Закрыть просмотр</button></div>
              </article>}
            </>}
          </section>
          <button type="button" className="btn" onClick={() => navigate('coach')}>Тренер MAKAK · подобрать черновик</button>
          <button type="button" className="btn" aria-expanded={tools} onClick={() => setTools(!tools)}>{tools ? 'Скрыть инструменты PRO' : 'Инструменты PRO · блины и нагрузка'}</button>
          {tools && <><PlateCalculator/><StrengthCalculator pounds={profile?.units === 'imperial'}/><MuscleSummary workouts={history.filter(row => row.date >= today(new Date(Date.now() - 6 * 86400000)) && row.date <= today()).map(row => row.data)}/><p className="muted">Нагрузка за последние 7 календарных дней.</p></>}
          <section className="panel stack">
            <div className="row workout-heading"><h2>История тренировок</h2><span className="muted">{history.length}</span></div>
            {history.length === 0 && <p className="empty">Завершённые тренировки появятся здесь.</p>}
            <div className="workout-exercise-list">
              {history.map((row) => {
                const totals = sessionTotals(row.data)
                return <button className="workout-text-button workout-list-row" key={row.id} onClick={() => setDetail(row.id)}>
                  <strong>{row.data.title || 'Тренировка'}</strong>
                  <span className="muted">{formatDate(row.date)} · {row.data.durationUnknown ? 'Время неизвестно' : duration(activeSeconds(row.data, row.data.endedAt ?? row.data.startedAt))} · {totals.completed} подх.</span>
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

function WorkoutDetails({ row, history, close, start, report, justSaved, newRecords }: { row: WorkoutRow; history: WorkoutRow[]; close: () => void; start: () => void; report: (message: string) => void; justSaved: boolean; newRecords: number }) {
  const [title, setTitle] = useState(row.data.title)
  const [date, setDate] = useState(row.date)
  const [note, setNote] = useState(row.data.note)
  const [rating, setRating] = useState(row.data.rating ?? 0)
  const [edit, setEdit] = useState(false)
  const [saving, setSaving] = useState(false)
  const [sets, setSets] = useState(row.data.exercises)
  const profile = useProfile()
  const pounds = profile?.units === 'imperial'
  const programs = useCollection<Program>('programs')
  const [templateId, setTemplateId] = useState('')
  const totals = sessionTotals(row.data)
  return (
    <section className="panel stack">
      <div className="row workout-actions">
        <button className="btn" onClick={close}>← К истории</button>
        <button className="btn" onClick={start}>Повторить</button>
        <button className="btn" onClick={() => void putRecord('programs', workoutTemplate(row.data))
          .then(() => report('Тренировка сохранена как шаблон.')).catch(() => report('Не удалось сохранить шаблон.'))}>Сохранить как шаблон</button>
      </div>
      <WorkoutSummary row={row} history={history}/>
      {justSaved&&<div className="live-finish-hero"><p className="eyebrow">MAKAK FIT · SESSION COMPLETE</p><h2>Тренировка завершена</h2><p>{totals.completed} из {totals.planned} подходов записано · {newRecords} новых личных рекордов</p><progress value={totals.completed} max={totals.planned||1} aria-label="Итог выполненных подходов"/><p className="muted">История сохранена на устройстве. Отдохните и оцените самочувствие.</p></div>}
      <div><p className="eyebrow">{formatDate(row.date)}</p><h1 className="workout-page-title">{row.data.title}</h1></div>
      <div className="workout-metric-grid">
        <div><strong>{row.data.durationUnknown ? '—' : duration(activeSeconds(row.data, row.data.endedAt ?? row.data.startedAt))}</strong><span>Время</span></div>
        <div><strong>{totals.completed}</strong><span>Подходы</span></div>
        <div><strong>{totals.volume.toLocaleString('ru')} кг</strong><span>Тоннаж</span></div>
      </div>
      {justSaved && programs.some(item => !item.archived) && <details><summary>Обновить существующий шаблон</summary>
        <label className="field">Шаблон<select value={templateId} onChange={event => setTemplateId(event.target.value)}><option value="">Выберите</option>{programs.filter(item => !item.archived).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <button className="btn" disabled={!templateId} onClick={() => {
          if (window.confirm('Заменить упражнения в выбранном шаблоне?')) void patchRecord<Program>('programs', templateId, { exercises: workoutTemplate(row.data).exercises }).then(() => report('Шаблон обновлён.')).catch(() => report('Не удалось обновить шаблон.'))
        }}>Обновить упражнения</button>
      </details>}
      {row.data.exercises.map((exercise) => <article className="workout-list-row" key={exercise.id}>
        <h3>{exercise.name}</h3>
        {exercise.note && <p>{exercise.note}</p>}{exercise.superset && <small>Группа {exercise.superset}</small>}
        <ol>{exercise.sets.map((set) => (
          <li key={set.id}>
            {[setKinds[set.kind], setLabel(set, pounds, exercise.mode), set.rir !== undefined && 'RIR ' + set.rir,
              set.rpe !== undefined && 'RPE ' + set.rpe, set.failure && 'До отказа', set.note,
              set.doneAt === undefined ? 'Не выполнен' : 'Выполнен'].filter(Boolean).join(' · ')}
          </li>
        ))}</ol>
      </article>)}
      <MuscleSummary workouts={[row.data]}/>
      {row.data.note && <p>{row.data.note}</p>}
      {edit && <form className="stack" onSubmit={(event) => {
        event.preventDefault()
        if (!title.trim()) return
        if (sets.some(exercise => exercise.sets.some(set => set.doneAt !== undefined && !canComplete(exercise, set)))) {
          report('Проверьте значения в записанных подходах.')
          return
        }
        setSaving(true)
        const data: Workout = { ...row.data, title: title.trim(), note, exercises: sets, rating: rating || undefined }
        void patchRecord<WorkoutRow>('workouts', row.id, { date, data })
          .then(() => { setEdit(false); report('Изменения сохранены.') }).catch(() => report('Не удалось сохранить изменения.'))
          .finally(() => setSaving(false))
      }}>
        <label className="field">Название <input required value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className="field">Дата <input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label className="field">Заметка <textarea maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <label className="field">Оценка тренировки<select value={rating} onChange={event => setRating(Number(event.target.value))}>
          <option value={0}>Без оценки</option>{[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value} / 5</option>)}
        </select></label>
        <details><summary>Изменить записанные подходы</summary>
          {sets.map((exercise, index) => <fieldset className="workout-fieldset stack" key={exercise.id}>
            <legend>{exercise.name}</legend>
            {exercise.sets.map((set, setIndex) => set.doneAt !== undefined && <div className="grid workout-form-grid" key={set.id}>
              {([['kg','Вес или помощь, кг', .001, 2000], ['reps','Повторения',1,999], ['seconds','Время, с',1,86400], ['distance','Дистанция, км',.001,1000]] as const).filter(([field]) =>
                field === 'kg' ? ['weight','assisted'].includes(exercise.mode) : field === 'reps' ? ['weight','assisted','body'].includes(exercise.mode)
                  : field === 'seconds' ? ['time','distance'].includes(exercise.mode) : exercise.mode === 'distance'
              ).map(([field,label,step,max]) => <label className="field" key={field}>{setIndex + 1}. {label}<input type="number" step={step === 1 ? 1 : 'any'} min={step === 1 ? 1 : 0} max={max} value={set[field] ?? ''}
                required={exercise.mode !== 'distance'} onChange={event => {
                  const value = event.target.value === '' ? undefined : event.target.valueAsNumber
                  setSets(current => current.map((item, position) => position === index ? { ...item, sets: item.sets.map((target, n) => n === setIndex ? { ...target, [field]: value } : target) } : item))
                }}/></label>)}
            </div>)}
          </fieldset>)}
        </details>
        <button className="btn primary" disabled={saving}>Сохранить изменения</button>
      </form>}
      <div className="row workout-actions">
        <button className="btn" onClick={() => { setSets(row.data.exercises); setEdit(!edit) }}>{edit ? 'Отмена' : 'Изменить запись'}</button>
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
      <TrainingGoals history={history}/>
      {editing && <form className="stack" onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const exercise = catalog.find((item) => item.id === exerciseId)
        const value = Number(form.get('value'))
        const date = String(form.get('date'))
        if (!exercise || !(value > 0) || !date) return
        const kg = form.get('kg') ? Number(form.get('kg')) : undefined
        const reps = form.get('reps') ? Number(form.get('reps')) : undefined
        void putRecord('manualRecords', { id: newId(), exerciseId, exercise: exercise.name, kind, value, date, mode: exercise.mode,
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
            {record.mode && <small>{modes[record.mode]}{record.side && record.side !== 'both' && ' · ' + sideLabels[record.side]}</small>}
            {record.source === 'manual' && <button className="btn" onClick={() => {
              if (window.confirm('Удалить записанный вручную результат?')) void deleteRecord('manualRecords', record.id).catch(() => setMessage('Не удалось удалить рекорд.'))
            }}>Удалить запись</button>}
          </article>
        ))}
      </div>
    </section>
  )
}

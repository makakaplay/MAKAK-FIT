import { useEffect, useMemo, useRef, useState } from 'react'
import { deleteRecord, newId, putRecord, useCollection, writeRecords } from '../store'
import { useCoach } from './Coach'
import type { Exercise } from './catalog'
import { activeSeconds, computeRecords, duration, newSet, restSeconds, sessionTotals } from './engine'
import type { RestTimer, SetKind, Workout, WorkoutExercise, WorkoutRow, WorkoutSet } from './engine'
import { Library } from './Library'
import { useSettings } from '../profile'
import { previousSets, matchingSet, copyLoad, estimatedMax } from './pro'
import { PlateCalculator, setLabel } from './ProPanels'
import { useExercises } from './Library'
import { ExerciseMotion } from './ExerciseMotion'
import { hasDemo } from './motion'
import { restFraction } from '../uiMotion'
import { restSound } from '../premium'
import { editRest,nextExercise,previousIndex,speakRestEnd,toggleRest } from './liveExperience'

interface LiveProps {
  entry: WorkoutRow
  history: WorkoutRow[]
  saved: (id: string, records: number) => void
  canceled: () => void
}

type Numeric = 'kg' | 'reps' | 'seconds' | 'distance' | 'rir' | 'rpe'
type PendingWorkout = { stamp: number; data: Workout; done: Promise<void>; failed: boolean }
let pendingWorkout: PendingWorkout | undefined
const limits: Record<Numeric, [number, number, number]> = {
  kg: [0, 2000, 0.01], reps: [0, 999, 1], seconds: [0, 86400, 1], distance: [0, 1000, 0.001],
  rir: [0, 20, 1], rpe: [1, 10, 0.5],
}

function SetNumber({ label, field, set, change }: {
  label: string
  field: Numeric
  set: WorkoutSet
  change: (values: Partial<WorkoutSet>) => void
}) {
  const [min, max, step] = limits[field]
  return <label className="field">{label}
    <input type="number" inputMode={step < 1 ? 'decimal' : 'numeric'} value={set[field] ?? ''}
      min={min} max={max} step={step} onChange={(event) => {
        if (!event.target.value) { change({ [field]: undefined }); return }
        const value = event.target.valueAsNumber
        if (Number.isFinite(value) && value >= 0 && value <= max) change({ [field]: value })
      }} />
  </label>
}

export function makeExercise(exercise: Exercise, history: WorkoutRow[], count = 1, target?: { kg?: number; reps?: number; rest?: number }): WorkoutExercise {
  const previous = previousSets(history, exercise.id)
  return {
    id: newId(), exerciseId: exercise.id, name: exercise.name, muscle: exercise.muscle, mode: exercise.mode,
    rest: target?.rest ?? 90,
    sets: Array.from({ length: count }, (_, index) => {
      const load = copyLoad(matchingSet(previous, 'work', index))
      return newSet({ ...load, kg: target?.kg ?? load.kg, reps: target?.reps ?? load.reps })
    }),
  }
}

function canComplete(exercise: WorkoutExercise, set: WorkoutSet): boolean {
  const field = (name: Numeric) => {
    const value = set[name]
    const [min, max, step] = limits[name]
    return value !== undefined && Number.isFinite(value) && value >= min && value <= max
      && (step !== 1 || Number.isInteger(value))
  }
  const extrasValid = (set.rir === undefined || field('rir')) && (set.rpe === undefined || field('rpe'))
  if (!extrasValid) return false
  if (exercise.mode === 'time') return field('seconds') && (set.seconds ?? 0) > 0
  if (exercise.mode === 'distance') return (field('seconds') && (set.seconds ?? 0) > 0) || (field('distance') && (set.distance ?? 0) > 0)
  return field('reps') && (set.reps ?? 0) > 0 && (exercise.mode !== 'weight' || field('kg'))
}

function numericValue(raw: string, maximum: number) {
  return Math.min(maximum, Math.max(0, Math.floor(Number(raw) || 0)))
}

export function Live({ entry, history, saved, canceled }: LiveProps) {
  const pending = pendingWorkout?.stamp === entry.data.startedAt ? pendingWorkout : undefined
  const [workout, setWorkout] = useState(pending?.data ?? entry.data)
  const latest = useRef(pending?.data ?? entry.data)
  const undo = useRef<Workout[]>([])
  const finalizing = useRef(false)
  const audio = useRef<AudioContext | null>(null)
  const signaled = useRef<number | undefined>(undefined)
  const [picker, setPicker] = useState<string | false>(false)
  const [now, setNow] = useState(Date.now)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const designSettings = useSettings()
  const catalog = useExercises()
  const [calculator, setCalculator] = useState<number | null>(null)
  const [motionExercise,setMotionExercise] = useState<string|null>(null)
  const [weightStep, setWeightStep] = useState(2.5)
  const [focus,setFocus]=useState(false)
  const [focusedId,setFocusedId]=useState('')
  const [customRest,setCustomRest]=useState('90')
  const [voiceMessage,setVoiceMessage]=useState('')
  const previousByExercise=useMemo(()=>previousIndex(history),[history])
  const [saveStatus, setSaveStatus] = useState<'saving' | 'saved' | 'failed'>(pending?.failed ? 'failed' : pending ? 'saving' : 'saved')
  const { assessment: recovery } = useCoach()
  const manual = useCollection<import('./engine').PersonalRecord>('manualRecords')
  const preferences = useCollection<{id: string; sound?: boolean; vibrate?: boolean; voice?:boolean}>('workoutPreferences').find((row) => row.id === 'rest')
  const left = restSeconds(workout.rest, now)
  const summary = useMemo(()=>sessionTotals(workout),[workout])
  const activeRestEnd = workout.rest?.endsAt
  const currentId=workout.exercises.some(e=>e.id===focusedId)?focusedId:nextExercise(workout)
  const currentExercise=workout.exercises.find(e=>e.id===currentId)
  const visibleExercises=focus?workout.exercises.filter(e=>e.id===currentId):workout.exercises
  const voiceAvailable=typeof window!=='undefined'&&'speechSynthesis' in window
  function goToExercise(id:string|undefined){
    if(!id)return;
    setFocusedId(id);setMotionExercise(null);
    if(!focus)document.getElementById('live-exercise-'+id)?.scrollIntoView({block:'start'});
  }

  useEffect(() => {
    const syncClock = () => setNow(Date.now())
    const warn = (event: BeforeUnloadEvent) => {
      if (pendingWorkout?.stamp !== entry.data.startedAt) return
      event.preventDefault()
      event.returnValue = ''
    }
    const interval = window.setInterval(syncClock, 250)
    window.addEventListener('pageshow', syncClock)
    document.addEventListener('visibilitychange', syncClock)
    window.addEventListener('beforeunload', warn)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('pageshow', syncClock)
      document.removeEventListener('visibilitychange', syncClock)
      window.removeEventListener('beforeunload', warn)
      if (audio.current) void audio.current.close().catch(() => undefined)
    }
  }, [entry.data.startedAt])

  useEffect(() => {
    const outstanding = pendingWorkout
    if (!outstanding || outstanding.stamp !== entry.data.startedAt) return
    let mounted = true
    void outstanding.done.then(() => {
      if (mounted && (!pendingWorkout || pendingWorkout === outstanding)) {
        setSaveStatus(outstanding.failed ? 'failed' : 'saved')
      }
    })
    return () => { mounted = false }
  }, [entry.data.startedAt])

  useEffect(() => {
    if (left !== 0 || !activeRestEnd || signaled.current === activeRestEnd || Date.now() - activeRestEnd > 2000) return
    signaled.current = activeRestEnd
    let spoken=false
    if(preferences?.voice&&!document.hidden) {
      try { spoken=speakRestEnd(); } catch { /* use the existing optional signal */ }
      if(!spoken)setVoiceMessage('Локальный русский голос недоступен. Используйте звук или вибрацию.')
    }
    if (!spoken && preferences?.sound && audio.current?.state === 'running') {
      const context = audio.current
      const tone = context.createOscillator()
      const gain = context.createGain()
      const preset=restSound(designSettings.restSound)
      const start=context.currentTime
      tone.frequency.value=preset.frequency
      gain.gain.setValueAtTime(.001,start)
      gain.gain.linearRampToValueAtTime(.09,start+.025)
      gain.gain.exponentialRampToValueAtTime(.001,start+preset.seconds)
      tone.connect(gain).connect(context.destination)
      tone.start()
      tone.stop(start+preset.seconds)
      tone.onended=()=>{tone.disconnect();gain.disconnect()}
    }
    if (preferences?.vibrate) navigator.vibrate?.([100, 50, 100])
  }, [left, activeRestEnd, preferences?.sound, preferences?.vibrate,preferences?.voice,designSettings.restSound])

  function prepareSound() {
    if (!preferences?.sound || !window.AudioContext) return
    audio.current ??= new AudioContext()
    void audio.current.resume().catch(() => undefined)
  }

  function commit(change: (data: Workout) => Workout, remember = false) {
    if (finalizing.current) return
    const before = latest.current
    const next = change(before)
    if (remember) undo.current = [...undo.current.slice(-9), before]
    latest.current = next
    setWorkout(next)
    setNow(Date.now())
    setError('')
    const queued = pendingWorkout?.stamp === entry.data.startedAt ? pendingWorkout.done : Promise.resolve()
    setSaveStatus('saving')
    const current: PendingWorkout = { stamp: entry.data.startedAt, data: next, failed: false, done: Promise.resolve() }
    current.done = queued.then(() => putRecord('activeWorkout', { ...entry, data: next })).then(() => {
      if (pendingWorkout === current) {
        pendingWorkout = undefined
        setSaveStatus('saved')
      }
    }).catch(() => {
      current.failed = true
      // Retain the latest draft in memory on a write failure, including when
      // navigating out of LIVE and returning; never claim it was saved.
      if (pendingWorkout === current) setSaveStatus('failed')
    })
    pendingWorkout = current
  }

  function modifyExercise(id: string, update: (exercise: WorkoutExercise) => WorkoutExercise, remember = false) {
    commit((data) => ({ ...data, exercises: data.exercises.map((exercise) => exercise.id === id ? update(exercise) : exercise) }), remember)
  }

  function setValues(exerciseId: string, setId: string, values: Partial<WorkoutSet>) {
    modifyExercise(exerciseId, (exercise) => ({
      ...exercise, sets: exercise.sets.map((set) => set.id === setId ? { ...set, ...values } : set),
    }))
  }

  function toggleSet(exercise: WorkoutExercise, set: WorkoutSet) {
    if (!set.doneAt && !canComplete(exercise, set)) {
      setError('Заполните допустимый вес и число повторений либо продолжительность и дистанцию для этого упражнения.')
      return
    }
    const stamp = Date.now()
    prepareSound()
    if (set.doneAt === undefined && designSettings.haptics) navigator.vibrate?.(25)
    commit((data) => {
      const position = exercise.sets.findIndex((entry) => entry.id === set.id)
      const group = exercise.superset?.trim()
      const remainingInGroup = group && data.exercises.some((item) => item.id !== exercise.id
        && item.superset?.trim() === group && item.sets[position] && item.sets[position].doneAt === undefined)
      return {
        ...data,
        rest: set.doneAt === undefined && exercise.rest > 0 && !remainingInGroup
          ? { total: exercise.rest, endsAt: stamp + exercise.rest * 1000 } : data.rest,
        exercises: data.exercises.map((item) => item.id === exercise.id ? ({
          ...item, sets: item.sets.map((row) => row.id === set.id ? { ...row, doneAt: row.doneAt === undefined ? stamp : undefined } : row),
        }) : item),
      }
    }, true)
  }

  function moveExercise(index: number, offset: number) {
    commit((data) => {
      const exercises = [...data.exercises]
      const [item] = exercises.splice(index, 1)
      exercises.splice(index + offset, 0, item)
      return { ...data, exercises }
    }, true)
  }

  function changeRest(rest: RestTimer | undefined) {
    commit((data) => ({ ...data, rest }))
  }

  function beginRest(seconds: number) {
    prepareSound()
    changeRest({ total: seconds, endsAt: Date.now() + seconds * 1000 })
  }

  async function finish() {
    if (finalizing.current) return
    const data = latest.current
    if (!data.exercises.some((exercise) => exercise.sets.some((set) => set.doneAt !== undefined))) {
      setError('Отметьте хотя бы один выполненный подход.')
      return
    }
    if (data.exercises.some((exercise) => exercise.sets.some((set) => set.doneAt !== undefined && !canComplete(exercise, set)))) {
      setError('Проверьте значения в завершённых подходах.')
      return
    }
    if (summary.planned > summary.completed && !window.confirm('Завершить тренировку и оставить невыполненные подходы в истории?')) return
    finalizing.current = true
    setBusy(true)
    try {
      await pendingWorkout?.done
      const now = Date.now()
      const completed: WorkoutRow = {
        id: newId(), date: entry.date,
        data: { ...data, title: data.title.trim() || 'Тренировка', endedAt: now, rest: undefined, pausedAt: undefined, pausedMs: data.pausedMs + (data.pausedAt ? now - data.pausedAt : 0) },
      }
      await writeRecords([{ collection: 'workouts', row: completed }], [{ collection: 'activeWorkout', id: entry.id }])
      if (pendingWorkout?.stamp === entry.data.startedAt) pendingWorkout = undefined
      const records = computeRecords([...history, completed], manual).filter((record) => record.workoutId === completed.id).length
      saved(completed.id, records)
    } catch {
      setError('Не удалось завершить тренировку. Попробуйте ещё раз.')
      finalizing.current = false
      setBusy(false)
    }
  }

  async function cancel() {
    if (finalizing.current) return
    if (!window.confirm('Отменить активную тренировку и удалить её черновик?')) return
    finalizing.current = true
    setBusy(true)
    try {
      await pendingWorkout?.done
      await deleteRecord('activeWorkout', entry.id)
      if (pendingWorkout?.stamp === entry.data.startedAt) pendingWorkout = undefined
      canceled()
    } catch {
      setError('Не удалось удалить черновик.')
      finalizing.current = false
      setBusy(false)
    }
  }

  if (picker !== false) return <Library close={() => setPicker(false)} choose={(exercise) => {
    const next = makeExercise(exercise, history)
    if (picker === 'add') {
      commit((data) => ({ ...data, exercises: [...data.exercises, next] }), true)
      setFocusedId(next.id)
    } else {
      modifyExercise(picker, (previous) => ({ ...next, id: previous.id, superset: previous.superset }), true)
      setFocusedId(picker)
    }
    setPicker(false)
  }} />

  return (
    <section className={'stack workout-live' + (designSettings.compactLive ? ' live-compact' : '')+(focus?' live-focus':'')}>
      {focus&&<div className="live-focus-header"><div><p className="eyebrow">FOCUS · LIVE</p><strong>{duration(activeSeconds(workout,now))} · {summary.completed}/{summary.planned}</strong></div><button type="button" className="btn" onClick={()=>setFocus(false)}>Выйти из фокуса</button></div>}
      <div className="panel stack workout-live-banner">
        <div className="row workout-heading">
          <div><h1 className="eyebrow"><span className="workout-live-dot" /> LIVE-ТРЕНИРОВКА</h1>
            <label className="field workout-title-field">Название <input maxLength={100} value={workout.title}
              onChange={(event) => commit((data) => ({ ...data, title: event.target.value }))} /></label>
          </div>
          <div className="workout-clock" aria-label="Продолжительность тренировки">{duration(activeSeconds(workout, now))}</div>
        </div>
        <div className="workout-metric-grid">
          <div><strong>{summary.completed} / {summary.planned}</strong><span>Подходы</span></div>
          <div><strong>{summary.volume.toLocaleString('ru')} кг</strong><span>Тоннаж</span></div>
          <div><strong>{summary.reps}</strong><span>Повторения</span></div>
        </div>
        <p className={'live-save-state ' + saveStatus} role="status"><span aria-hidden="true"/>{saveStatus === 'saved' ? 'Черновик сохранён на устройстве' : saveStatus === 'saving' ? 'Сохранение…' : 'Черновик НЕ сохранён. Не закрывайте приложение; нажмите «Сохранить сейчас».'}</p>
        <progress value={summary.completed} max={summary.planned || 1} aria-label="Прогресс подходов" />
        <div className="row workout-actions">
          <button className="btn" disabled={busy} onClick={() => commit((data) => {
            const timestamp = Date.now()
            return data.pausedAt
              ? { ...data, pausedAt: undefined, pausedMs: data.pausedMs + timestamp - data.pausedAt }
              : { ...data, pausedAt: timestamp }
          })}>{workout.pausedAt ? 'Продолжить' : 'Пауза'}</button>
          <button className="btn" disabled={busy || !undo.current.length} onClick={() => {
            const previous = undo.current.pop()
            if (previous) commit(() => previous)
          }}>Отменить последнее действие</button>
          <button className="btn" disabled={busy} onClick={() => commit((data) => data)}>Сохранить сейчас</button>
          {!focus&&<button type="button" className="btn primary" onClick={()=>{setFocus(true);setFocusedId(nextExercise(workout)??'');window.scrollTo(0,0)}}>Режим фокуса</button>}
          <button type="button" className="btn" aria-pressed={!!designSettings.compactLive} onClick={() => void putRecord('settings', { ...designSettings, compactLive: !designSettings.compactLive }).catch(() => setError('Не удалось сохранить вид тренировки.'))}>{designSettings.compactLive ? 'Обычный вид' : 'Компактный вид'}</button>
        </div>
      </div>
      <div className="panel stack">
        <div className="row workout-heading">
          <div><h2>Отдых</h2><p className="muted">{activeRestEnd && left === 0 ? 'Интервал завершён' : workout.rest?.remaining ? 'На паузе' : 'Между подходами'}</p></div>
          <div className="workout-rest-readout" aria-label="Осталось времени отдыха">{duration(left)}</div>
        </div>
        {workout.rest && <div className="rest-track" aria-hidden="true"><span style={{ transform: 'scaleX('+restFraction(workout.rest.total,workout.rest.endsAt,workout.rest.remaining,now)+')' }}/></div>}
        <div className="row workout-actions">
          {[30, 60, 90, 120].map((seconds) => <button className="btn" key={seconds} onClick={() => beginRest(seconds)}>{seconds} с</button>)}
          <button className="btn" disabled={!left} onClick={() => {
            prepareSound()
            changeRest(toggleRest(latest.current.rest,Date.now()))
          }}>{workout.rest?.remaining ? 'Продолжить отдых' : 'Пауза отдыха'}</button>
          <button className="btn" onClick={() => changeRest(undefined)} disabled={!workout.rest}>Сбросить</button>
          {[-15,15].map(delta=><button type="button" className="btn" key={delta} disabled={!workout.rest} onClick={()=>changeRest(editRest(latest.current.rest,delta,Date.now()))}>{delta>0?'+15':'−15'} с</button>)}
        </div>
        <div className="row live-custom-rest"><label className="field">Свой отдых, с<input type="number" inputMode="numeric" min={5} max={900} step={1} value={customRest} onChange={e=>setCustomRest(e.target.value)}/></label><button className="btn" type="button" disabled={!Number.isInteger(Number(customRest))||Number(customRest)<5||Number(customRest)>900} onClick={()=>beginRest(Number(customRest))}>Запустить свой таймер</button></div>
        <div className="row workout-actions">
          <label className="row"><input type="checkbox" checked={Boolean(preferences?.sound)} onChange={(event) => {
            if (event.target.checked && window.AudioContext) {
              audio.current ??= new AudioContext()
              void audio.current.resume().catch(() => undefined)
            }
            void putRecord('workoutPreferences', { ...preferences, id: 'rest', sound: event.target.checked }).catch(() => setError('Не удалось сохранить настройки звука.'))
          }} />Звук</label>
          <label className="row"><input type="checkbox" checked={Boolean(preferences?.vibrate)} onChange={(event) =>
            void putRecord('workoutPreferences', { ...preferences, id: 'rest', vibrate: event.target.checked }).catch(() => setError('Не удалось сохранить настройки вибрации.'))} />Вибрация</label>
          {voiceAvailable&&<label className="row"><input type="checkbox" checked={Boolean(preferences?.voice)} onChange={event=>{
            setVoiceMessage('');
            void putRecord('workoutPreferences',{...preferences,id:'rest',voice:event.target.checked}).catch(()=>setError('Не удалось сохранить настройки голоса.'));
          }}/>Голос</label>}
          {voiceAvailable&&preferences?.voice&&<button className="btn" type="button" onClick={()=>{try{setVoiceMessage(speakRestEnd()?'Проверка локального голоса':'Нет установленного локального русского голоса.')}catch{setVoiceMessage('Не удалось воспроизвести голос.')}}}>Проверить голос</button>}
        </div>
        {voiceMessage&&<p className="muted" role="status">{voiceMessage}</p>}
        {preferences?.voice&&<small className="muted">Голос работает только при доступном локальном русском голосе и открытой тренировке.</small>}
      </div>
      <details className={'panel workout-live-advice coach-status coach-' + recovery.level} open={recovery.level === 'stop' || recovery.level === 'rest'}>
        <summary>{recovery.label}</summary>
        <p>{recovery.advice}</p>
        {recovery.factors.length > 0 && <ul>{recovery.factors.map((factor) => <li key={factor}>{factor}</li>)}</ul>}
        {recovery.missing.length > 0 && <p className="muted">Не хватает: {recovery.missing.join('; ')}</p>}
      </details>
      {calculator !== null && <div className="stack"><PlateCalculator key={calculator} initial={calculator}/><button type="button" className="btn" onClick={() => setCalculator(null)}>Закрыть калькулятор</button></div>}
      <div className="panel row between"><span>Шаг изменения веса</span><div className="pill-list">{[0.5, 1, 2.5, 5].map(step => <button type="button" className={'chip' + (step === weightStep ? ' selected' : '')} aria-pressed={step === weightStep} key={step} onClick={() => setWeightStep(step)}>{step.toLocaleString('ru')} кг</button>)}</div></div>
      {workout.exercises.length>0&&<div className="panel stack live-exercise-nav">
        <label className="field">{focus?'Текущее упражнение':'Перейти к упражнению'}<select value={currentId??''} onChange={event=>goToExercise(event.target.value)}>{workout.exercises.map((e,i)=><option key={e.id} value={e.id}>{i+1}. {e.name} · {e.sets.filter(s=>s.doneAt!==undefined).length}/{e.sets.length}</option>)}</select></label>
        <div className="row"><button className="btn" type="button" onClick={()=>goToExercise(nextExercise(workout,currentId))}>Следующее незавершённое</button>{currentExercise&&<span className="muted">Упражнение {workout.exercises.findIndex(e=>e.id===currentId)+1} из {workout.exercises.length}</span>}</div>
      </div>}
      {visibleExercises.map((exercise) => {
        const index=workout.exercises.findIndex(item=>item.id===exercise.id)
        return <article className="panel stack live-exercise-card" id={'live-exercise-'+exercise.id} key={exercise.id}>
          <div className="row workout-heading">
            <div><p className="eyebrow">{exercise.muscle}</p><h2>{exercise.name}</h2>{exercise.superset?.trim() && <span className="pro-group">Суперсет {exercise.superset.trim()}</span>}</div>
            <div className="row workout-actions">
              <button className="btn" disabled={index === 0 || busy} aria-label="Переместить упражнение вверх" onClick={() => moveExercise(index, -1)}>↑</button>
              <button className="btn" disabled={index === workout.exercises.length - 1 || busy} aria-label="Переместить упражнение вниз" onClick={() => moveExercise(index, 1)}>↓</button>
              <button className="btn" disabled={busy} onClick={() => {
                if (!exercise.sets.some((set) => set.doneAt !== undefined) || window.confirm('Заменить упражнение и удалить его подходы?')) setPicker(exercise.id)
              }}>Заменить</button>
            </div>
          </div>
          {hasDemo(exercise.exerciseId) && <><button type="button" className="btn align-start" aria-expanded={motionExercise===exercise.id} onClick={()=>setMotionExercise(old=>old===exercise.id?null:exercise.id)}>{motionExercise===exercise.id?'Скрыть технику':'Показать технику'}</button>{motionExercise===exercise.id && <ExerciseMotion key={exercise.exerciseId} exerciseId={exercise.exerciseId}/>}</>}
          <div className="grid workout-form-grid">
            <label className="field">Автоотдых, с <input type="number" min={0} max={900} step={1} value={exercise.rest}
              onChange={(event) => modifyExercise(exercise.id, (item) => ({ ...item, rest: numericValue(event.target.value, 900) }))} /></label>
            <label className="field">Группа суперсета <input maxLength={30} value={exercise.superset ?? ''} placeholder="Например, A"
              onChange={(event) => modifyExercise(exercise.id, (item) => ({ ...item, superset: event.target.value }))} /></label>
          </div>
          {exercise.sets.map((set, setIndex) => {
            const change = (values: Partial<WorkoutSet>) => setValues(exercise.id, set.id, values)
            const done = set.doneAt !== undefined
            const previous = matchingSet(previousByExercise.get(exercise.exerciseId)??[], set.kind, exercise.sets.slice(0, setIndex).filter(item => item.kind === set.kind).length)
            const max = exercise.mode === 'weight' && done && set.kind !== 'warmup' ? estimatedMax(set.kg, set.reps) : undefined
            const barbell = catalog.find(item => item.id === exercise.exerciseId)?.equipment === 'Штанга'
            return (
              <fieldset key={set.id} className={`workout-fieldset workout-set stack${done ? ' workout-set-done' : ''}`}>
                <legend>Подход {setIndex + 1}{done ? ' · Выполнен' : ''}</legend>
                {previous && <div className="row between previous-set"><span>Прошлый: <strong>{setLabel(previous) || '—'}</strong></span>{!done && <button className="btn subtle" type="button" onClick={() => change(copyLoad(previous))}>Повторить</button>}</div>}
                {max !== undefined && <p className="muted">Оценка 1ПМ: {max.toLocaleString('ru')} кг</p>}
                <div className="grid workout-form-grid">
                  {(exercise.mode === 'weight' || exercise.mode === 'body') && <>
                    {exercise.mode === 'weight' && <SetNumber label="Вес, кг" field="kg" set={set} change={change} />}
                    <SetNumber label="Повторения" field="reps" set={set} change={change} />
                  </>}
                  {(exercise.mode === 'time' || exercise.mode === 'distance') && <SetNumber label="Время, с" field="seconds" set={set} change={change} />}
                  {exercise.mode === 'distance' && <SetNumber label="Дистанция, км" field="distance" set={set} change={change} />}
                  <label className="field">Тип <select value={set.kind} onChange={(event) => change({ kind: event.target.value as SetKind })}>
                    <option value="work">Рабочий</option><option value="warmup">Разминка</option><option value="drop">Дроп-сет</option>
                  </select></label>
                  <button className={`btn workout-complete ${done ? '' : 'primary'}`} disabled={busy || Boolean(workout.pausedAt)}
                    onClick={() => toggleSet(exercise, set)}>{done ? 'Снять отметку' : '✓ Выполнен'}</button>
                </div>
                {exercise.mode === 'weight' && <div className="row workout-actions">
                  {[-weightStep, weightStep].map((delta) => <button className="btn" key={delta}
                    onClick={() => change({ kg: Math.round(Math.min(2000, Math.max(0, (set.kg ?? 0) + delta)) * 100) / 100 })}>
                    {delta > 0 ? '+' : '−'}{Math.abs(delta).toLocaleString('ru')} кг
                  </button>)}
                  {barbell && <button type="button" className="btn" onClick={() => setCalculator(set.kg ?? 60)}>Блины</button>}
                  {done && <time className="muted" dateTime={new Date(set.doneAt ?? 0).toISOString()}>
                    {new Date(set.doneAt ?? 0).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}
                  </time>}
                </div>}
                {(exercise.mode === 'weight' || exercise.mode === 'body') && !done && <div className="row workout-actions">
                  {[-1, 1].map(delta => <button className="btn" type="button" key={delta} onClick={() => change({ reps: Math.min(999, Math.max(0, (set.reps ?? 0) + delta)) })}>{delta > 0 ? '+1' : '−1'} повт.</button>)}
                </div>}
                <details>
                  <summary>RIR, RPE, сторона и заметка</summary>
                  <div className="grid workout-form-grid">
                    <SetNumber label="RIR" field="rir" set={set} change={change} />
                    <SetNumber label="RPE" field="rpe" set={set} change={change} />
                    <label className="field">Сторона <select value={set.side ?? 'both'}
                      onChange={(event) => change({ side: event.target.value as WorkoutSet['side'] })}>
                      <option value="both">Обе</option><option value="left">Левая</option><option value="right">Правая</option>
                    </select></label>
                    <label className="field">Заметка <input maxLength={1000} value={set.note ?? ''}
                      onChange={(event) => change({ note: event.target.value })} /></label>
                  </div>
                  <button className="btn" onClick={() => modifyExercise(exercise.id, (item) => ({ ...item, sets: item.sets.filter((entry) => entry.id !== set.id) }), true)}>Удалить подход</button>
                </details>
              </fieldset>
            )
          })}
          <div className="row workout-actions">
            <button className="btn" onClick={() => modifyExercise(exercise.id, (item) => ({ ...item, sets: [...item.sets, newSet()] }), true)}>＋ Подход</button>
            <button className="btn" disabled={!exercise.sets.length} onClick={() => modifyExercise(exercise.id, (item) => ({
              ...item, sets: [...item.sets, newSet(item.sets.at(-1))],
            }), true)}>Копировать подход</button>
            {exercise.mode === 'weight' && <button className="btn" type="button" onClick={() => modifyExercise(exercise.id, item => ({ ...item, sets: [...item.sets, newSet({ kind: 'drop' })] }), true)}>＋ Дроп-сет</button>}
            <button className="btn" onClick={() => commit((data) => ({ ...data, exercises: data.exercises.filter((item) => item.id !== exercise.id) }), true)}>Удалить упражнение</button>
          </div>
        </article>
      })}
      <div className="panel stack">
        {!workout.exercises.length && <p className="muted">Добавьте упражнение, чтобы записать первый подход.</p>}
        <button className="btn primary" disabled={busy} onClick={() => setPicker('add')}>＋ Добавить упражнение</button>
        <label className="field">Заметка о тренировке <textarea value={workout.note} maxLength={2000}
          onChange={(event) => commit((data) => ({ ...data, note: event.target.value }))} /></label>
        {error && !focus && <p role="alert">{error}</p>}
        <div className="row workout-actions">
          <button className="btn primary" disabled={busy} onClick={() => void finish()}>Завершить тренировку</button>
          <button className="btn danger" disabled={busy} onClick={() => void cancel()}>Отменить тренировку</button>
        </div>
      </div>
      {focus&&<div className="live-focus-dock">
        <div><small>{workout.rest&&left>0?'Отдых':'Подходы'}</small><strong>{workout.rest&&left>0?duration(left):summary.completed+'/'+summary.planned}</strong></div>
        <button className="btn" type="button" onClick={()=>setPicker('add')} disabled={busy}>＋ Упражнение</button>
        <button className="btn primary" type="button" disabled={busy||!!workout.pausedAt||!currentExercise?.sets.some(s=>s.doneAt===undefined)} onClick={()=>{
          const next=currentExercise?.sets.find(s=>s.doneAt===undefined);
          if(next&&currentExercise)toggleSet(currentExercise,next);
        }}>✓ След. подход</button>
        {error&&<p role="alert" className="live-dock-error">{error}</p>}
      </div>}
    </section>
  )
}

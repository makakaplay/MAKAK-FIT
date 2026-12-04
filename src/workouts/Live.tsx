import { useEffect, useMemo, useRef, useState } from 'react'
import { changeActiveWorkout, newId, patchRecord, useCollection, WorkoutConflict } from '../store'
import { offerDraftBackup } from '../backup/draftRecovery'
import { useCoach } from './Coach'
import type { Exercise } from './catalog'
import { activeSeconds, computeRecords, duration, newSet, restSeconds, sessionTotals } from './engine'
import type { RestTimer, SetKind, Workout, WorkoutExercise, WorkoutRow, WorkoutSet } from './engine'
import { Library } from './Library'
import { updateSettings, useProfile, useSettings } from '../profile'
import { copyLoad } from './pro'
import { PlateCalculator, setLabel } from './ProPanels'
import { useExercises } from './Library'
import { ExerciseMotion } from './ExerciseMotion'
import { hasStudioMotion } from './studio/routines'
import { previewStyle } from './studio/visuals'
import { restFraction } from '../uiMotion'
import { restSound } from '../premium'
import { displayWeight, editRest, kilograms, nextExercise, previousComparables, speakRestEnd, toggleRest } from './liveExperience'

interface LiveProps {
  entry: WorkoutRow
  history: WorkoutRow[]
  saved: (id: string, records: number) => void
  canceled: () => void
}

type Numeric = 'kg' | 'reps' | 'seconds' | 'distance' | 'rir' | 'rpe' | 'addedKg' | 'underLoad' | 'negatives'
type PendingWorkout = { stamp: number; data: Workout; stored: WorkoutRow; done: Promise<void>; error?: string; conflict?: boolean }
type Preferences = { id: string; sound?: boolean; vibrate?: boolean; voice?: boolean; auto?: boolean; effort?: 'rir' | 'rpe'; restByKind?: Partial<Record<SetKind, number>>; weightStep?: number }
let pendingWorkout: PendingWorkout | undefined

export function detachedWorkoutDraft(): WorkoutRow | undefined {
  return pendingWorkout && { ...pendingWorkout.stored, data: pendingWorkout.data }
}

if (typeof window !== 'undefined') window.addEventListener('makak-draft-restored', () => { pendingWorkout = undefined })
const limits: Record<Numeric, [number, number, number]> = {
  kg: [0, 2000, 0.01], reps: [0, 999, 1], seconds: [0, 86400, 1], distance: [0, 1000, 0.001],
  rir: [0, 20, 1], rpe: [1, 10, 0.5],
  addedKg: [0, 2000, 0.01], underLoad: [0, 86400, 1], negatives: [0, 999, 1],
}

function SetNumber({ label, field, set, change, pounds = false }: {
  label: string
  field: Numeric
  set: WorkoutSet
  change: (values: Partial<WorkoutSet>) => void
  pounds?: boolean
}) {
  const [min, limit, step] = limits[field]
  const isWeight = field === 'kg' || field === 'addedKg'
  const max = isWeight ? displayWeight(limit, pounds) : limit
  const value = set[field]
  return <label className="field">{label}
    <input type="number" inputMode={step < 1 ? 'decimal' : 'numeric'} value={value === undefined ? '' : isWeight ? displayWeight(value, pounds) : value}
      min={min} max={max} step={step} onChange={(event) => {
        if (!event.target.value) { change({ [field]: undefined }); return }
        const value = event.target.valueAsNumber
        if (Number.isFinite(value) && value >= 0 && value <= max && (step !== 1 || Number.isInteger(value))) {
          change({ [field]: isWeight ? Math.max(0, Math.min(limit, kilograms(value, pounds))) : value })
        }
      }} />
  </label>
}

export function makeExercise(exercise: Exercise, count = 1, target?: { kg?: number; reps?: number; maxReps?: number; rest?: number; note?: string; superset?: string; warmupSets?: number }): WorkoutExercise {
  return {
    id: newId(), exerciseId: exercise.id, name: exercise.name, muscle: exercise.muscle, mode: exercise.mode,
    rest: target?.rest ?? 90, targetMin: target?.reps, targetMax: target?.maxReps, note: target?.note, superset: target?.superset,
    sets: [
      ...Array.from({ length: target?.warmupSets ?? 0 }, () => newSet({ kind: 'warmup' })),
      ...Array.from({ length: count }, () => newSet({ kg: exercise.mode === 'weight' || exercise.mode === 'assisted' ? target?.kg : undefined })),
    ],
  }
}

export function canComplete(exercise: WorkoutExercise, set: WorkoutSet): boolean {
  const field = (name: Numeric) => {
    const value = set[name]
    const [min, max, step] = limits[name]
    return value !== undefined && Number.isFinite(value) && value >= min && value <= max
      && (step !== 1 || Number.isInteger(value)) && (name !== 'rpe' || Number.isInteger(value * 2))
  }
  const extrasValid = (['rir', 'rpe', 'addedKg', 'underLoad', 'negatives'] as const).every(name => set[name] === undefined || field(name))
    && (set.negatives === undefined || set.negatives <= (set.reps ?? 0))
    && (set.tempo === undefined || set.tempo === '' || /^[0-9]-[0-9]-[0-9X]-[0-9]$/i.test(set.tempo))
  if (!extrasValid) return false
  if (exercise.mode === 'time') return field('seconds') && (set.seconds ?? 0) > 0
  if (exercise.mode === 'distance') return (field('seconds') && (set.seconds ?? 0) > 0) || (field('distance') && (set.distance ?? 0) > 0)
  return field('reps') && (set.reps ?? 0) > 0 && (!['weight', 'assisted'].includes(exercise.mode) || field('kg'))
}

function numericValue(raw: string, maximum: number) {
  return Math.min(maximum, Math.max(0, Math.floor(Number(raw) || 0)))
}

export function Live({ entry, history, saved, canceled }: LiveProps) {
  const pending = pendingWorkout?.stamp === entry.data.startedAt ? pendingWorkout : undefined
  const [workout, setWorkout] = useState(pending?.data ?? entry.data)
  const latest = useRef(pending?.data ?? entry.data)
  const stored = useRef(pending?.stored ?? entry)
  const undo = useRef<Workout[]>([])
  const finalizing = useRef(false)
  const lastCompletion = useRef<{ id: string; at: number } | null>(null)
  const audio = useRef<AudioContext | null>(null)
  const signaled = useRef<number | undefined>(undefined)
  const [picker, setPicker] = useState<string | false>(false)
  const [now, setNow] = useState(Date.now)
  const [error, setError] = useState(pending?.error ?? '')
  const [busy, setBusy] = useState(false)
  const designSettings = useSettings()
  const catalog = useExercises()
  const pounds = useProfile()?.units === 'imperial'
  const weightUnit = pounds ? 'фунт' : 'кг'
  const [calculator, setCalculator] = useState<number | null>(null)
  const [motionExercise,setMotionExercise] = useState<string|null>(null)
  const focus = Boolean(workout.focus)
  const [restOpen, setRestOpen] = useState(false)
  const [exerciseHistory, setExerciseHistory] = useState('')
  const [focusedId,setFocusedId]=useState('')
  const [customRest,setCustomRest]=useState('90')
  const [voiceMessage,setVoiceMessage]=useState('')
  const previousByExercise=useMemo(()=>previousComparables(history),[history])
  const [saveStatus, setSaveStatus] = useState<'saving' | 'saved' | 'failed'>(pending?.error ? 'failed' : pending ? 'saving' : 'saved')
  const { assessment: recovery } = useCoach()
  const manual = useCollection<import('./engine').PersonalRecord>('manualRecords')
  const preferences = useCollection<Preferences>('workoutPreferences').find((row) => row.id === 'rest')
  const weightStep = preferences?.weightStep ?? 2.5
  const left = restSeconds(workout.rest, now)
  const summary = useMemo(()=>sessionTotals(workout),[workout])
  const activeRestEnd = workout.rest?.endsAt
  const stopwatch = (workout.stopwatchSeconds ?? 0) + (workout.stopwatchStartedAt ? Math.max(0, Math.floor((now - workout.stopwatchStartedAt) / 1000)) : 0)
  const currentId=workout.exercises.some(e=>e.id===focusedId)?focusedId:nextExercise(workout)
  const currentExercise=workout.exercises.find(e=>e.id===currentId)
  const nextSet = currentExercise?.sets.find(set => set.doneAt === undefined)
  const nextId = nextExercise(workout, currentId)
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
        setSaveStatus(outstanding.error ? 'failed' : 'saved')
      }
    })
    return () => { mounted = false }
  }, [entry.data.startedAt])

  useEffect(() => {
    if (left !== 0 || !activeRestEnd || signaled.current === activeRestEnd || Date.now() - activeRestEnd > 2000) return
    signaled.current = activeRestEnd
    if (document.hidden) return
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
    const updated = change(before)
    if (updated === before && remember) return
    const next = { ...updated, revision: newId() }
    if (remember) undo.current = [...undo.current.slice(-9), before]
    latest.current = next
    setWorkout(next)
    setNow(Date.now())
    setError('')
    const previous = pendingWorkout?.stamp === entry.data.startedAt ? pendingWorkout : undefined
    setSaveStatus('saving')
    const current: PendingWorkout = { stamp: entry.data.startedAt, data: next, stored: stored.current, done: Promise.resolve() }
    const row = { ...entry, data: next }
    current.done = (previous?.done ?? Promise.resolve()).then(async () => {
      current.stored = previous?.stored ?? stored.current
      await changeActiveWorkout(current.stored, row)
      stored.current = row
      current.stored = row
      if (pendingWorkout === current) {
        pendingWorkout = undefined
        setSaveStatus('saved')
      }
    }).catch((failure: unknown) => {
      current.conflict = failure instanceof WorkoutConflict
      current.error = current.conflict && failure instanceof Error ? failure.message : 'Черновик не сохранён. Нажмите «Сохранить сейчас» для повторной попытки.'
      if (pendingWorkout === current) {
        setSaveStatus('failed')
        setError(current.error)
      }
    })
    pendingWorkout = current
  }

  function updatePreferences(values: Partial<Omit<Preferences, 'id'>>) {
    void patchRecord<Preferences>('workoutPreferences', 'rest', values, { id: 'rest' })
      .catch(() => setError('Не удалось сохранить настройки тренировки.'))
  }

  async function exportDraft() {
    try {
      await offerDraftBackup({ ...entry, data: latest.current }, catalog)
    } catch { setError('Не удалось экспортировать черновик.') }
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
    const liveExercise = latest.current.exercises.find(item => item.id === exercise.id)
    const current = liveExercise?.sets.find(item => item.id === set.id)
    if (!liveExercise || !current || current.doneAt !== set.doneAt || latest.current.pausedAt) return
    if (current.doneAt === undefined && !canComplete(liveExercise, current)) {
      setError('Заполните допустимые значения подхода.')
      return
    }
    const stamp = Date.now()
    const done = current.doneAt === undefined
    if (!done && lastCompletion.current?.id === set.id && stamp - lastCompletion.current.at < 450) return
    if (done) lastCompletion.current = { id: set.id, at: stamp }
    prepareSound()
    if (done && designSettings.haptics) navigator.vibrate?.(25)
    commit((data) => {
      const position = liveExercise.sets.filter(item => item.kind === current.kind).findIndex(item => item.id === current.id)
      const group = liveExercise.superset?.trim()
      const remainingInGroup = group && data.exercises.some(item => {
        if (item.id === exercise.id || item.superset?.trim() !== group) return false
        const round = item.sets.filter(row => row.kind === current.kind)[position]
        return round && round.doneAt === undefined
      })
      const seconds = preferences?.restByKind?.[current.kind] ?? liveExercise.rest
      return {
        ...data,
        rest: done && preferences?.auto !== false && seconds > 0 && !remainingInGroup
          ? { total: seconds, endsAt: stamp + seconds * 1000, afterSetId: current.id }
          : !done && data.rest?.afterSetId === current.id ? undefined : data.rest,
        exercises: data.exercises.map((item) => item.id === exercise.id ? ({
          ...item, sets: item.sets.map((row) => row.id === set.id ? { ...row, doneAt: done ? stamp : undefined } : row),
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
      const outstanding = pendingWorkout
      await outstanding?.done
      if (outstanding?.conflict) throw new WorkoutConflict()
      const now = Date.now()
      const completed: WorkoutRow = {
        id: newId(), date: entry.date,
        data: { ...data, title: data.title.trim() || 'Тренировка', endedAt: now, rest: undefined, pausedAt: undefined, revision: undefined, focus: undefined, stopwatchStartedAt: undefined, stopwatchSeconds: undefined, pausedMs: data.pausedMs + (data.pausedAt ? Math.max(0, now - data.pausedAt) : 0) },
      }
      await changeActiveWorkout(outstanding?.stored ?? stored.current, undefined, completed)
      if (pendingWorkout?.stamp === entry.data.startedAt) pendingWorkout = undefined
      const records = computeRecords([...history, completed], manual).filter((record) => record.workoutId === completed.id).length
      saved(completed.id, records)
    } catch (failure) {
      setError(failure instanceof WorkoutConflict ? failure.message : 'Не удалось завершить тренировку. Попробуйте ещё раз.')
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
      const outstanding = pendingWorkout
      await outstanding?.done
      await changeActiveWorkout(outstanding?.stored ?? stored.current)
      if (pendingWorkout?.stamp === entry.data.startedAt) pendingWorkout = undefined
      canceled()
    } catch (failure) {
      setError(failure instanceof WorkoutConflict ? failure.message : 'Не удалось удалить черновик.')
      finalizing.current = false
      setBusy(false)
    }
  }

  if (exerciseHistory) return <Library initialExercise={exerciseHistory} historyFirst close={() => setExerciseHistory('')} />

  if (picker !== false) return <Library alternativeFor={workout.exercises.find(item => item.id === picker)?.exerciseId} close={() => setPicker(false)} choose={(exercise) => {
    const next = makeExercise(exercise)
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
      {focus&&<div className="live-focus-header"><div><p className="eyebrow">FOCUS · LIVE</p><strong>{duration(activeSeconds(workout,now))} · {summary.completed}/{summary.planned}</strong></div><button type="button" className="btn" onClick={()=>commit(data => ({ ...data, focus: false }))}>Выйти из фокуса</button></div>}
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
        <p className={'live-save-state ' + saveStatus} role="status"><span aria-hidden="true"/>{saveStatus === 'saved' ? 'Черновик сохранён на устройстве' : saveStatus === 'saving' ? 'Сохранение…' : 'Черновик не сохранён.'}</p>
        <progress value={summary.completed} max={summary.planned || 1} aria-label="Прогресс подходов" />
        <div className="row workout-actions">
          <button className="btn" disabled={busy} onClick={() => commit((data) => {
            const timestamp = Date.now()
            return data.pausedAt
              ? { ...data, pausedAt: undefined, pausedMs: data.pausedMs + Math.max(0, timestamp - data.pausedAt) }
              : { ...data, pausedAt: timestamp }
          })}>{workout.pausedAt ? 'Продолжить' : 'Пауза'}</button>
          {undo.current.length > 0 && <button className="btn" disabled={busy} onClick={() => {
            const previous = undo.current.pop()
            if (previous) commit(() => previous)
          }}>Отменить последнее действие</button>}
          {saveStatus === 'failed' && <button className="btn" type="button" onClick={() => void exportDraft()}>Экспортировать черновик ZIP</button>}
          {pendingWorkout?.conflict
            ? <button className="btn" onClick={() => { pendingWorkout = undefined; location.reload() }}>Открыть сохранённую версию</button>
            : saveStatus === 'failed' && <button className="btn" disabled={busy} onClick={() => commit((data) => data)}>Сохранить сейчас</button>}
          {!focus&&<button type="button" className="btn primary" onClick={()=>{commit(data => ({ ...data, focus: true }));setFocusedId(nextExercise(workout)??'');window.scrollTo(0,0)}}>Режим фокуса</button>}
        </div>
      </div>
      <details className="panel stack live-rest" open={restOpen || focus} onToggle={event => { if (!focus) setRestOpen(event.currentTarget.open) }}>
        <summary className="row workout-heading">
          <div><h2>Отдых</h2><p className="muted">{activeRestEnd && left === 0 ? 'Интервал завершён' : workout.rest?.remaining ? 'На паузе' : 'Между подходами'}</p></div>
          <div className="workout-rest-readout" aria-label="Осталось времени отдыха">{duration(left)}</div>
        </summary>
        {workout.rest && <div className="rest-track" aria-hidden="true"><span style={{ transform: 'scaleX('+restFraction(workout.rest.total,workout.rest.endsAt,workout.rest.remaining,now)+')' }}/></div>}
        <div className="row workout-actions">
          {[30, 60, 90, 120].map((seconds) => <button className="btn" key={seconds} onClick={() => beginRest(seconds)}>{seconds} с</button>)}
          <button className="btn" disabled={!left} onClick={() => {
            prepareSound()
            changeRest(toggleRest(latest.current.rest,Date.now()))
          }}>{workout.rest?.remaining ? 'Продолжить отдых' : 'Пауза отдыха'}</button>
          <button className="btn" onClick={() => changeRest(undefined)} disabled={!workout.rest}>Пропустить</button>
          {[-30, -15, 15, 30].map(delta => <button type="button" className="btn" key={delta} disabled={!workout.rest}
            onClick={() => changeRest(editRest(latest.current.rest, delta, Date.now()))}>{delta > 0 ? '+' : '−'}{Math.abs(delta)} с</button>)}
        </div>
        <div className="row live-custom-rest"><label className="field">Свой отдых, с<input type="number" inputMode="numeric" min={5} max={900} step={1} value={customRest} onChange={e=>setCustomRest(e.target.value)}/></label><button className="btn" type="button" disabled={!Number.isInteger(Number(customRest))||Number(customRest)<5||Number(customRest)>900} onClick={()=>beginRest(Number(customRest))}>Запустить свой таймер</button></div>
        <div className="row workout-actions">
          <label className="row"><input type="checkbox" checked={Boolean(preferences?.sound)} onChange={(event) => {
            if (event.target.checked && window.AudioContext) {
              audio.current ??= new AudioContext()
              void audio.current.resume().catch(() => undefined)
            }
            updatePreferences({ sound: event.target.checked })
          }} />Звук</label>
          <label className="row"><input type="checkbox" checked={Boolean(preferences?.vibrate)} onChange={(event) =>
            updatePreferences({ vibrate: event.target.checked })} />Вибрация</label>
          {voiceAvailable&&<label className="row"><input type="checkbox" checked={Boolean(preferences?.voice)} onChange={event=>{
            setVoiceMessage('');
            updatePreferences({ voice: event.target.checked });
          }}/>Голос</label>}
          {voiceAvailable&&preferences?.voice&&<button className="btn" type="button" onClick={()=>{try{setVoiceMessage(speakRestEnd()?'Проверка локального голоса':'Нет установленного локального русского голоса.')}catch{setVoiceMessage('Не удалось воспроизвести голос.')}}}>Проверить голос</button>}
        </div>
        <details>
          <summary>Настройки сеанса</summary>
          <div className="grid workout-form-grid">
            <label className="row"><input type="checkbox" checked={preferences?.auto !== false} onChange={event => updatePreferences({ auto: event.target.checked })}/>Автостарт отдыха</label>
            <label className="field">Основная шкала усилия<select value={preferences?.effort ?? 'rir'} onChange={event => updatePreferences({ effort: event.target.value as 'rir' | 'rpe' })}><option value="rir">RIR · повторы в запасе</option><option value="rpe">RPE · усилие</option></select></label>
            {([['warmup', 'Разминка'], ['work', 'Рабочий'], ['drop', 'Дроп-сет']] as const).map(([kind, label]) => <label key={kind} className="field">{label}, с
              <input type="number" min={0} max={900} placeholder="Как в упражнении" value={preferences?.restByKind?.[kind] ?? ''} onChange={event => updatePreferences({ restByKind: { ...preferences?.restByKind, [kind]: event.target.value === '' ? undefined : numericValue(event.target.value, 900) } })}/>
            </label>)}
          </div>
          <div className="row workout-actions">
            <label className="field">Шаг веса, {weightUnit}<select value={weightStep} onChange={event => updatePreferences({ weightStep: Number(event.target.value) })}>
              {[0.5, 1, 2.5, 5].map(step => <option value={step} key={step}>{step.toLocaleString('ru')}</option>)}
            </select></label>
            <button type="button" className="btn" aria-pressed={!!designSettings.compactLive} onClick={() => void updateSettings({ compactLive: !designSettings.compactLive }).catch(() => setError('Не удалось сохранить вид тренировки.'))}>{designSettings.compactLive ? 'Обычный вид' : 'Компактный вид'}</button>
          </div>
        </details>
        <div className="row workout-actions">
          <strong aria-label="Секундомер">{duration(stopwatch)}</strong>
          <button className="btn" type="button" onClick={() => commit(data => data.stopwatchStartedAt
            ? { ...data, stopwatchSeconds: stopwatch, stopwatchStartedAt: undefined }
            : { ...data, stopwatchStartedAt: Date.now() })}>{workout.stopwatchStartedAt ? 'Остановить секундомер' : 'Запустить секундомер'}</button>
          <button className="btn" type="button" onClick={() => commit(data => ({ ...data, stopwatchSeconds: 0, stopwatchStartedAt: undefined }))}>Обнулить</button>
          {currentExercise && ['time', 'distance'].includes(currentExercise.mode) && stopwatch > 0 && <button className="btn" type="button" onClick={() => {
            const next = currentExercise.sets.find(set => set.doneAt === undefined)
            if (next) setValues(currentExercise.id, next.id, { seconds: Math.min(86400, stopwatch) })
          }}>Записать время в подход</button>}
        </div>
        <small className="muted">В браузере фоновые сигналы зависят от того, остаётся ли вкладка активной.</small>
        {voiceMessage&&<p className="muted" role="status">{voiceMessage}</p>}
        {preferences?.voice&&<small className="muted">Голос работает только при доступном локальном русском голосе и открытой тренировке.</small>}
      </details>
      <details className={'panel workout-live-advice coach-status coach-' + recovery.level} open={recovery.level === 'stop' || recovery.level === 'rest'}>
        <summary>{recovery.label}</summary>
        <p>{recovery.advice}</p>
        {recovery.factors.length > 0 && <ul>{recovery.factors.map((factor) => <li key={factor}>{factor}</li>)}</ul>}
        {recovery.missing.length > 0 && <p className="muted">Не хватает: {recovery.missing.join('; ')}</p>}
      </details>
      {calculator !== null && <div className="stack"><PlateCalculator key={calculator} initial={calculator}/><button type="button" className="btn" onClick={() => setCalculator(null)}>Закрыть калькулятор</button></div>}
      {workout.exercises.length>0&&<div className="panel stack live-exercise-nav">
        <label className="field">{focus?'Текущее упражнение':'Перейти к упражнению'}<select value={currentId??''} onChange={event=>goToExercise(event.target.value)}>{workout.exercises.map((e,i)=><option key={e.id} value={e.id}>{i+1}. {e.name} · {e.sets.filter(s=>s.doneAt!==undefined).length}/{e.sets.length}</option>)}</select></label>
        <div className="row"><button className="btn" type="button" onClick={()=>goToExercise(nextExercise(workout,currentId))}>Следующее незавершённое</button>{currentExercise&&<span className="muted">Упражнение {workout.exercises.findIndex(e=>e.id===currentId)+1} из {workout.exercises.length}</span>}</div>
      </div>}
      {visibleExercises.map((exercise) => {
        const index=workout.exercises.findIndex(item=>item.id===exercise.id)
        const occurrence = workout.exercises.slice(0, index).filter(item => item.exerciseId === exercise.exerciseId && item.mode === exercise.mode).length
        const entry = catalog.find(item => item.id === exercise.exerciseId)
        const thumb = previewStyle(exercise.exerciseId)
        const loaded = exercise.mode === 'weight' || exercise.mode === 'assisted'
        return <article className="panel stack live-exercise-card" id={'live-exercise-'+exercise.id} key={exercise.id}>
          <div className="row workout-heading">
            <div className="live-exercise-title"><span className="exercise-thumb live-exercise-thumb" aria-hidden style={thumb}/><div><p className="eyebrow">{exercise.muscle}</p><h2>{exercise.name}</h2></div></div><div>{exercise.superset?.trim() && <span className="pro-group">Суперсет {exercise.superset.trim()}</span>}{exercise.targetMin && <small className="muted">Цель {exercise.targetMin}{exercise.targetMax && exercise.targetMax !== exercise.targetMin ? `–${exercise.targetMax}` : ''} повт.</small>}</div>
            <div className="row workout-actions">
              <button className="btn" disabled={index === 0 || busy} aria-label="Переместить упражнение вверх" onClick={() => moveExercise(index, -1)}>↑</button>
              <button className="btn" disabled={index === workout.exercises.length - 1 || busy} aria-label="Переместить упражнение вниз" onClick={() => moveExercise(index, 1)}>↓</button>
              <button className="btn" type="button" onClick={() => setExerciseHistory(exercise.exerciseId)}>История</button>
              <button className="btn" disabled={busy} onClick={() => {
                if (!exercise.sets.some((set) => set.doneAt !== undefined) || window.confirm('Заменить упражнение и удалить его подходы?')) setPicker(exercise.id)
              }}>Заменить</button>
            </div>
          </div>
          {entry && <><button type="button" className="btn align-start" aria-expanded={motionExercise === exercise.id} onClick={() => setMotionExercise(old => old === exercise.id ? null : exercise.id)}>{motionExercise === exercise.id ? 'Скрыть технику' : 'Показать технику'}</button>
            {motionExercise === exercise.id && <>{hasStudioMotion(exercise.exerciseId) && <ExerciseMotion key={exercise.exerciseId} exercise={entry}/>}
              {entry.setup && <p>{entry.setup}</p>}<p>{entry.technique}</p>{entry.breathing && <p>{entry.breathing}</p>}</>}</>}
          <details className="live-exercise-options"><summary>Заметка, отдых и группа</summary>
          <div className="grid workout-form-grid">
            <label className="field">Автоотдых, с <input type="number" min={0} max={900} step={1} value={exercise.rest}
              onChange={(event) => modifyExercise(exercise.id, (item) => ({ ...item, rest: numericValue(event.target.value, 900) }))} /></label>
            <label className="field">Заметка к упражнению<input maxLength={1000} value={exercise.note ?? ''} onChange={event => modifyExercise(exercise.id, item => ({ ...item, note: event.target.value }))}/></label>
            <label className="field">Группа суперсета <input maxLength={30} value={exercise.superset ?? ''} placeholder="Например, A"
              onChange={(event) => modifyExercise(exercise.id, (item) => ({ ...item, superset: event.target.value }))} /></label>
          </div>
          </details>
          {exercise.sets.map((set, setIndex) => {
            const change = (values: Partial<WorkoutSet>) => setValues(exercise.id, set.id, values)
            const done = set.doneAt !== undefined
            const side = set.side ?? 'both'
            const slot = exercise.sets.slice(0, setIndex).filter(item => item.kind === set.kind && (item.side ?? 'both') === side).length
            const previous = previousByExercise(exercise.exerciseId, exercise.mode, occurrence, set.kind, slot, side)
            const barbell = catalog.find(item => item.id === exercise.exerciseId)?.equipment === 'Штанга'
            return (
              <fieldset key={set.id} className={`workout-fieldset workout-set stack${done ? ' workout-set-done' : ''}`}>
                <legend>Подход {setIndex + 1}{done ? ' · Выполнен' : ''}</legend>
                <div className="row between previous-set"><span>Прошлый <strong>{previous ? setLabel(previous, pounds, exercise.mode) : '—'}</strong></span>
                  {previous && !done && <div className="row workout-actions">
                    {loaded && previous.kg !== undefined && <button className="btn subtle" type="button" onClick={() => change({ kg: previous.kg })}>Вес</button>}
                    {previous.reps !== undefined && <button className="btn subtle" type="button" onClick={() => change({ reps: previous.reps })}>Повторы</button>}
                    <button className="btn subtle" type="button" onClick={() => change(copyLoad(previous))}>Повторить</button>
                  </div>}
                </div>
                <div className="grid live-set-grid">
                  {(loaded || exercise.mode === 'body') && <>
                    {loaded && <SetNumber label={`${exercise.mode === 'assisted' ? 'Помощь' : 'Вес'}, ${weightUnit}`} field="kg" set={set} change={change} pounds={pounds} />}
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
                {loaded && <div className="row workout-actions live-set-adjust">
                  {[-weightStep, weightStep].map((delta) => <button className="btn" key={delta}
                    onClick={() => change({ kg: Math.round(Math.min(2000, Math.max(0, (set.kg ?? 0) + kilograms(delta, pounds))) * 1_000_000) / 1_000_000 })}>
                    {delta > 0 ? '+' : '−'}{Math.abs(delta).toLocaleString('ru')} {weightUnit}
                  </button>)}
                  {barbell && <button type="button" className="btn" onClick={() => setCalculator(set.kg ?? 60)}>Блины</button>}
                  {done && <time className="muted" dateTime={new Date(set.doneAt ?? 0).toISOString()}>
                    {new Date(set.doneAt ?? 0).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}
                  </time>}
                </div>}
                {(loaded || exercise.mode === 'body') && !done && <div className="row workout-actions live-set-adjust">
                  {[-1, 1].map(delta => <button className="btn" type="button" key={delta} onClick={() => change({ reps: Math.min(999, Math.max(0, (set.reps ?? 0) + delta)) })}>{delta > 0 ? '+1' : '−1'} повт.</button>)}
                </div>}
                <details>
                  <summary>{(preferences?.effort ?? 'rir').toUpperCase()}, сторона, темп и заметка</summary>
                  <div className="grid workout-form-grid">
                    {(preferences?.effort ?? 'rir') === 'rir' ? <SetNumber label="RIR" field="rir" set={set} change={change} /> : <SetNumber label="RPE" field="rpe" set={set} change={change} />}
                    <details><summary>Другая шкала</summary>{(preferences?.effort ?? 'rir') === 'rir' ? <SetNumber label="RPE" field="rpe" set={set} change={change} /> : <SetNumber label="RIR" field="rir" set={set} change={change} />}</details>
                    <label className="row"><input type="checkbox" checked={Boolean(set.failure)} onChange={event => change({ failure: event.target.checked })}/>Субъективно до отказа</label>
                    <label className="field">Сторона <select value={set.side ?? 'both'}
                      onChange={(event) => change({ side: event.target.value as WorkoutSet['side'] })}>
                      <option value="both">Обе</option><option value="left">Левая</option><option value="right">Правая</option>
                    </select></label>
                    {exercise.mode === 'body' && <SetNumber label={`Дополнительный вес, ${weightUnit}`} field="addedKg" set={set} change={change} pounds={pounds}/>}
                    <SetNumber label="Время под нагрузкой, с" field="underLoad" set={set} change={change}/>
                    {(loaded || exercise.mode === 'body') && <>
                      <label className="field">Темп (опускание–пауза–подъём–пауза)
                        <input maxLength={7} placeholder="3-1-2-0" value={set.tempo ?? ''} onChange={event => change({ tempo: event.target.value })}/>
                      </label>
                      <SetNumber label="Негативные повторы из общего числа" field="negatives" set={set} change={change}/>
                    </>}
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
            <button className="btn" onClick={() => { if (window.confirm('Удалить упражнение и его подходы из этой тренировки?')) commit(data => ({ ...data, exercises: data.exercises.filter(item => item.id !== exercise.id) }), true) }}>Удалить упражнение</button>
          </div>
        </article>
      })}
      <div className="panel stack">
        {!workout.exercises.length && <p className="muted">Добавьте упражнение, чтобы записать первый подход.</p>}
        <button className="btn primary" disabled={busy} onClick={() => setPicker('add')}>＋ Добавить упражнение</button>
        <label className="field">Заметка о тренировке <textarea value={workout.note} maxLength={2000}
          onChange={(event) => commit((data) => ({ ...data, note: event.target.value }))} /></label>
        {error && !focus && !workout.exercises.length && <p role="alert">{error}</p>}
        <div className="row workout-actions">
          <button className="btn primary" disabled={busy} onClick={() => void finish()}>Завершить тренировку</button>
          <button className="btn danger" disabled={busy} onClick={() => void cancel()}>Отменить тренировку</button>
        </div>
      </div>
      {workout.exercises.length > 0 && <div className="live-focus-dock pro-live-dock">
        <button className="btn" type="button" onClick={() => { setRestOpen(true); document.querySelector('.live-rest')?.scrollIntoView({ block: 'center' }) }}>{workout.rest && left > 0 ? duration(left) : 'Отдых'}</button>
        <button className="btn" type="button" onClick={()=>setPicker('add')} disabled={busy}>＋ Упражнение</button>
        <button className="btn primary" type="button" disabled={busy || Boolean(workout.pausedAt) || (!nextSet && (!nextId || summary.completed === summary.planned))} onClick={() => {
          if (nextSet && currentExercise) toggleSet(currentExercise, nextSet)
          else goToExercise(nextId)
        }}>{nextSet ? '✓ След. подход' : 'Далее'}</button>
        {error && <p role="alert" className="live-dock-error">{error}</p>}
      </div>}
    </section>
  )
}

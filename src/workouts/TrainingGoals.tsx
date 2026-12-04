import { useMemo, useState } from 'react'
import { newId, today, useCollection, putRecord, deleteRecord } from '../store'
import { computeRecords } from './engine'
import type { WorkoutRow } from './engine'
import { useExercises } from './Library'
import { activityGoals } from './goalProgress'

type TrainingGoal = { id: string; kind: 'week' | 'month' | 'weight'; target: number; exerciseId?: string }

export function TrainingGoals({ history }: { history: WorkoutRow[] }) {
  const goals = useCollection<TrainingGoal>('trainingGoals')
  const catalog = useExercises()
  const [kind, setKind] = useState<TrainingGoal['kind']>('week')
  const [exerciseId, setExerciseId] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const currentDate = today()
  const days = useMemo(() => activityGoals(history, currentDate), [history, currentDate])
  const weights = useMemo(() => new Map(computeRecords(history).filter(item => item.kind === 'weight' && item.side === 'both')
    .map(item => [item.exerciseId, item.value])), [history])
  const label = (goal: TrainingGoal) => goal.kind === 'week' ? 'Тренировочные дни за неделю'
    : goal.kind === 'month' ? 'Тренировочные дни за месяц' : catalog.find(item => item.id === goal.exerciseId)?.name ?? 'Упражнение из истории'
  const matching = catalog.filter(item => item.mode === 'weight' && (item.name + ' ' + item.aliases).toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru'))).slice(0, 25)
  return <section className="workout-list-row stack">
    <h2>Личные цели</h2>
    <p>Тренировочных дней {days.week} за неделю · {days.month} за месяц. Серия {days.current} дн. · Лучшая {days.best} дн.</p>
    {goals.map(goal => {
      const current = goal.kind === 'weight' ? weights.get(goal.exerciseId ?? '') ?? 0 : days[goal.kind]
      return <article className="workout-list-row stack" key={goal.id}>
        <div className="row between"><strong>{label(goal)}</strong><span>{current} / {goal.target}{goal.kind === 'weight' ? ' кг' : ' дн.'}</span></div>
        <progress value={Math.min(current, goal.target)} max={goal.target} aria-label={label(goal)}/>
        {current >= goal.target && <p>Цель достигнута</p>}
        <button className="btn align-start" type="button" disabled={busy} onClick={() => {
          if (window.confirm('Удалить эту цель?')) void deleteRecord('trainingGoals', goal.id).catch(() => setStatus('Не удалось удалить цель.'))
        }}>Удалить цель</button>
      </article>
    })}
    <details>
      <summary>Добавить цель</summary>
      <form className="stack" onSubmit={event => {
        event.preventDefault()
        if (busy) return
        const form = event.currentTarget
        const target = Number(new FormData(form).get('target'))
        if (!Number.isFinite(target) || target <= 0 || target > (kind === 'week' ? 7 : kind === 'month' ? 31 : 2000)
          || (kind !== 'weight' && !Number.isInteger(target)) || (kind === 'weight' && !exerciseId)) return
        const goal: TrainingGoal = { id: newId(), kind, target, ...(kind === 'weight' ? { exerciseId } : {}) }
        setBusy(true)
        void putRecord('trainingGoals', goal).then(() => { form.reset(); setStatus('Цель сохранена.') })
          .catch(() => setStatus('Не удалось сохранить цель.')).finally(() => setBusy(false))
      }}>
        <div className="grid workout-form-grid">
          <label className="field">Тип цели<select value={kind} onChange={event => setKind(event.target.value as TrainingGoal['kind'])}>
            <option value="week">Регулярность за неделю</option><option value="month">Регулярность за месяц</option><option value="weight">Рабочий вес упражнения</option>
          </select></label>
          {kind === 'weight' && <>
            <label className="field">Поиск упражнения для цели<input type="search" value={query} onChange={event => { setQuery(event.target.value); setExerciseId('') }}/></label>
            <label className="field">Упражнение для цели<select value={exerciseId} required onChange={event => setExerciseId(event.target.value)}>
              <option value="">Выберите</option>{matching.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>
          </>}
          <label className="field">{kind === 'weight' ? 'Целевой вес, кг' : 'Цель в тренировочных днях'}
            <input name="target" required type="number" step={kind === 'weight' ? 0.01 : 1} min={kind === 'weight' ? 0.01 : 1} max={kind === 'week' ? 7 : kind === 'month' ? 31 : 2000}/>
          </label>
        </div>
        <button className="btn primary align-start" disabled={busy}>Сохранить цель</button>
      </form>
    </details>
    {status && <p role="status">{status}</p>}
  </section>
}

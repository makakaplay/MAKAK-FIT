import { useState } from 'react'
import { duration } from './engine'
import type { Mode, WorkoutRow, WorkoutSet, Workout } from './engine'
import { exerciseTrend, muscleLoad, plateLoad, standardPlates } from './pro'

import { displayWeight } from './liveExperience'

const num = (value: number) => value.toLocaleString('ru', { maximumFractionDigits: 2 })
export function setLabel(set: WorkoutSet, pounds = false, mode?: Mode) {
  return [
    (!mode || mode === 'weight' || mode === 'assisted') && set.kg !== undefined
      && (mode === 'assisted' ? 'Помощь ' : '') + num(displayWeight(set.kg, pounds)) + (pounds ? ' фунт' : ' кг'),
    (!mode || ['weight', 'body', 'assisted'].includes(mode)) && set.reps !== undefined && num(set.reps) + ' повт.',
    (!mode || mode === 'time' || mode === 'distance') && set.seconds !== undefined && duration(set.seconds),
    (!mode || mode === 'distance') && set.distance !== undefined && num(set.distance) + ' км',
  ].filter(Boolean).join(' · ')
}

export const setKinds = { warmup: 'Разминка', work: 'Рабочий', drop: 'Дроп-сет' } as const

export function PlateCalculator({ initial }: { initial?: number }) {
  const [total, setTotal] = useState(initial ?? 60)
  const [bar, setBar] = useState(20)
  const [available, setAvailable] = useState(standardPlates)
  const result = plateLoad(total, bar, available)
  return <section className="panel stack">
    <h2>Калькулятор блинов</h2>
    <p className="muted">Укажите общий вес штанги, включая гриф. Блины распределяются поровну на обе стороны; вес замков учитывайте в весе грифа.</p>
    <div className="grid workout-form-grid">
      <label className="field">Общий вес, кг<input type="number" min={0} max={2000} step={0.05} value={Number.isFinite(total) ? total : ''} onChange={e => setTotal(e.currentTarget.valueAsNumber)}/></label>
      <label className="field">Гриф, кг<input type="number" min={0} max={100} step={0.05} value={Number.isFinite(bar) ? bar : ''} onChange={e => setBar(e.currentTarget.valueAsNumber)}/></label>
    </div>
    <div className="pill-list">{standardPlates.map(kg => <button key={kg} type="button" aria-pressed={available.includes(kg)} className={'chip' + (available.includes(kg) ? ' selected' : '')} onClick={() => setAvailable(old => old.includes(kg) ? old.filter(p => p !== kg) : [...old, kg])}>{num(kg)} кг</button>)}</div>
    {result ? <><div className="plate-visual" aria-hidden="true"><span className="plate-shaft"/>{result.plates.map(p => <span className="plate-disc" key={p.kg} style={{ height: Math.max(22, 38 + p.kg * 2) }}><b>{num(p.kg)}</b><small>×{p.count}</small></span>)}</div>
      <strong>На каждую сторону: {result.plates.length ? result.plates.map(p => num(p.kg) + ' кг × ' + p.count).join(' + ') : 'без блинов'}</strong>
      <p>Получится: {num(result.actual)} кг{result.remainder > 0 ? ' · Не хватает ' + num(result.remainder) + ' кг до цели.' : ' · Точное совпадение.'}</p>
      <p className="muted">Расчёт предполагает достаточное количество выбранных блинов. Это калькулятор, а не рекомендация по нагрузке.</p></> : <p role="status" className="muted">Введите допустимые значения: общий вес не меньше веса грифа.</p>}
  </section>
}

const metrics = { assistance: 'Макс. записанная помощь, кг', weight: 'Макс. вес, кг', reps: 'Макс. повторы', volume: 'Объём, кг', estimated: 'Оценка 1ПМ, кг', seconds: 'Время подхода, с', distance: 'Дистанция, км' } as const
export function ExerciseProgress({ history, exerciseId, mode = 'weight' }: { history: WorkoutRow[]; exerciseId: string; mode?: Mode }) {
  const points = exerciseTrend(history, exerciseId, mode)
  const available = (Object.keys(metrics) as (keyof typeof metrics)[]).filter(key => points.some(p => p[key] > 0))
  const [choice, setChoice] = useState<keyof typeof metrics>('weight')
  const [pointId, setPointId] = useState('')
  const metric = available.includes(choice) ? choice : available[0]
  if (!points.length || !metric) return <p className="muted">График появится после завершённых рабочих подходов.</p>
  const visible = points.filter(p => p[metric] > 0).slice(-12)
  const max = Math.max(1, ...visible.map(p => p[metric]))
  const first = visible[0], last = visible.at(-1)!
  const selected = visible.find(point => point.id === pointId)
  return <div className="stack pro-chart">
    <label className="field">Показатель<select value={metric} onChange={e => setChoice(e.target.value as keyof typeof metrics)}>{available.map(key => <option key={key} value={key}>{metrics[key]}</option>)}</select></label>
    <div className="row between"><strong>{num(last[metric])}</strong><span className="muted">{visible.length > 1 ? 'Изменение: ' + (last[metric] > first[metric] ? '+' : '') + num(last[metric] - first[metric]) : 'Первая запись'}</span></div>
    <div className="pro-bars" aria-label="Последние результаты">{visible.map(p => <button type="button" className="pro-chart-bar" key={p.id} aria-label={p.date + ', ' + num(p[metric])} aria-pressed={pointId === p.id} onClick={() => setPointId(p.id)}><span className="pro-bar-fill" style={{ height: (p[metric] / max * 100) + '%' }}/></button>)}</div>
    {selected && <p className="muted" role="status">{selected.date} · {num(selected[metric])}</p>}
    <div className="row between muted"><small>{first.date}</small><small>{last.date}</small></div>
    <details><summary>Значения по тренировкам</summary><ul>{visible.map(p => <li key={p.id}>{p.date} · {num(p[metric])}</li>)}</ul></details>
    {metric === 'estimated' && <p className="muted">Приблизительная оценка по формуле Эпли, только 1–10 повторений. Не цель для максимальной попытки.</p>}
  </div>
}

export function MuscleSummary({ workouts }: { workouts: Workout[] }) {
  const groups = muscleLoad(workouts)
  const total = groups.reduce((sum, group) => sum + group.sets, 0)
  return <section className="panel stack">
    <h2>Рабочие подходы по мышцам</h2>
    <p className="muted">Только основная мышечная группа упражнения, без разминки. Тоннаж — внешний записанный вес × повторения; это не физиологическая оценка нагрузки.</p>
    {groups.length ? groups.map(group => <div className="stack muscle-row" key={group.muscle}>
      <div className="row between"><strong>{group.muscle}</strong><span>{group.sets} подх. · {num(group.volume)} кг</span></div>
      <div className="muscle-track" aria-hidden="true"><span style={{ width: (100 * group.sets / total) + '%' }}/></div>
    </div>) : <p className="muted">Пока нет завершённых рабочих подходов.</p>}
  </section>
}

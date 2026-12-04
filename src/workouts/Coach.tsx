import { useMemo, useState } from 'react'
import { useCollection, today, newId, putRecord } from '../store'
import { useProfile } from '../profile'
import { combinedSleep, type SleepEntry, type WellbeingEntry } from '../journals/model'
import type { HealthRecord } from '../devices'
import type { WorkoutRow } from './engine'
import { builtInPrograms, type Program } from './Programs'
import { coachAssessment, conservativeDraft, plateauObservations, progressionReference, weightReference } from './coachRules'
import { useExercises } from './Library'
import './workouts.css'
import { CoachCycle } from './CoachCycle'

export function useCoach() {
  const profile = useProfile()
  const allHistory = useCollection<WorkoutRow>('workouts')
  const manual = useCollection<SleepEntry>('sleep')
  const health = useCollection<HealthRecord>('healthRecords')
  const wellbeing = useCollection<WellbeingEntry>('wellbeing')
  const date = today()
  const history = useMemo(() => allHistory.filter(row => row.date <= date && (row.data.endedAt ?? row.data.startedAt) <= Date.now()), [allHistory, date])
  const assessment = useMemo(() => coachAssessment({ profile, history, sleeps: combinedSleep(manual, health),
    checkin: wellbeing.filter(row => row.date === date).at(-1), now: Date.now(), date }), [profile, history, manual, health, wellbeing, date])
  return { assessment, history, profile }
}

export function Coach({ navigate }: { navigate: (page: string) => void }) {
  const { assessment, history, profile } = useCoach()
  const catalog = useExercises()
  const custom = useCollection<Program>('programs')
  const programs = [...builtInPrograms, ...custom.filter(item => !item.archived)]
  const preferred = assessment.returning ? 'starter-return' : profile?.equipment?.toLocaleLowerCase('ru').includes('без оборудования') ? 'starter-home' : 'starter-full'
  const [chosen, setChosen] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const source = programs.find(p => p.id === (chosen || preferred)) ?? programs[0]
  const progression = useMemo(() => (source?.exercises ?? []).flatMap((item, index) => {
    const result = progressionReference(history, item, assessment)
    return result ? [{ ...result, key: item.exerciseId + '-' + index, exerciseId: item.exerciseId }] : []
  }), [assessment, history, source])
  const draft = source ? conservativeDraft(source, assessment, 'preview') : undefined
  const observations = useMemo(() => plateauObservations(history), [history])
  const latest = [...history].sort((a,b) => b.data.startedAt - a.data.startedAt)[0]
  const references = (latest?.data.exercises ?? []).flatMap(ex => {
    const ref = weightReference(history, ex.exerciseId, assessment)
    return ref ? [{ id: ex.id, name: ex.name, ...ref }] : []
  })
  async function save() {
    if (!draft || busy) return
    setBusy(true); setMessage('')
    try {
      await putRecord('programs', { ...draft, id: newId() })
      setMessage('Черновик сохранён. Откройте программы, проверьте упражнения и вручную выберите нагрузку перед запуском.')
    } catch { setMessage('Не удалось сохранить черновик.') } finally { setBusy(false) }
  }
  return <div className="page-content stack">
    <header className="page-heading"><p className="eyebrow">SMART COACH 2.0 · ЛОКАЛЬНЫЙ АНАЛИЗ</p><h1>Тренер MAKAK</h1><p className="muted">Помощник анализирует ваши записи по прозрачным правилам. Он не ставит диагнозы и не заменяет тренера или врача.</p></header>
    <section className={'panel stack coach-status coach-' + assessment.level}>
      <h2>{assessment.label}</h2><p>{assessment.advice}</p>
      <p className="muted">Ночей с записями за неделю: {assessment.nights}/7 · Тренировок: {assessment.recent}</p>
      {assessment.factors.length > 0 && <ul className="coach-factors">{assessment.factors.map(f => <li key={f}>{f}</li>)}</ul>}
      {assessment.missing.length > 0 && <p className="muted">Не хватает: {assessment.missing.join('; ')}.</p>}
      <div className="row workout-actions"><button className="btn" onClick={() => navigate('sleep')}>Записать сон</button><button className="btn" onClick={() => navigate('wellbeing')}>Самочувствие</button></div>
    </section>
    <section className="panel stack">
      <h2>Профиль и предпочтения</h2>
      <p>Опыт: {profile?.experience || 'не указан'} · Перерыв по анкете: {profile?.pause || 'не указан'}</p>
      <p>Цели: {profile?.goals?.join(', ') || 'не указаны'}</p>
      <p>Предпочтения: {profile?.frequency ? profile.frequency + ' занятий в неделю' : 'частота не указана'}{profile?.duration ? ' · ' + profile.duration + ' мин' : ''}{profile?.equipment ? ' · ' + profile.equipment : ''}</p>
      <button className="btn align-start" onClick={() => navigate('profile')}>Изменить профиль</button>
    </section>
    <section className="panel stack">
      <h2>Черновик программы</h2>
      <p className="muted">Адаптация только уменьшает количество подходов при наличии сигналов осторожности. Вес не переносится. Проверьте соответствие оборудования и упражнений вашим возможностям.</p>
      <label className="field">Исходная программа<select value={source?.id ?? ''} onChange={event => {setChosen(event.target.value); setMessage('')}}>{programs.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      {draft ? <><div className="coach-plan"><strong>{draft.title}</strong><p>Подходов: {source.exercises.reduce((n,x)=>n+x.sets,0)} → {draft.exercises.reduce((n,x)=>n+x.sets,0)}. Рабочий вес: вручную.</p></div><button className="btn primary align-start" disabled={busy} onClick={() => void save()}>Сохранить черновик</button></> : <p className="muted">Сейчас помощник не создаёт тренировочный черновик: сначала оцените самочувствие и недостающие данные.</p>}
      {message && <p role="status">{message}</p>}
      <button className="btn align-start" onClick={() => navigate('programs')}>Мои программы</button>
    </section>
    <CoachCycle assessment={assessment} profile={profile} history={history} navigate={navigate}/>
    <section className="panel stack">
      <h2>Двойная прогрессия</h2>
      <p className="muted">Ориентиры для выбранного шаблона. Вес и повторы остаются вашим выбором.</p>
      {progression.length > 0 ? progression.map(progress =>
        <article className="coach-plan stack" key={progress.key}>
          <strong>{catalog.find(exercise => exercise.id === progress.exerciseId)?.name ?? progress.exerciseId}</strong>
          <p>{progress.kg.toLocaleString('ru')} кг · {progress.sets} × {progress.reps}</p>
          <p className="muted">{progress.reason}</p>
        </article>
      ) : <p className="muted">Пока нет сопоставимых рабочих подходов с диапазоном повторений или данных о готовности.</p>}
    </section>
    <section className="panel stack"><h2>Ориентиры по рабочему весу</h2><p className="muted">Только предыдущие записанные результаты при достаточных данных у взрослых. Не назначение веса.</p>
      {references.length ? references.map(ref => <div key={ref.id} className="row between"><strong>{ref.name}</strong><span>{ref.kg.toLocaleString('ru')} кг × {ref.reps}</span></div>) : <p className="muted">Нет подходящих ориентиров или требуется осторожность. Автоматического повышения веса нет.</p>}
    </section>
    <section className="panel stack"><h2>Динамика силы</h2><p className="muted">Сигнал: четыре разные даты с оценкой 1ПМ в пределах ±3% от первой. Это наблюдение, не доказательство плато и не причина увеличивать нагрузку.</p>
      {observations.length ? observations.map(item => <div key={item.id} className="coach-plan"><strong>{item.name}</strong><p>Оценки близки в {item.sessions} тренировках ({item.firstDate} — {item.lastDate}). Проверьте технику, отдых и сопоставимость подходов.</p></div>) : <p className="muted">Недостаточно сопоставимых результатов или значения меняются.</p>}
    </section>
  </div>
}

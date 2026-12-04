import { useRef, useState } from 'react'
import { exportRecords, importRecords, newId, putRecord, today, useCollection } from '../store'
import { exerciseCatalog, normalizeExerciseSearch } from './catalog'
import { Library, useExercises } from './Library'
import type { Workout } from './engine'
import { scheduleDates } from './schedule'
import { TrainingCyclesPanel } from './TrainingCyclesPanel'

export interface PlanItem {
  exerciseId: string
  sets: number
  minReps?: number
  maxReps?: number
  kg?: number
  rest: number
  note?: string
  superset?: string
  warmupSets?: number
}

export interface Program {
  id: string
  title: string
  description: string
  days: number[]
  exercises: PlanItem[]
  archived?: boolean
  folder?: string
  coachDraft?: boolean
}

const starterPlans: [string, string, string, string[], number[]][] = [
  ['full', 'Full Body', 'Основные движения на всё тело.', ['goblet-squat','dumbbell-bench','cable-row','plank'], [1,3,5]],
  ['upper', 'Upper / Lower · Верх', 'Жимы и тяги для верхней части тела.', ['dumbbell-bench','lat-pulldown','db-press','cable-row'], [1,4]],
  ['lower', 'Upper / Lower · Низ', 'Коленно-доминантные движения, наклоны и икры.', ['leg-press','db-rdl','reverse-lunge','standing-calf'], [2,5]],
  ['push', 'Push / Pull / Legs · Жим', 'Жимы и разгибания рук.', ['bench-press','db-press','db-lateral','rope-pushdown'], [1]],
  ['pull', 'Push / Pull / Legs · Тяга', 'Вертикальная и горизонтальная тяга.', ['lat-pulldown','db-row','face-pull','hammer-curl'], [3]],
  ['ppl-legs', 'Push / Pull / Legs · Ноги', 'Приседание, сгибание и подъём на носки.', ['bar-squat','db-rdl','seated-leg-curl','standing-calf'], [5]],
  ['chest', 'Грудь + трицепс', 'Жимы, сведения и разгибания.', ['dumbbell-bench','pec-deck','rope-pushdown'], [1]],
  ['back', 'Спина + бицепс', 'Вертикальная тяга, горизонтальная тяга и сгибания.', ['lat-pulldown','cable-row','db-curl'], [3]],
  ['legs', 'Ноги', 'Приседание и работа ног в тренажёрах.', ['goblet-squat','leg-press','lying-leg-curl','standing-calf'], [5]],
  ['shoulders', 'Плечи', 'Жим и работа по направлениям движения плеча.', ['db-press','db-lateral','db-reverse-fly'], [4]],
  ['home', 'Домашняя тренировка', 'Движения с собственным весом.', ['body-squat','incline-push-up','glute-bridge','dead-bug'], [1,3,5]],
  ['return', 'Возвращение после перерыва', 'Короткая вводная с небольшим количеством подходов.', ['body-squat','incline-push-up','bird-dog'], [2,5]],
  ['conditioning', 'Общая физическая подготовка', 'Сочетание движений на всё тело и лёгкой активности.', ['body-squat','incline-push-up','plank','walking'], [1,4]],
  ['bands-upper', 'Верх с эспандером', 'Горизонтальный жим и тяга, затем работа на задние дельты. Нужна надёжная точка крепления.', ['band-chest-press','band-row','band-pull-apart','band-curl'], [2,5]],
  ['bands-lower', 'Ноги с эспандером', 'Работа над отведением бедра и сгибанием колена с низким креплением эспандера.', ['body-squat','band-side-walk','band-leg-curl','standing-calf'], [3,6]],
  ['dumbbell-home', 'Всё тело с гантелями дома', 'Жим с пола, тяга с опорой и два движения для ног. Наклонная скамья не нужна.', ['db-floor-press','db-row','db-squat','db-rdl'], [1,4]],
  ['dumbbell-leg-unilateral', 'Ноги с гантелями по одной стороне', 'Выпады, зашагивания на устойчивую опору и подъём таза. Начинайте со слабой стороны.', ['reverse-lunge','db-step-up','db-hip-thrust','db-calf'], [2,5]],
  ['bench-focus', 'Зал · жим штанги', 'Приоритет жима на горизонтальной скамье. Вспомогательные движения идут после него.', ['bench-press','db-chest-row','incline-bench','rope-pushdown'], [1,4]],
  ['squat-focus', 'Зал · приседание со штангой', 'Приоритет техники приседа в силовой раме, затем сгибание ног и икры.', ['bar-squat','lying-leg-curl','db-step-up','seated-calf'], [2,5]],
  ['hinge-focus', 'Зал · задняя цепь', 'Приоритет разгибания таза. Полезно, когда требуется отдельная тренировка тяги и задней поверхности бедра.', ['db-rdl','bar-hip-thrust','seated-leg-curl','side-plank'], [1,4]],
  ['scapula', 'Турник · контроль лопаток', 'Висы и движения лопаток с ровным темпом. Подходит при доступе к перекладине, где можно контролировать выход из виса.', ['hanging-scapula-hold','scapular-pullup','inverted-row'], [2,5]],
  ['core-floor', 'Стабилизация корпуса на полу', 'Контроль таза при движении конечностей и боковой упор. Понадобится коврик.', ['dead-bug','bird-dog','side-plank-knees','glute-bridge'], [1,3,5]],
  ['core-cable', 'Кор со свободным движением рук', 'Удержание позиции против разворота и переноса веса. Нужны блок и место для ходьбы с гирей.', ['pallof-press','suitcase-walk','side-plank'], [2,5]],
  ['cardio-row-bike', 'Гребля и велотренажёр', 'Два разных кардиотренажёра. Записывайте время каждого блока при разговорном темпе.', ['rowing','stationary-bike'], [1,4]],
  ['pull-grip', 'Спина и хват с гантелями', 'Тяга с опорой, верх спины и отдельный контроль хвата при переносе веса.', ['db-row','db-reverse-fly','hammer-curl','suitcase-walk'], [2,5]],
]

const strengthPlans = new Set(['bench-focus', 'squat-focus'])

export const builtInPrograms: Program[] = starterPlans.map(([id, title, description, exercises, days]) => ({
  id: `starter-${id}`, title, description, days,
  exercises: exercises.map((exerciseId, index) => {
    const mode = exerciseCatalog.find((exercise) => exercise.id === exerciseId)?.mode
    const countsReps = mode === 'body' || mode === 'weight'
    const mainLift = strengthPlans.has(id) && index === 0
    return { exerciseId, sets: mainLift ? 3 : id === 'cardio-row-bike' ? 1 : 2, warmupSets: mainLift ? 2 : undefined,
      minReps: countsReps ? (mainLift ? 4 : 6) : undefined, maxReps: countsReps ? (mainLift ? 6 : 10) : undefined, rest: mainLift ? 180 : 90 }
  }),
}))

const weekDays = [[1,'Пн'],[2,'Вт'],[3,'Ср'],[4,'Чт'],[5,'Пт'],[6,'Сб'],[0,'Вс']] as const
const blankItem: PlanItem = { exerciseId: '', sets: 2, minReps: 6, maxReps: 10, rest: 90 }

export function workoutTemplate(workout: Workout): Program {
  return {
    id: newId(), title: workout.title, description: '', days: [], exercises: workout.exercises.map((exercise) => {
      const sets = exercise.sets.filter((set) => set.kind !== 'warmup')
      const counts = sets.map((set) => set.reps).filter((value): value is number => typeof value === 'number' && value > 0)
      return {
        exerciseId: exercise.exerciseId, sets: Math.min(20, Math.max(sets.length, 1)),
        warmupSets: Math.min(10, exercise.sets.filter(set => set.kind === 'warmup').length),
        minReps: counts.length ? Math.min(...counts) : undefined, maxReps: counts.length ? Math.max(...counts) : undefined,
        kg: sets.find((set) => set.kg !== undefined)?.kg, rest: exercise.rest,
        note: exercise.note, superset: exercise.superset,
      }
    }),
  }
}

function isProgram(value: unknown): value is Program {
  if (!value || typeof value !== 'object') return false
  const data = value as Program
  const count = (amount: unknown, min: number, max: number) => typeof amount === 'number' && Number.isInteger(amount) && amount >= min && amount <= max
  return typeof data.title === 'string' && data.title.trim().length > 0 && data.title.length <= 100
    && (data.coachDraft === undefined || typeof data.coachDraft === 'boolean')
    && (data.folder === undefined || (typeof data.folder === 'string' && data.folder.length <= 60))
    && typeof data.description === 'string' && data.description.length <= 1000 && Array.isArray(data.days)
    && data.days.length <= 7 && data.days.every((day) => count(day, 0, 6))
    && Array.isArray(data.exercises) && data.exercises.length >= 1 && data.exercises.length <= 40
    && data.exercises.every((item) => item && typeof item.exerciseId === 'string' && item.exerciseId.length <= 100
      && (item.note === undefined || (typeof item.note === 'string' && item.note.length <= 1000))
      && (item.superset === undefined || (typeof item.superset === 'string' && item.superset.length <= 30))
      && count(item.sets, 1, 20) && count(item.rest, 0, 900)
      && (item.warmupSets === undefined || count(item.warmupSets, 0, 10))
      && (item.minReps === undefined || count(item.minReps, 1, 999))
      && (item.maxReps === undefined || count(item.maxReps, item.minReps ?? 1, 999))
      && (item.kg === undefined || (typeof item.kg === 'number' && Number.isFinite(item.kg) && item.kg >= 0 && item.kg <= 2000)))
}

export function Programs({ start }: { start: (title: string, program?: Program) => void }) {
  const programs = useCollection<Program>('programs')
  const catalog = useExercises()
  const [editing, setEditing] = useState<Program | null>(null)
  const [cyclesOpen, setCyclesOpen] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [plan, setPlan] = useState<Program | null>(null)
  const [date, setDate] = useState(today())
  const [weeks, setWeeks] = useState(0)
  const [scheduling, setScheduling] = useState(false)
  const [message, setMessage] = useState('')
  const [folder, setFolder] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('title')
  const [picker, setPicker] = useState<number | null>(null)
  const [exerciseHistory, setExerciseHistory] = useState('')
  const dragged = useRef<number | null>(null)
  const folders = [...new Set(programs.map(item => item.folder?.trim()).filter(Boolean))].sort()
  const visible = [...programs.filter(item => !item.archived || showArchived), ...builtInPrograms]
    .filter(item => (!folder || (item.folder?.trim() || 'Без папки') === folder) &&
      normalizeExerciseSearch(item.title + ' ' + item.description).includes(normalizeExerciseSearch(query)))
  if (sort === 'title') visible.sort((a, b) => a.title.localeCompare(b.title, 'ru'))

  async function save(program: Program) {
    if (!isProgram(program) || program.exercises.some((item) => !catalog.some((exercise) => exercise.id === item.exerciseId))) {
      setMessage('Проверьте название, выберите упражнения и укажите допустимые диапазоны.')
      return
    }
    try {
      await putRecord('programs', { ...program, title: program.title.trim(), folder: program.folder?.trim() || undefined })
      setEditing(null)
      setMessage('Программа сохранена.')
    } catch {
      setMessage('Не удалось сохранить программу.')
    }
  }

  function updateItem(index: number, changes: Partial<PlanItem>) {
    setEditing((current) => current && ({ ...current, exercises: current.exercises.map((item, position) => position === index ? { ...item, ...changes } : item) }))
  }

  async function schedule(program: Program) {
    if (scheduling) return
    const dates = weeks ? scheduleDates(date, weeks, program.days) : scheduleDates(date, 1, [])
    if (!dates.length) { setMessage('Проверьте выбранную дату.'); return }
    setScheduling(true)
    try {
      const expected = await exportRecords()
      const existing = (expected.plannedWorkouts ?? []) as { id: string; date: string; programId?: string }[]
      const occupied = new Set(existing.filter(item => item.programId === program.id).map(item => item.date))
      const additions = dates.filter(day => !occupied.has(day)).map(day => ({
        id: newId(), date: day, title: program.title, notes: program.description, programId: program.id,
      }))
      if (additions.length) await importRecords({ plannedWorkouts: additions }, 'update', expected)
      setPlan(null)
      setMessage('Добавлено в календарь: ' + additions.length + '. Совпадений: ' + (dates.length - additions.length) + '.')
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Не удалось сохранить расписание.') }
    finally { setScheduling(false) }
  }

  function moveItem(from: number, to: number) {
    setEditing(current => {
      if (!current || from === to || to < 0 || to >= current.exercises.length) return current
      const exercises = [...current.exercises]
      const [item] = exercises.splice(from, 1)
      if (!item) return current
      exercises.splice(to, 0, item)
      return { ...current, exercises }
    })
  }

  async function importTemplate(file: File) {
    try {
      if (file.size > 200_000) throw Error()
      const value: unknown = JSON.parse(await file.text())
      if (!isProgram(value)) throw Error()
      if (value.exercises.some((item) => !catalog.some((exercise) => exercise.id === item.exerciseId))) {
        setMessage('Шаблон ссылается на упражнения, которых нет в этой библиотеке.')
        return
      }
      const { title, description, days, exercises, folder } = value
      setEditing({ id: newId(), title, description, days: [...new Set(days)], exercises, folder, coachDraft: value.coachDraft === true })
      setMessage('Проверьте шаблон и сохраните его.')
    } catch {
      setMessage('Не удалось прочитать шаблон программы.')
    }
  }

  function exportTemplate(program: Program) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(program, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'MAKAK_FIT_Program.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (cyclesOpen) return <TrainingCyclesPanel programs={builtInPrograms} onClose={() => setCyclesOpen(false)}/>
  if (exerciseHistory) return <Library initialExercise={exerciseHistory} historyFirst close={() => setExerciseHistory('')}/>
  if (editing && picker !== null) return <Library close={() => setPicker(null)} choose={exercise => {
    updateItem(picker, { exerciseId: exercise.id })
    setPicker(null)
  }}/>
  if (editing) return (
    <form className="panel stack" onSubmit={(event) => { event.preventDefault(); void save(editing) }}>
      <h1 className="workout-page-title">Программа тренировки</h1>
      <label className="field">Название <input required maxLength={100} value={editing.title}
        onChange={(event) => setEditing({ ...editing, title: event.target.value })} /></label>
      <label className="field">Описание <textarea maxLength={1000} value={editing.description}
        onChange={(event) => setEditing({ ...editing, description: event.target.value })} /></label>
      <label className="field">Папка<input maxLength={60} list="program-folders" value={editing.folder ?? ''} onChange={event => setEditing({ ...editing, folder: event.target.value })}/></label>
      <datalist id="program-folders">{folders.map(name => <option key={name} value={name}/>)}</datalist>
      <fieldset className="workout-fieldset"><legend>Дни занятий</legend><div className="row workout-actions">
        {weekDays.map(([id, label]) => <label className="row" key={id}><input type="checkbox" checked={editing.days.includes(id)}
          onChange={(event) => setEditing({ ...editing, days: event.target.checked ? [...editing.days, id] : editing.days.filter((day) => day !== id) })} />{label}</label>)}
      </div></fieldset>
      {editing.exercises.map((item, index) => (
        <fieldset className="workout-fieldset stack" key={index} onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault()
          if (dragged.current !== null) moveItem(dragged.current, index)
          dragged.current = null
        }}><legend>Упражнение {index + 1}</legend>
          <label className="field">Упражнение <select required value={item.exerciseId} onChange={(event) => updateItem(index, { exerciseId: event.target.value })}>
            <option value="">Выберите</option>{catalog.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
          <div className="row workout-actions">
            <span className="program-grip" draggable onDragStart={event => { dragged.current = index; event.dataTransfer.setData('text/plain', String(index)); event.dataTransfer.effectAllowed = 'move' }} onDragEnd={() => { dragged.current = null }} aria-hidden="true">⠿</span>
            <button type="button" className="btn" disabled={index === 0} onClick={() => moveItem(index, index - 1)} aria-label="Переместить упражнение вверх">↑</button>
            <button type="button" className="btn" disabled={index === editing.exercises.length - 1} onClick={() => moveItem(index, index + 1)} aria-label="Переместить упражнение вниз">↓</button>
            <button type="button" className="btn" onClick={() => setPicker(index)}>Поиск по библиотеке</button>
            {item.exerciseId && <button type="button" className="btn" onClick={() => setExerciseHistory(item.exerciseId)}>История</button>}
          </div>
          <div className="grid workout-form-grid">
            {([
              ['sets', 'Подходы', 1, 20, 1], ['minReps', 'От повторений', 1, 999, 1],
              ['warmupSets', 'Разминочные подходы', 0, 10, 1],
              ['maxReps', 'До повторений', item.minReps ?? 1, 999, 1], ['kg', 'Цель, кг', 0, 2000, 0.01],
              ['rest', 'Отдых, с', 0, 900, 1],
            ] as const).map(([field, label, min, max, step]) => (
              <label className="field" key={field}>{label} <input type="number" min={min} max={max} step={step}
                required={field === 'sets' || field === 'rest'} value={item[field] ?? ''}
                onChange={(event) => updateItem(index, { [field]: event.target.value === '' ? undefined : event.target.valueAsNumber })} /></label>
            ))}
          </div>
          <div className="grid workout-form-grid">
            <label className="field">Группа упражнений<input maxLength={30} value={item.superset ?? ''} onChange={event => updateItem(index, { superset: event.target.value })}/></label>
            <label className="field">Заметка<input maxLength={1000} value={item.note ?? ''} onChange={event => updateItem(index, { note: event.target.value })}/></label>
          </div>
          <button type="button" className="btn" onClick={() => {
            if (window.confirm('Удалить упражнение из шаблона?')) setEditing({ ...editing, exercises: editing.exercises.filter((_, position) => position !== index) })
          }}>Удалить упражнение</button>
        </fieldset>
      ))}
      <div className="row workout-actions">
        <button type="button" className="btn" disabled={editing.exercises.length >= 40}
          onClick={() => setEditing({ ...editing, exercises: [...editing.exercises, { ...blankItem }] })}>＋ Упражнение</button>
        <button className="btn primary">Сохранить</button>
        <button className="btn" type="button" onClick={() => setEditing(null)}>Отмена</button>
      </div>
      {message && <p role="status">{message}</p>}
    </form>
  )

  return (
    <section className="stack">
      <div className="panel stack">
        <h1 className="workout-page-title">Программы тренировок</h1>
        <div className="row workout-actions">
          <button className="btn" type="button" onClick={() => setCyclesOpen(true)}>Готовые многонедельные программы</button>
          <button className="btn primary" onClick={() => { setMessage(''); setEditing({ id: newId(), title: '', description: '', days: [], exercises: [{ ...blankItem }] }) }}>＋ Моя программа</button>
          <label className="field">Импорт шаблона <input type="file" accept=".json,application/json"
            onChange={(event) => { const file = event.target.files?.[0]; if (file) void importTemplate(file) }} /></label>
          <button className="btn" aria-pressed={showArchived} onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Скрыть архив' : 'Показать архив'}</button>
        </div>
        {message && <p role="status">{message}</p>}
        {plan && <form className="row workout-actions" onSubmit={(event) => {
          event.preventDefault()
          void schedule(plan)
        }}>
          <label className="field">Дата для «{plan.title}» <input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
          {plan.days.length > 0 && <label className="field">Повторять по дням программы<select value={weeks} onChange={event => setWeeks(Number(event.target.value))}>
            <option value={0}>Одна тренировка</option>{[1, 2, 4, 6, 8, 12].map(value => <option key={value} value={value}>{value} нед.</option>)}
          </select></label>}
          <button className="btn primary" disabled={scheduling}>Запланировать</button>
          <button className="btn" type="button" onClick={() => setPlan(null)}>Отмена</button>
        </form>}
      </div>
      <div className="panel grid workout-form-grid">
        <label className="field">Поиск программ<input type="search" value={query} onChange={event => setQuery(event.target.value)}/></label>
        <label className="field">Папка<select value={folder} onChange={event => setFolder(event.target.value)}>
          <option value="">Все папки</option><option>Без папки</option>{folders.filter(name => name !== 'Без папки').map(name => <option key={name}>{name}</option>)}
        </select></label>
        <label className="field">Порядок<select value={sort} onChange={event => setSort(event.target.value)}><option value="title">По названию</option><option value="saved">Свои перед готовыми</option></select></label>
      </div>
      {visible.length === 0 && <p className="empty">Шаблоны по этим условиям не найдены.</p>}
      <div className="grid workout-program-grid">
        {visible.map((program) => {
          const starter = program.id.startsWith('starter-')
          return (
            <article className="panel stack" key={program.id}>
              <div><p className="eyebrow">{starter ? 'Готовая программа' : program.archived ? 'Архив' : 'Моя программа'}</p><h3>{program.title}</h3>{program.folder && <small className="muted">{program.folder}</small>}</div>
              {program.description && <p className="muted">{program.description}</p>}
              <details><summary>Упражнения ({program.exercises.length})</summary>
                <ul>{program.exercises.map((item, index) => <li key={index}>
                  {catalog.find((exercise) => exercise.id === item.exerciseId)?.name ?? 'Упражнение удалено'} · {item.sets} подх.
                  {Boolean(item.warmupSets) && ' · разминка ' + item.warmupSets}
                  {item.minReps !== undefined && ` · ${item.minReps}${item.maxReps && item.minReps !== item.maxReps ? `–${item.maxReps}` : ''} повт.`}
                  {item.kg !== undefined && ` · ${item.kg} кг`} · {item.rest} с отдыха
                  {item.superset?.trim() && ` · группа ${item.superset.trim()}`}{item.note && ` · ${item.note}`}
                </li>)}</ul>
              </details>
              {program.days.length > 0 && <p className="muted">{weekDays.filter(([day]) => program.days.includes(day)).map(([, label]) => label).join(' · ')}</p>}
              <div className="row workout-actions">
                {!program.archived && <button className="btn primary" onClick={() => start(program.title, program)}>Начать</button>}
                {!program.archived && <button className="btn" onClick={() => { setWeeks(0); setPlan(program); window.scrollTo({ top: 0, behavior: 'instant' }) }}>В календарь</button>}
                {!starter && <button className="btn" onClick={() => { setMessage(''); setEditing(program) }}>Изменить</button>}
                <button className="btn" onClick={() => { setMessage(''); setEditing({ ...program, id: newId(), title: `${program.title} — копия`, archived: false }) }}>Дублировать</button>
                <button className="btn" onClick={() => exportTemplate(program)}>Экспорт</button>
                {!starter && <button className="btn" onClick={() => void putRecord('programs', { ...program, archived: !program.archived })
                  .catch(() => setMessage('Не удалось обновить программу.'))}>{program.archived ? 'Вернуть' : 'Архивировать'}</button>}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

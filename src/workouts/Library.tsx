import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { deleteRecord, newId, putRecord, useCollection } from '../store'
import { exerciseCatalog, exerciseMatches, modes } from './catalog'
import type { Exercise } from './catalog'
import type { Mode, WorkoutRow } from './engine'
import { ExerciseHistory } from './TrainingAnalytics'
import { ExerciseMotion } from './ExerciseMotion'
import { hasDemo } from './motion'

export function useExercises() {
  const personal = useCollection<Exercise>('exercises')
  return useMemo(() => [...exerciseCatalog, ...personal.filter(item => !builtIn.has(item.id))], [personal])
}

interface LibraryProps {
  choose?: (exercise: Exercise) => void
  close?: () => void
  initialExercise?: string
  historyFirst?: boolean
  openWorkout?: (id: string) => void
}

const builtIn = new Set(exerciseCatalog.map(item => item.id))
const muscles = Array.from(new Set(exerciseCatalog.map((exercise) => exercise.muscle))).sort()
const equipmentOptions = Array.from(new Set(exerciseCatalog.map((exercise) => exercise.equipment))).sort()
const emptyExercise: Exercise = {
  id: '', name: '', aliases: '', muscle: muscles[0], secondary: '', equipment: 'Без оборудования',
  mode: 'weight', level: 'Базовый', technique: '', mistakes: '', caution: '', notes: '',
}

export function Library({ choose, close, initialExercise = '', historyFirst = false, openWorkout }: LibraryProps) {
  const catalog = useExercises()
  const history = useCollection<WorkoutRow>('workouts')
  const saved = useCollection<{id: string; note?: string; favorite?: boolean}>('exerciseFavorites')
  const [query, setQuery] = useState('')
  const [muscle, setMuscle] = useState('')
  const [equipment, setEquipment] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(initialExercise)
  const [historyOpen, setHistoryOpen] = useState(historyFirst)
  const programs = useCollection<{id: string; exercises: { exerciseId: string }[]}>('programs')
  const [limit, setLimit] = useState(30)
  const [editing, setEditing] = useState<Exercise | null>(null)
  const [error, setError] = useState('')
  const lastResult = useMemo(() => {
  const result = new Map<string, number>()
  for (const row of history) {
    for (const exercise of row.data.exercises) {
      if (exercise.sets.some((set) => set.doneAt !== undefined)) {
        const time = row.data.endedAt ?? row.data.startedAt
        result.set(exercise.exerciseId, Math.max(time, result.get(exercise.exerciseId) ?? 0))
      }
    }
  }
  return result
  }, [history])
  const selected = catalog.find((exercise) => exercise.id === selectedId)
  const filtered = catalog.filter((exercise) => (
    (!muscle || exercise.muscle === muscle)
    && (!equipment || exercise.equipment === equipment)
    && (filter !== 'favorites' || saved.some((favorite) => favorite.id === exercise.id && favorite.favorite))
    && (filter !== 'recent' || lastResult.has(exercise.id))
    && (filter !== 'animated' || hasDemo(exercise.id))
    && exerciseMatches(exercise, query)
  ))
  if (filter === 'recent') filtered.sort((a, b) => (lastResult.get(b.id) ?? 0) - (lastResult.get(a.id) ?? 0))

  function changeFilters(change: () => void) {
    setLimit(30)
    change()
  }

  async function saveExercise(event: FormEvent) {
    event.preventDefault()
    if (!editing?.name.trim()) return
    try {
      const row = { ...editing, id: editing.id || `custom-${newId()}`, name: editing.name.trim() }
      await putRecord('exercises', row)
      setEditing(null)
      setSelectedId(row.id)
    } catch {
      setError('Не удалось сохранить упражнение.')
    }
  }

  if (editing) return (
    <form className="panel stack" onSubmit={(event) => void saveExercise(event)}>
      <h1 className="workout-page-title">{editing.id ? 'Изменить упражнение' : 'Новое упражнение'}</h1>
      <div className="grid workout-form-grid">
        <label className="field">Название <input required maxLength={100} value={editing.name}
          onChange={(event) => setEditing({ ...editing, name: event.target.value })} /></label>
        <label className="field">Другое название <input maxLength={180} value={editing.aliases}
          onChange={(event) => setEditing({ ...editing, aliases: event.target.value })} /></label>
        <label className="field">Мышцы <select value={editing.muscle}
          onChange={(event) => setEditing({ ...editing, muscle: event.target.value })}>
          {muscles.map((name) => <option key={name}>{name}</option>)}</select></label>
        <label className="field">Дополнительные мышцы <input maxLength={180} value={editing.secondary}
          onChange={(event) => setEditing({ ...editing, secondary: event.target.value })} /></label>
        <label className="field">Оборудование <select value={editing.equipment}
          onChange={(event) => setEditing({ ...editing, equipment: event.target.value })}>
          {equipmentOptions.map((name) => <option key={name}>{name}</option>)}</select></label>
        <label className="field">Тип нагрузки <select value={editing.mode}
          onChange={(event) => setEditing({ ...editing, mode: event.target.value as Mode })}>
          {Object.entries(modes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="field">Сложность <select value={editing.level} onChange={(event) => setEditing({ ...editing, level: event.target.value })}>
          <option>Базовый</option><option>Средний</option><option>Продвинутый</option>
        </select></label>
        <label className="field">Изображение упражнения <input type="file" accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (!file) return
            if (file.size > 1_000_000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
              setError('Выберите PNG, JPEG или WebP размером до 1 МБ.')
              return
            }
            const reader = new FileReader()
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                const image = reader.result
                setEditing((previous) => previous ? { ...previous, image } : previous)
                setError('')
              }
            }
            reader.onerror = () => setError('Не удалось открыть изображение.')
            reader.readAsDataURL(file)
          }} /></label>
      </div>
      {editing.image && <button className="btn" type="button" onClick={() => setEditing({ ...editing, image: undefined })}>Убрать изображение</button>}
      {([
        ['technique', 'Техника'], ['mistakes', 'Частые ошибки'],
        ['caution', 'Предосторожности'], ['notes', 'Заметка'],
      ] as const).map(([key, title]) => (
        <label className="field" key={key}>{title}<textarea maxLength={1200} value={editing[key] ?? ''}
          onChange={(event) => setEditing({ ...editing, [key]: event.target.value })} /></label>
      ))}
      {error && <p role="alert">{error}</p>}
      <div className="row workout-actions">
        <button className="btn primary">Сохранить</button>
        <button className="btn" type="button" onClick={() => setEditing(null)}>Отмена</button>
      </div>
    </form>
  )

  if (selected) {
    const savedDetails = saved.find((favorite) => favorite.id === selected.id)
    const alternatives = catalog.filter((exercise) => exercise.muscle === selected.muscle && exercise.mode === selected.mode
      && exercise.id !== selected.id).slice(0, 3)
    const imageIsRaster = selected.image && /^data:image\/(png|jpeg|webp);base64,/.test(selected.image)
    return (
      <section className="panel stack">
        <div className="row workout-actions">
          <button className="btn" onClick={() => { setSelectedId(''); setHistoryOpen(false) }}>← К упражнениям</button>
          {close && <button className="btn" onClick={close}>Закрыть</button>}
          {choose && <button className="btn primary" onClick={() => choose(selected)}>Выбрать</button>}
          {selected.id.startsWith('custom-') && <button className="btn" onClick={() => setEditing(selected)}>Изменить</button>}
          <button className="btn" aria-pressed={Boolean(savedDetails?.favorite)}
            onClick={() => void putRecord('exerciseFavorites', { ...savedDetails, id: selected.id, favorite: !savedDetails?.favorite })
              .catch(() => setError('Не удалось сохранить избранное.'))}>
            {savedDetails?.favorite ? '★ В избранном' : '☆ В избранное'}
          </button>
        </div>
        <div>
          <p className="eyebrow">{selected.muscle}</p>
          <h1 className="workout-page-title">{selected.name}</h1>
          {selected.aliases && <p className="muted">{selected.aliases}</p>}
        </div>
        <button className="btn align-start" aria-expanded={historyOpen} onClick={() => setHistoryOpen(value => !value)}>{historyOpen ? 'Скрыть историю упражнения' : 'История упражнения'}</button>
        {historyOpen && <ExerciseHistory key={'history-' + selected.id} exercise={selected} history={history} openWorkout={openWorkout}/>}
        {hasDemo(selected.id) ? <ExerciseMotion key={'motion-' + selected.id} exerciseId={selected.id}/> : <p className="muted">Для этого упражнения пока нет отдельной анимации. Используйте описание техники.</p>}
        {imageIsRaster && <img className="exercise-image" src={selected.image} alt={selected.name} />}
        <p>{[selected.equipment, selected.movement, selected.level, modes[selected.mode]].filter(Boolean).join(' · ')}</p>
        {selected.secondary && <p><strong>Дополнительная нагрузка</strong> {selected.secondary}</p>}
        {selected.technique && <p><strong>Техника</strong> {selected.technique}</p>}
        {selected.mistakes && <p><strong>Частые ошибки</strong> {selected.mistakes}</p>}
        {selected.caution && <p><strong>Предосторожности</strong> {selected.caution}</p>}
        {selected.notes && <p>{selected.notes}</p>}
        <form className="row workout-actions" key={'note-' + selected.id} onSubmit={(event) => {
          event.preventDefault()
          const note = String(new FormData(event.currentTarget).get('note') ?? '').trim()
          void putRecord('exerciseFavorites', { ...savedDetails, id: selected.id, note })
            .then(() => setError('Заметка сохранена.')).catch(() => setError('Не удалось сохранить заметку.'))
        }}>
          <label className="field">Личная заметка <input name="note" maxLength={1000} defaultValue={savedDetails?.note} /></label>
          <button className="btn">Сохранить заметку</button>
        </form>
        <h3>Альтернативы</h3>
        <div className="row workout-actions">{alternatives.map((exercise) => (
          <button className="btn" key={exercise.id} onClick={() => setSelectedId(exercise.id)}>{exercise.name}</button>
        ))}</div>
        {selected.id.startsWith('custom-') && <button className="btn danger" onClick={() => {
          if (programs.some(program => program.exercises.some(item => item.exerciseId === selected.id))) {
            setError('Сначала замените упражнение в связанных программах.'); return
          }
          if (window.confirm('Удалить упражнение из личной библиотеки? Тренировки сохранятся.')) {
            void deleteRecord('exercises', selected.id).then(() => setSelectedId('')).catch(() => setError('Не удалось удалить упражнение.'))
          }
        }}>Удалить упражнение</button>}
        {error && <p role="status">{error}</p>}
      </section>
    )
  }

  return (
    <section className="panel stack">
      <div className="row workout-heading">
        <div><h1 className="workout-page-title">{choose ? 'Выбрать упражнение' : 'Библиотека упражнений'}</h1></div>
        <div className="row workout-actions">
          <button className="btn" onClick={() => setEditing(emptyExercise)}>＋ Своё упражнение</button>
          {close && <button className="btn" onClick={close}>Закрыть</button>}
        </div>
      </div>
      <div className="grid workout-form-grid">
        <label className="field">Поиск <input placeholder="Например, жим или планка" type="search" value={query}
          onChange={(event) => changeFilters(() => setQuery(event.target.value))} /></label>
        <label className="field">Группа мышц <select value={muscle} onChange={(event) => changeFilters(() => setMuscle(event.target.value))}>
          <option value="">Все группы</option>{muscles.map((name) => <option key={name}>{name}</option>)}
        </select></label>
        <label className="field">Оборудование <select value={equipment}
          onChange={(event) => changeFilters(() => setEquipment(event.target.value))}>
          <option value="">Любое</option>{equipmentOptions.map((name) => <option key={name}>{name}</option>)}
        </select></label>
        <label className="field">Подборка <select value={filter} onChange={(event) => changeFilters(() => setFilter(event.target.value))}>
          <option value="all">Все упражнения</option><option value="animated">С демонстрацией</option><option value="favorites">Избранные</option><option value="recent">Недавно выполненные</option>
        </select></label>
      </div>
      <p className="muted">Найдено {filtered.length}</p>
      <div className="workout-exercise-list">
        {filtered.slice(0, limit).map((exercise) => (
          <div className="row workout-heading workout-list-row" key={exercise.id}>
            <button type="button" className="workout-text-button" onClick={() => setSelectedId(exercise.id)}>
              <span className="exercise-list-copy"><strong>{exercise.name}</strong>
              <span className="muted">{exercise.muscle} · {exercise.equipment}{hasDemo(exercise.id) && <span className="motion-inline"> · MOTION</span>}</span></span>
              <img className="exercise-thumb" src={import.meta.env.BASE_URL + 'brand/emblem.webp'} alt="" loading="lazy"/>
            </button>
            {choose && <button className="btn" onClick={() => choose(exercise)} aria-label={`Выбрать: ${exercise.name}`}>＋</button>}
          </div>
        ))}
      </div>
      {!filtered.length && <p className="empty">Упражнения по этим условиям не найдены.</p>}
      {filtered.length > limit && <button className="btn" onClick={() => setLimit(limit + 30)}>Показать ещё</button>}
    </section>
  )
}

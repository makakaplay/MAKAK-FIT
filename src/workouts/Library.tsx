import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { deleteRecord, newId, putRecord, useCollection } from '../store'
import { exerciseAlternatives, exerciseCatalog, exerciseSearchText, modes, normalizeExerciseSearch } from './catalog'
import type { Exercise } from './catalog'
import type { Mode, WorkoutRow } from './engine'
import { ExerciseHistory } from './TrainingAnalytics'
import { ExerciseMotion } from './ExerciseMotion'
import { Camera, Check, ChevronDown, Dumbbell, Heart, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import { hasStudioMotion } from './studio/routines'
import { equipmentMatch, equipmentPhoto, equipmentPhotos, licenseUrls, muscleSprite, muscleTiles, photoAsset, photoUrl, previewStyle, spriteStyle } from './studio/visuals'

export function useExercises() {
  const personal = useCollection<Exercise>('exercises')
  return useMemo(() => [...exerciseCatalog, ...personal.filter(item => !builtIn.has(item.id))], [personal])
}

interface LibraryProps {
  choose?: (exercise: Exercise) => void
  close?: () => void
  initialExercise?: string
  historyFirst?: boolean
  alternativeFor?: string
  openWorkout?: (id: string) => void
}

const builtIn = new Set(exerciseCatalog.map(item => item.id))
const muscles = Array.from(new Set(exerciseCatalog.map((exercise) => exercise.muscle))).sort()
const equipmentOptions = Array.from(new Set(exerciseCatalog.map((exercise) => exercise.equipment))).sort()
const emptyExercise: Exercise = {
  id: '', name: '', aliases: '', muscle: muscles[0], secondary: '', equipment: 'Без оборудования',
  mode: 'weight', level: 'Базовый', technique: '', mistakes: '', caution: '', notes: '',
}

export function Library({ choose, close, initialExercise = '', historyFirst = false, alternativeFor, openWorkout }: LibraryProps) {
  const catalog = useExercises()
  const history = useCollection<WorkoutRow>('workouts')
  const saved = useCollection<{id: string; note?: string; favorite?: boolean}>('exerciseFavorites')
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [showAllGroups, setShowAllGroups] = useState(false)
  const [equipmentVisible, setEquipmentVisible] = useState(false)
  const [photoFilter, setPhotoFilter] = useState('')
  const [equipment, setEquipment] = useState('')
  const [level, setLevel] = useState('')
  const [mode, setMode] = useState('')
  const [movement, setMovement] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(initialExercise)
  const [historyOpen, setHistoryOpen] = useState(historyFirst)
  const programs = useCollection<{id: string; exercises: { exerciseId: string }[]}>('programs')
  const [limit, setLimit] = useState(30)
  const [editing, setEditing] = useState<Exercise | null>(null)
  const [error, setError] = useState('')
  const usage = useMemo(() => {
    const result = new Map<string, { last: number; count: number }>()
    for (const row of history) {
      const completed = new Set(row.data.exercises.filter(item => item.sets.some(set => set.doneAt !== undefined)).map(item => item.exerciseId))
      for (const id of completed) {
        const previous = result.get(id)
        const time = row.data.endedAt ?? row.data.startedAt
        result.set(id, { last: Math.max(time, previous?.last ?? 0), count: (previous?.count ?? 0) + 1 })
      }
    }
    return result
  }, [history])
  const selected = catalog.find(exercise => exercise.id === selectedId)
  const activeGroup=muscleTiles.find(tile=>tile.id===group)
  const activePhoto=equipmentPhotos.find(photo=>photo.id===photoFilter)
  const activeMuscles: readonly string[] | undefined=activeGroup?.muscles
  const favorites = useMemo(()=>new Set(saved.filter(item=>item.favorite).map(item=>item.id)),[saved])
  const searchIndex = useMemo(() => catalog.map(item => ({ item, text: exerciseSearchText(item) })), [catalog])
  const movementOptions = useMemo(() => [...new Set(catalog.flatMap(item => item.movement ? [item.movement] : []))].sort(), [catalog])
  const alternatives = useMemo(() => {
    const base = catalog.find(item => item.id === alternativeFor)
    return base ? exerciseAlternatives(catalog, base).slice(0, 4) : []
  }, [alternativeFor, catalog])
  const filtered = useMemo(()=>{
    const words = normalizeExerciseSearch(query).split(' ')
    const result = searchIndex.filter(({ item: exercise, text }) => (
      exercise.id !== alternativeFor
      && (!activeMuscles || activeMuscles.includes(exercise.muscle))
      && (!equipment || exercise.equipment === equipment)
      && (!level || exercise.level === level)
      && (!mode || exercise.mode === mode)
      && (!movement || exercise.movement === movement)
      && (!photoFilter || equipmentMatch(exercise,photoFilter))
      && (filter !== 'favorites' || favorites.has(exercise.id))
      && (!['recent', 'frequent'].includes(filter) || usage.has(exercise.id))
      && (filter !== 'animated' || hasStudioMotion(exercise.id))
      && words.every(word => text.includes(word))
    )).map(({ item }) => item)
    if (filter === 'recent') result.sort((a, b) => (usage.get(b.id)?.last ?? 0) - (usage.get(a.id)?.last ?? 0))
    if (filter === 'frequent') result.sort((a, b) => (usage.get(b.id)?.count ?? 0) - (usage.get(a.id)?.count ?? 0))
    return result
  }, [activeMuscles, alternativeFor, searchIndex, equipment, favorites, filter, usage, photoFilter, query, level, mode, movement])
  const counts=useMemo(()=>{
    const values=new Map<string,number>()
    for(const entry of catalog)values.set(entry.muscle,(values.get(entry.muscle)??0)+1)
    return values
  },[catalog])

  function changeFilters(change: () => void) {
    setLimit(30)
    change()
  }

  function openExercise(id: string) {
    setSelectedId(id)
    setHistoryOpen(false)
    setError('')
    if(id)window.scrollTo({top:0,behavior:'instant'})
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
        ['setup', 'Исходное положение'], ['technique', 'Техника'], ['breathing', 'Дыхание'], ['mistakes', 'Частые ошибки'],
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
    const related = exerciseAlternatives(catalog, selected).filter(item => item.id !== alternativeFor).slice(0, 3)
    const imageIsRaster = selected.image && /^data:image\/(png|jpeg|webp);base64,/.test(selected.image)
    const photo=equipmentPhoto(selected)
    return (
      <section className="panel stack exercise-detail">
        <div className="row workout-actions">
          <button className="btn" onClick={() => openExercise('')}>← К упражнениям</button>
          {close && <button className="btn" onClick={close}>Закрыть</button>}
          {choose && selected.id !== alternativeFor && <button className="btn primary" onClick={() => choose(selected)}>Выбрать</button>}
          {selected.id.startsWith('custom-') && <button className="btn" onClick={() => setEditing(selected)}>Изменить</button>}
          <button className="btn" aria-pressed={Boolean(savedDetails?.favorite)}
            onClick={() => void putRecord('exerciseFavorites', { ...savedDetails, id: selected.id, favorite: !savedDetails?.favorite })
              .catch(() => setError('Не удалось сохранить избранное.'))}>
            {savedDetails?.favorite ? '★ В избранном' : '☆ В избранное'}
          </button>
        </div>
        <header className="exercise-detail-title">
          <h1 className="workout-page-title">{selected.name}</h1>
          {(selected.englishName || selected.aliases) && <p className="muted">{selected.englishName || selected.aliases}</p>}
          <div className="row exercise-attributes"><span>{selected.muscle}</span><span>{selected.equipment}</span><span>{modes[selected.mode]}</span></div>
        </header>
        <div className="row workout-actions">
          <button className="btn align-start" aria-expanded={historyOpen} onClick={() => setHistoryOpen(value => !value)}>{historyOpen ? 'Скрыть историю упражнения' : 'История упражнения'}</button>
          {photo&&<button type="button" className="btn" onClick={()=>document.getElementById('exercise-gear-photo')?.scrollIntoView({block:'center'})}><Camera size={16} aria-hidden/> Фото оборудования</button>}
        </div>
        {historyOpen && <ExerciseHistory key={'history-' + selected.id} exercise={selected} history={history} openWorkout={openWorkout}/>}
        <div className="exercise-detail-grid">
          {hasStudioMotion(selected.id) ? <ExerciseMotion key={'motion-' + selected.id} exercise={selected}/> :
            <div className="exercise-no-motion">
              {imageIsRaster && <img className="exercise-image" src={selected.image} alt={selected.name}/>}
              <strong>Текстовая техника</strong>
              <p className="muted">3D-демонстрация для этого упражнения ещё в работе.</p>
            </div>}
          <div className="exercise-reference stack">
            {photo ? <figure id="exercise-gear-photo" className="exercise-gear-card">
              <img src={photoAsset(photo)} alt={photo.name} loading="lazy" decoding="async"/>
              <figcaption><strong>{photo.name}</strong><PhotoCredit photo={photo}/></figcaption>
            </figure> : <div className="row exercise-gear-name"><Dumbbell size={19} aria-hidden/><strong>{selected.equipment}</strong></div>}
            {selected.setup && <div className="exercise-instruction"><h2>Исходное положение</h2><p>{selected.setup}</p></div>}
            {selected.technique && <div className="exercise-instruction"><h2>Как выполнять</h2><p>{selected.technique}</p></div>}
            {selected.breathing && <div className="exercise-instruction"><h2>Дыхание</h2><p>{selected.breathing}</p></div>}
            {selected.mistakes && <details><summary>Частые ошибки</summary><p>{selected.mistakes}</p></details>}
            {selected.caution && <details><summary>Предосторожности</summary><p>{selected.caution}</p></details>}
          </div>
        </div>
        <p>{[selected.equipment, selected.movement, selected.level, modes[selected.mode]].filter(Boolean).join(' · ')}</p>
        {selected.secondary && <p><strong>Дополнительная нагрузка</strong> {selected.secondary}</p>}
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
        <div className="row workout-actions">{related.map((exercise) => (
          <button className="btn" key={exercise.id} onClick={() => openExercise(exercise.id)}>{exercise.name}</button>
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
    <section className="panel stack exercise-library">
      <div className="row workout-heading exercise-library-heading">
        <h1 className="workout-page-title">{choose ? 'Выбрать упражнение' : 'Библиотека упражнений'}</h1>
        <div className="row workout-actions">
          <button type="button" className="btn" onClick={() => setEditing(emptyExercise)}><Plus size={17} aria-hidden/> Своё упражнение</button>
          {close && <button className="btn" onClick={close}>Закрыть</button>}
        </div>
      </div>
      {choose && alternatives.length > 0 && <div className="stack">
        <h2>Быстрая замена</h2>
        <div className="row workout-actions">{alternatives.map(item =>
          <button type="button" className="btn" key={item.id} onClick={() => choose(item)}>{item.name}</button>)}</div>
      </div>}
      <div className="exercise-finder">
        <label className="exercise-search"><Search size={20} aria-hidden/>
          <input aria-label="Поиск" placeholder="Поиск упражнения, мышцы или тренажёра" type="search" value={query}
            onChange={(event) => changeFilters(() => setQuery(event.target.value))} />
        </label>
        <button type="button" className="btn exercise-filter-toggle" aria-expanded={equipmentVisible} onClick={()=>setEquipmentVisible(!equipmentVisible)}>
          <SlidersHorizontal size={17} aria-hidden/> Оборудование{activePhoto||equipment ? <strong aria-label="Выбран фильтр">•</strong>:null}
        </button>
      </div>
      <details>
        <summary>Сложность, движение и тип нагрузки</summary>
        <div className="grid workout-form-grid">
          <label className="field">Сложность<select value={level} onChange={event => changeFilters(() => setLevel(event.target.value))}>
            <option value="">Любая</option>{['Базовый', 'Средний', 'Продвинутый'].map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label className="field">Тип движения<select value={movement} onChange={event => changeFilters(() => setMovement(event.target.value))}>
            <option value="">Любой</option>{movementOptions.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label className="field">Тип нагрузки<select value={mode} onChange={event => changeFilters(() => setMode(event.target.value))}>
            <option value="">Любой</option>{Object.entries(modes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
        </div>
      </details>

      <section className="stack exercise-filter-section" aria-label="Группы мышц">
        <div className="row between exercise-filter-heading"><h2>Группы мышц</h2>
          {group && <button type="button" className="btn subtle" onClick={()=>changeFilters(()=>setGroup(''))}><X size={15} aria-hidden/> Все группы</button>}
        </div>
        <div className="exercise-muscle-grid">
          {muscleTiles.map((tile,index) => (index<7||showAllGroups||tile.id===group) &&
            <button type="button" className="exercise-muscle-tile" key={tile.id} aria-pressed={group===tile.id}
              onClick={()=>changeFilters(()=>setGroup(current=>current===tile.id?'':tile.id))}>
              <span className="exercise-muscle-image" aria-hidden style={spriteStyle(index,muscleSprite,'muscle-groups')}/>
              <strong>{tile.label}</strong>
              <small>{tile.muscles.reduce((sum,muscle)=>sum+(counts.get(muscle)??0),0)}</small>
              {group===tile.id&&<i><Check size={14} aria-hidden/></i>}
            </button>
          )}
        </div>
        <button type="button" className="btn subtle exercise-more-groups" aria-expanded={showAllGroups} onClick={()=>setShowAllGroups(value=>!value)}>
          {showAllGroups?'Свернуть группы':'Все группы мышц'} <ChevronDown size={16} aria-hidden/>
        </button>
      </section>

      {equipmentVisible&&<section className="stack exercise-filter-section exercise-photo-filter" aria-label="Фильтр по оборудованию">
        <div className="row between exercise-filter-heading"><h2>По оборудованию</h2>
          {(photoFilter||equipment)&&<button type="button" className="btn subtle" onClick={()=>changeFilters(()=>{setPhotoFilter('');setEquipment('')})}>Сбросить</button>}
        </div>
        <div className="exercise-photo-grid">{equipmentPhotos.map(photo=><button type="button" className="exercise-photo-tile" key={photo.id}
          aria-pressed={photoFilter===photo.id} onClick={()=>changeFilters(()=>{setEquipment('');setPhotoFilter(current=>current===photo.id?'':photo.id)})}>
          <img src={photoAsset(photo)} alt="" decoding="async"/><strong>{photo.name}</strong>
        </button>)}</div>
        <label className="field exercise-gear-select">Всё оборудование<select value={equipment} onChange={event=>changeFilters(()=>{setPhotoFilter('');setEquipment(event.target.value)})}>
          <option value="">Любое</option>{equipmentOptions.map(name=><option key={name}>{name}</option>)}
        </select></label>
        <details className="exercise-photo-credits"><summary>Авторы фотографий</summary><ul>{equipmentPhotos.map(photo=><li key={photo.id}>{photo.name} · <PhotoCredit photo={photo}/></li>)}</ul></details>
      </section>}

      <div className="row between exercise-results-title">
        <div><h2>{activeGroup?.label ?? activePhoto?.name ?? 'Упражнения'}</h2><p className="muted" aria-live="polite">Найдено {filtered.length}</p></div>
        <label className="field exercise-collection-select">Подборка<select value={filter} onChange={event=>changeFilters(()=>setFilter(event.target.value))}>
          <option value="all">Все упражнения</option><option value="animated">С демонстрацией</option><option value="favorites">Избранные</option><option value="recent">Недавно выполненные</option><option value="frequent">Часто выполняемые</option>
        </select></label>
      </div>
      {(activeGroup||activePhoto||equipment)&&<div className="row workout-actions exercise-applied-filters">
        {activeGroup&&<button type="button" className="chip selected" onClick={()=>changeFilters(()=>setGroup(''))}>{activeGroup.label} ×</button>}
        {(activePhoto||equipment)&&<button type="button" className="chip selected" onClick={()=>changeFilters(()=>{setPhotoFilter('');setEquipment('')})}>{activePhoto?.name??equipment} ×</button>}
      </div>}
      <div className="exercise-card-list">
        {filtered.slice(0,limit).map(exercise=>{
          const style=previewStyle(exercise.id)
          const index=muscleTiles.findIndex(tile=>(tile.muscles as readonly string[]).includes(exercise.muscle))
          return <div className="exercise-result-card" key={exercise.id}>
            <button type="button" className="exercise-result-open" onClick={()=>openExercise(exercise.id)}>
              <span className="exercise-result-image" aria-hidden style={style??(index<0?undefined:spriteStyle(index,muscleSprite,'muscle-groups'))}>
                {!style&&index<0&&<Dumbbell size={23}/>}
              </span>
              <span className="exercise-result-copy"><strong>{exercise.name}</strong>
                <span>{exercise.muscle} · {exercise.equipment}</span>
                {style&&<small>3D</small>}
              </span>
            </button>
            {choose ? <button type="button" className="btn exercise-result-action" onClick={()=>choose(exercise)} aria-label={`Выбрать: ${exercise.name}`}><Plus size={20} aria-hidden/></button> :
              <button type="button" className="btn exercise-result-action exercise-favorite" aria-label={`Избранное: ${exercise.name}`} aria-pressed={favorites.has(exercise.id)}
                onClick={()=>void putRecord('exerciseFavorites',{...saved.find(item=>item.id===exercise.id),id:exercise.id,favorite:!favorites.has(exercise.id)})
                  .catch(()=>setError('Не удалось сохранить избранное.'))}><Heart size={19} aria-hidden fill={favorites.has(exercise.id)?'currentColor':'none'}/></button>}
          </div>
        })}
      </div>
      {error&&<p role="status">{error}</p>}
      {!filtered.length&&<p className="empty">Упражнения по этим условиям не найдены.</p>}
      {filtered.length>limit&&<button type="button" className="btn" onClick={()=>setLimit(limit+30)}>Показать ещё</button>}
    </section>
  )
}

function PhotoCredit({photo}:{photo:(typeof equipmentPhotos)[number]}){
  return <small className="exercise-credit"><Camera size={13} aria-hidden/> <a href={photoUrl(photo)} target="_blank" rel="noreferrer">{photo.author}</a> · <a href={licenseUrls[photo.license]} target="_blank" rel="noreferrer">{photo.license}</a></small>
}

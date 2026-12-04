import { useMemo, useState } from 'react';
import type { HealthRecord } from '../devices';
import { useCoach } from '../workouts/Coach';
import { RecoveryContext } from './RecoveryPro';
import { AdvancedPanels } from './AdvancedPanels';
import { newId, patchRecord, putRecord, today, useCollection } from '../store';
import { activeSeconds, computeRecords, recordLabels, sessionTotals, type PersonalRecord, type WorkoutRow } from '../workouts/engine';
import { DateField, Empty, JournalForm, Remove, Section, Spark, num, stringValue, useJournalSettings, type Point } from './common';
import {
  average, combinedSleep, descending, formatDate, formatMinutes, groupDates, hideEnergy, privateChart, totals,
  type BodyEntry, type CycleEntry, type JournalProfile, type MealEntry, type PlannedWorkout, type SleepEntry, type WaterEntry, type WellbeingEntry,
} from './model';

type Props = { navigate: (page: string) => void; initialDate?: string };
const periods = [[1, 'День'], [7, 'Неделя'], [30, 'Месяц'], [90, '3 месяца'], [180, 'Полгода'], [365, 'Год'], ['all', 'Всё время'], ['custom', 'Свой период']] as const;
type Period = typeof periods[number][0];
const clock = () => new Date();
const weightFactor = 2.2046226218;

function daysAgo(days: number) {
  const date = clock();
  date.setDate(date.getDate() - days);
  return today(date);
}

function useSleep() {
  const manual = useCollection<SleepEntry>('sleep');
  const health = useCollection<HealthRecord>('healthRecords');
  return useMemo(() => combinedSleep(manual, health), [manual, health]);
}

function pointsFor<T extends { date: string }>(rows: T[], value: (entries: T[]) => number | undefined): Point[] {
  return [...groupDates(descending(rows)).entries()].reverse().flatMap(([date, entries]) => {
    const result = value(entries);
    return result === undefined ? [] : [{ date, value: result }];
  });
}

function Facts({ facts }: { facts: { label: string; value: string | number }[] }) {
  return <div className="journey-facts">{facts.map(fact => <div key={fact.label}><small>{fact.label}</small><strong>{fact.value}</strong></div>)}</div>;
}

export function Progress({ navigate }: Props) {
  const workouts = useCollection<WorkoutRow>('workouts');
  const meals = useCollection<MealEntry>('nutrition');
  const water = useCollection<WaterEntry>('water');
  const sleeps = useSleep();
  const wellbeing = useCollection<WellbeingEntry>('wellbeing');
  const measurements = useCollection<BodyEntry>('bodyMeasurements');
  const manualRecords = useCollection<PersonalRecord>('manualRecords');
  const profile = useCollection<JournalProfile>('profile')[0];
  const { settings } = useJournalSettings();
  const [period, setPeriod] = useState<Period>(7);
  const [start, setStart] = useState(() => daysAgo(6));
  const [end, setEnd] = useState(today);
  const [lift, setLift] = useState('');
  const hidden = hideEnergy(profile, settings.hideCalories);
  const hiddenBody = privateChart(profile, settings.hideBodyCharts);
  const imperial = profile?.units === 'imperial';
  const weightLabel = (value: number) => num.format(imperial ? value * weightFactor : value) + (imperial ? ' фунт.' : ' кг');
  const first = typeof period === 'number' ? daysAgo(period - 1) : period === 'all' ? '0000-01-01' : start;
  const last = period === 'custom' ? end : today();
  const within = <T extends { date: string }>(rows: T[]) => rows.filter(row => row.date >= first && row.date <= last);
  const sessions = within(workouts);
  const loggedMeals = within(meals);
  const loggedWater = within(water);
  const loggedSleep = within(sleeps).filter(row => row.kind === 'night');
  const scores = within(wellbeing);
  const loggedWeights = within(measurements);
  const workoutTotals = sessions.map(row => sessionTotals(row.data)).reduce(
    (sum, values) => ({ completed: sum.completed + values.completed, reps: sum.reps + values.reps, volume: sum.volume + values.volume }),
    { completed: 0, reps: 0, volume: 0 },
  );
  const trainingMinutes = sessions.reduce((sum, row) => sum + activeSeconds(row.data, row.data.endedAt ?? row.data.startedAt) / 60, 0);
  const exerciseNames = new Map<string, string>();
  const muscles = new Map<string, number>();
  for (const { data } of sessions) {
    for (const exercise of data.exercises) {
      const completed = exercise.sets.filter(set => set.doneAt !== undefined && set.kind !== 'warmup');
      if (!completed.length) continue;
      if (completed.some(set => (set.kg ?? 0) > 0)) exerciseNames.set(exercise.exerciseId, exercise.name);
      muscles.set(exercise.muscle, (muscles.get(exercise.muscle) ?? 0) + completed.length);
    }
  }
  const liftId = exerciseNames.has(lift) ? lift : exerciseNames.keys().next().value;
  const bestWeights = pointsFor(sessions, rows => {
    const values = rows.flatMap(row => row.data.exercises
      .filter(exercise => exercise.exerciseId === liftId)
      .flatMap(exercise => exercise.sets.filter(set => set.doneAt !== undefined && set.kind !== 'warmup' && (set.kg ?? 0) > 0)
        .map(set => set.kg!)));
    return values.length ? Math.max(...values) : undefined;
  });
  const sleepPoints = pointsFor(loggedSleep, rows => rows.reduce((sum, row) => sum + row.minutes, 0));
  const averageSleep = average(sleepPoints.map(point => point.value));
  const mealDays = groupDates(loggedMeals).size;
  const food = totals(loggedMeals);
  const waterPoints = pointsFor(loggedWater, rows => rows.reduce((sum, row) => sum + row.ml, 0));
  const latestRecords = within(computeRecords(workouts, manualRecords));
  return <div className="stack journey">
    <Section title="Период статистики">
      <div className="journey-tabs" role="group" aria-label="Период статистики">
        {periods.map(([key, label]) => <button className="btn" type="button" aria-pressed={period === key} key={key} onClick={() => setPeriod(key)}>{label}</button>)}
      </div>
      {period === 'custom' && <div className="journey-fields">
        <DateField value={start} onChange={setStart} label="С даты" /><DateField value={end} onChange={setEnd} label="По дату" />
      </div>}
      {first > last && <p className="journey-error" role="alert">Начальная дата должна быть раньше конечной или совпадать с ней.</p>}
    </Section>
    {first <= last && <AdvancedPanels range={{start:first,end:last}} history={workouts} logs={sleeps} wellbeing={wellbeing} meals={meals} water={water} hideCalories={hidden}/>}
    <div className="journey-analytics-grid">
      <Section title="Тренировки" actions={<button className="btn" onClick={() => navigate('workouts')}>История</button>}>
        {sessions.length ? <>
          <Facts facts={[
            { label: 'Тренировок', value: sessions.length }, { label: 'Общая длительность', value: formatMinutes(trainingMinutes) },
            { label: 'Завершённых подходов', value: workoutTotals.completed }, { label: 'Повторений', value: workoutTotals.reps },
            { label: 'Тоннаж', value: weightLabel(workoutTotals.volume) },
          ]} />
          <Spark points={pointsFor(sessions, rows => rows.length)} label="Частота тренировок по дням" />
          {muscles.size > 0 && <div className="journey-inset stack">
            <h3>Рабочие подходы по мышцам</h3>
            <ul className="journey-counts">{[...muscles.entries()].sort((a, b) => b[1] - a[1]).map(([muscle, count]) => <li key={muscle}><span>{muscle}</span><strong>{count}</strong></li>)}</ul>
          </div>}
          {liftId && <>
            <label className="field">Динамика рабочего веса<select value={liftId} onChange={event => setLift(event.target.value)}>{Array.from(exerciseNames, ([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
            <Spark points={bestWeights} label="Максимальный рабочий вес за день" format={weightLabel} />
          </>}
        </> : <Empty>За период тренировок нет.</Empty>}
      </Section>
      <Section title="Питание и вода" actions={<button className="btn" onClick={() => navigate('nutrition')}>Дневник</button>}>
        {!!mealDays && <>
          <Facts facts={[
            { label: 'Дней с записями', value: mealDays }, { label: 'Продуктов и блюд', value: loggedMeals.length },
            ...(!hidden ? [{ label: 'Калорий за день с записями', value: num.format(food.kcal / mealDays) + ' ккал' }] : []),
            { label: 'Белков в среднем', value: num.format(food.protein / mealDays) + ' г' },
            { label: 'Жиров в среднем', value: num.format(food.fat / mealDays) + ' г' },
            { label: 'Углеводов в среднем', value: num.format(food.carbs / mealDays) + ' г' },
          ]} />
          <Spark points={pointsFor(loggedMeals, rows => rows.length)} label="Записи о питании по дням" />
        </>}
        {waterPoints.length > 0 && <Spark points={waterPoints} label="Вода по дням" format={value => num.format(value) + ' мл'} />}
        {!mealDays && !waterPoints.length && <Empty>За период записей о питании и воде нет.</Empty>}
      </Section>
      <Section title="Сон" actions={<button className="btn" onClick={() => navigate('sleep')}>Дневник сна</button>}>
        {averageSleep === undefined ? <Empty>За период записей о ночном сне нет.</Empty> : <>
          <Facts facts={[{ label: 'Средняя ночь', value: formatMinutes(averageSleep) }, { label: 'Ночей с записями', value: sleepPoints.length }]} />
          <Spark points={sleepPoints} label="Продолжительность сна" format={formatMinutes} />
          <Spark points={pointsFor(loggedSleep, rows => average(rows.flatMap(row => row.quality === undefined ? [] : [row.quality])))} label="Качество сна" max={5} format={value => num.format(value) + ' / 5'} />
        </>}
      </Section>
      <Section title="Самочувствие" actions={<button className="btn" onClick={() => navigate('wellbeing')}>Дневник</button>}>
        {scores.length ? [ ['energy', 'Энергия'], ['stress', 'Стресс'], ['fatigue', 'Усталость'] ].map(([key, label]) => {
          const field = key as 'energy' | 'stress' | 'fatigue';
          return <Spark key={key} label={label} max={5} format={value => num.format(value) + ' / 5'}
            points={pointsFor(scores, rows => average(rows.flatMap(row => row[field] === undefined ? [] : [row[field]])))} />;
        }) : <Empty>За период оценок самочувствия нет.</Empty>}
      </Section>
      {!hiddenBody && <Section title="Вес" actions={<button className="btn" onClick={() => navigate('body')}>Замеры</button>}>
        <Spark points={pointsFor(loggedWeights, rows => rows.find(row => row.weight !== undefined)?.weight)} label="Замеры веса" format={weightLabel} />
      </Section>}
      <Section title="Личные рекорды" actions={<button className="btn" onClick={() => navigate('records')}>Все рекорды</button>}>
        {!latestRecords.length && <Empty>Действующих рекордов за период нет.</Empty>}
        {latestRecords.slice(0, 10).map(record => <div className="journey-list-row" key={record.id}>
          <div className="stack"><strong>{record.exercise}</strong><small className="muted">{recordLabels[record.kind]?.[0]} · {formatDate(record.date)}</small></div>
          <span>{recordLabels[record.kind]?.[1] === 'кг' ? weightLabel(record.value) : num.format(record.value) + ' ' + (recordLabels[record.kind]?.[1] ?? '')}</span>
        </div>)}
      </Section>
    </div>
  </div>;
}

export function Recovery({ navigate }: Props) {
  const { assessment: result } = useCoach();
  const health = useCollection<HealthRecord>('healthRecords');
  const logs = useSleep();
  const wellbeing = useCollection<WellbeingEntry>('wellbeing');
  const workouts = useCollection<WorkoutRow>('workouts');
  return <div className="stack journey">
    <Section title="Состояние восстановления">
      <div className="journey-inset journey-recovery">
        <h3>{result.label}</h3>
        <p>{result.advice}</p>
      </div>
      {result.factors.length > 0 && <ul className="journey-factors">{result.factors.map(factor => <li key={factor}>{factor}</li>)}</ul>}
      <div className="journey-inset"><strong>Полнота записей</strong><p>Ночей за неделю: {result.nights}/7.</p>{result.missing.length ? <p>Не хватает: {result.missing.join('; ')}.</p> : <p>Основные данные внесены. Это не гарантия восстановления.</p>}</div>
      <div className="journey-actions">
        <button className="btn primary" onClick={() => navigate('wellbeing')}>Записать самочувствие</button>
        <button className="btn" onClick={() => navigate('sleep')}>Открыть сон</button>
        <button className="btn" onClick={() => navigate('coach')}>Тренер MAKAK</button>
      </div>
    </Section>
    <RecoveryContext logs={logs} wellbeing={wellbeing} history={workouts} health={health}/>
  </div>;
}

const weekDays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const monthFormat = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric' });

function asDate(key: string) {
  const date = new Date(key + 'T12:00');
  return Number.isFinite(date.getTime()) ? date : clock();
}

function firstOfMonth(date: string) {
  const value = asDate(date);
  value.setDate(1);
  return value;
}

type Event = { id: string; date: string; title: string; kind: string; page: string; plan?: PlannedWorkout };

export function Calendar({ navigate, initialDate }: Props) {
  const [date, setDate] = useState(initialDate ?? today());
  const [month, setMonth] = useState(() => firstOfMonth(initialDate ?? today()));
  const [weekly, setWeekly] = useState(false);
  const [editing, setEditing] = useState<PlannedWorkout | true | null>(null);
  const workouts = useCollection<WorkoutRow>('workouts');
  const plans = useCollection<PlannedWorkout>('plannedWorkouts');
  const logs = useSleep();
  const body = useCollection<BodyEntry>('bodyMeasurements');
  const wellbeing = useCollection<WellbeingEntry>('wellbeing');
  const meals = useCollection<MealEntry>('nutrition');
  const manual = useCollection<PersonalRecord>('manualRecords');
  const cycle = useCollection<CycleEntry>('cycle');
  const { settings } = useJournalSettings();
  const records = useMemo(() => computeRecords(workouts, manual), [workouts, manual]);
  const completedPlans = useMemo(() => new Set(workouts.map(row => row.data.planId).filter(Boolean)), [workouts]);
  const events: Event[] = [
    ...workouts.map(item => ({ id: item.id, date: item.date, title: item.data.title, kind: 'Тренировка', page: 'workouts' })),
    ...plans.map(item => ({ id: item.id, date: item.date, title: item.title, kind: completedPlans.has(item.id) ? 'Выполнено по плану'
      : item.date < today() ? 'Пропущено' : 'Запланировано', page: 'workouts', plan: item })),
    ...logs.map(item => ({ id: item.id, date: item.date, title: formatMinutes(item.minutes), kind: item.kind === 'nap' ? 'Дневной сон' : 'Ночной сон', page: 'sleep' })),
    ...body.map(item => ({ id: item.id, date: item.date, title: 'Параметры тела', kind: 'Замер', page: 'body' })),
    ...wellbeing.map(item => ({ id: item.id, date: item.date, title: item.energy === undefined ? 'Дневник' : `Энергия ${item.energy}/5`, kind: 'Самочувствие', page: 'wellbeing' })),
    ...[...groupDates(meals)].map(([day, entries]) => ({ id: day, date: day, title: `Записей — ${entries.length}`, kind: 'Питание', page: 'nutrition' })),
    ...records.map(item => ({ id: item.id, date: item.date, title: item.exercise, kind: 'Личный рекорд', page: 'records' })),
    ...(settings.cycleEnabled ? cycle.map(item => ({ id: item.id, date: item.date, title: 'Личная запись', kind: 'Цикл', page: 'cycle' })) : []),
  ];
  const byDate = groupDates(events);
  const dayEvents = byDate.get(date) ?? [];
  const firstDay = weekly ? asDate(date) : new Date(month);
  const offset = (firstDay.getDay() + 6) % 7;
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: weekly ? 7 : Math.ceil((offset + length) / 7) * 7 }, (_, index) => {
    const day = new Date(firstDay);
    day.setDate(firstDay.getDate() + index - offset);
    return { day, key: today(day), current: day.getMonth() === month.getMonth() };
  });
  function choose(value: string) {
    setDate(value);
    setMonth(firstOfMonth(value));
    setEditing(null);
  }
  function move(delta: number) {
    const next = weekly ? asDate(date) : new Date(month);
    if (weekly) next.setDate(next.getDate() + delta * 7);
    else next.setMonth(next.getMonth() + delta);
    choose(today(next));
  }
  return <div className="stack journey">
    <Section title="Активность по дням">
      <div className="journey-calendar-head">
        <button className="btn" onClick={() => move(-1)} aria-label={weekly ? 'Предыдущая неделя' : 'Предыдущий месяц'}>‹</button>
        <strong>{monthFormat.format(month)}</strong>
        <button className="btn" onClick={() => move(1)} aria-label={weekly ? 'Следующая неделя' : 'Следующий месяц'}>›</button>
      </div>
      <div className="journey-calendar" role="group" aria-label={monthFormat.format(month)}>
        {weekDays.map(day => <span className="muted journey-calendar-week" key={day}>{day}</span>)}
        {cells.map(({ day, key, current }) => {
          const count = byDate.get(key)?.length ?? 0;
          return <button className={current ? 'journey-day' : 'journey-day journey-outside'} type="button" key={key} aria-pressed={date === key}
            aria-current={key === today() ? 'date' : undefined}
            aria-label={formatDate(key, true) + (count ? ', записей ' + count : '')} onClick={() => choose(key)}>
            {day.getDate()}{count > 0 && <span className="journey-day-dot" aria-hidden="true" />}
          </button>;
        })}
      </div>
      <div className="journey-actions"><button className="btn" onClick={() => choose(today())}>Сегодня</button>
        <button className="btn" aria-pressed={!weekly} onClick={() => setWeekly(false)}>Месяц</button>
        <button className="btn" aria-pressed={weekly} onClick={() => setWeekly(true)}>Неделя</button>
      </div>
    </Section>
    <Section title={formatDate(date, true)} actions={<button className="btn primary" onClick={() => setEditing(true)}>Запланировать тренировку</button>}>
      {editing && <JournalForm key={editing === true ? 'new' : editing.id} onClose={() => setEditing(null)} save={async values => {
        const title = stringValue(values, 'title');
        if (!title) throw new Error('Введите название тренировки.');
        const plannedDate = stringValue(values, 'date');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(plannedDate)) throw new Error('Проверьте дату.');
        const changes = { date: plannedDate, title, notes: stringValue(values, 'notes') || undefined };
        if (editing === true) await putRecord<PlannedWorkout>('plannedWorkouts', { id: newId(), ...changes });
        else await patchRecord<PlannedWorkout>('plannedWorkouts', editing.id, changes);
        choose(plannedDate);
      }}>
        <label className="field">Дата тренировки<input name="date" type="date" required defaultValue={editing === true ? date : editing.date}/></label>
        <label className="field">Название тренировки<input name="title" maxLength={100} required defaultValue={editing === true ? undefined : editing.title} /></label>
        <label className="field">Заметки<textarea name="notes" maxLength={2000} defaultValue={editing === true ? undefined : editing.notes} /></label>
      </JournalForm>}
      {!dayEvents.length && !editing && <Empty>На этот день записей нет.</Empty>}
      {dayEvents.map(item => <div className="journey-list-row" key={item.kind + item.id}>
        <div className="stack"><small className="muted">{item.kind}</small><strong>{item.title}</strong>{item.plan?.notes && <span>{item.plan.notes}</span>}</div>
        <div className="journey-actions">
          {item.plan ? <>
            <button className="btn" onClick={() => navigate('workouts?plan=' + encodeURIComponent(item.id))}>{completedPlans.has(item.id) ? 'Открыть результат' : 'Открыть тренировку'}</button>
            <button className="btn" onClick={() => setEditing(item.plan ?? null)}>Изменить</button>
            <Remove collection="plannedWorkouts" id={item.id} />
          </> : <button className="btn" onClick={() => navigate(item.page + '?date=' + encodeURIComponent(date))}>Открыть</button>}
        </div>
      </div>)}
    </Section>
  </div>;
}

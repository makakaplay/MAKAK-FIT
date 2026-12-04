import { useMemo, useState } from 'react';
import { today } from '../store';
import type { HealthRecord } from '../devices';
import type { WorkoutRow } from '../workouts/engine';
import { formatMinutes, formatDate, type SleepEntry, type WellbeingEntry } from './model';
import { Empty, Section, Spark, num } from './common';
import { sleepDays, sleepSummary, pairedObservations, deviceTrends } from './sleepPro';

export function SleepOverview({ logs, age }: { logs: readonly SleepEntry[]; age?: number }) {
  const [period,setPeriod]=useState(7);
  const date=today();
  const days=useMemo(()=>sleepDays(logs,date,period,Date.now()),[logs,date,period]);
  const summary=sleepSummary(days,age);
  return <Section title="Ритм и регулярность">
    <div className="pill-list">{[7,14,30].map(n=><button type="button" className={'chip'+(period===n?' selected':'')} aria-pressed={period===n} key={n} onClick={()=>setPeriod(n)}>{n} дней</button>)}</div>
    <div className="journey-facts">
      <div><small>Ночей с данными</small><strong>{summary.recorded}/{summary.possible}</strong></div>
      <div><small>Средняя ночь</small><strong>{summary.averageNight===undefined?'—':formatMinutes(summary.averageNight)}</strong></div>
      <div><small>Разброс засыпания</small><strong>{summary.startSpread===undefined?'—':formatMinutes(summary.startSpread)}</strong></div>
      <div><small>Разброс подъёма</small><strong>{summary.wakeSpread===undefined?'—':formatMinutes(summary.wakeSpread)}</strong></div>
    </div>
    <div className="sleep-day-grid" aria-label="Ночи с записями">{days.map(d=><span className={d.night===undefined?'':'logged'} key={d.date} title={formatDate(d.date)+': '+(d.night===undefined?'нет ночной записи':formatMinutes(d.night))} aria-label={formatDate(d.date)+': '+(d.night===undefined?'нет ночной записи':formatMinutes(d.night))}>{d.date.slice(-2)}</span>)}</div>
    {summary.target!==undefined && summary.shortfall!==undefined && <div className="journey-inset stack"><strong>Записанное время ниже возрастного ориентира</strong>
      <p>{summary.shortDays} из {summary.recorded} дней · суммарная разница {formatMinutes(summary.shortfall)}.</p>
      <p className="muted">Сравнение с нижней границей {formatMinutes(summary.target)} за сутки, включая записанный дневной сон. Это приблизительная разница по записям, не измерение физиологического долга сна. Пропущенные дни не учитываются.</p>
    </div>}
    {summary.overlapDays>0 && <p className="muted">Пересекающиеся записи не суммируются; ручная запись имеет приоритет. Возможны неполные данные.</p>}
    <p className="muted">Регулярность — среднее отклонение от обычного времени по круговой шкале суток (минимум 3 ночи). Отсутствие записи не равно отсутствию сна.</p>
    <a className="btn align-start" href="#reminders?kind=sleep">Настроить напоминание ко сну</a>
  </Section>;
}

export function RecoveryContext({ logs, wellbeing, history, health }: { logs:readonly SleepEntry[]; wellbeing:readonly WellbeingEntry[]; history:readonly WorkoutRow[]; health:readonly HealthRecord[] }) {
  const date=today();
  const days=useMemo(()=>sleepDays(logs,date,30,Date.now()),[logs,date]);
  const pairs=useMemo(()=>pairedObservations(days,wellbeing,history,Date.now()),[days,wellbeing,history]);
  const devices=useMemo(()=>deviceTrends(health,date,Date.now()),[health,date]);
  const [metric,setMetric]=useState<'energy'|'fatigue'|'soreness'|'stress'|'workingSets'|'rpe'>('energy');
  const metrics={energy:'Энергия',fatigue:'Усталость',soreness:'Мышечная болезненность',stress:'Стресс',workingSets:'Рабочие подходы',rpe:'Средний записанный RPE'};
  const matched=pairs.filter(p=>p[metric]!==undefined);
  return <>
    <Section title="Сон и нагрузка · 30 дней">
      <label className="field">Сопоставить со сном<select value={metric} onChange={e=>setMetric(e.target.value as keyof typeof metrics)}>{Object.entries(metrics).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <p className="muted">Сопоставлены записи ночи и показатель за тот же день по дате пробуждения. Пар с данными: {matched.length}. Не показывает причинно-следственную связь.</p>
      {matched.length ? <>
        <Spark points={matched.map(p=>({date:p.date,value:p.minutes}))} label="Ночной сон в сопоставленные дни" format={formatMinutes}/>
        <Spark points={matched.map(p=>({date:p.date,value:p[metric]!}))} label={metrics[metric]} max={metric==='workingSets'?undefined:metric==='rpe'?10:5}/>
        <details className="journey-details"><summary>Значения по датам</summary>{matched.slice().reverse().map(p=><div className="row between" key={p.date}><span>{formatDate(p.date)} · {formatMinutes(p.minutes)}</span><strong>{num.format(p[metric]!)}</strong></div>)}</details>
      </> : <Empty>Для сравнения пока нет совпадающих записей.</Empty>}
    </Section>
    <Section title="Личные тенденции с устройств">
      <p className="muted">Пульс и HRV показываются отдельно для каждого источника. Медиана измерений за день и медиана до 14 предыдущих дней (не менее пяти). Не сравнивайте разные методики HRV. Значения не служат медицинской оценкой готовности.</p>
      {!devices.length && <Empty>Нет подходящих записей за последние 30 дней.</Empty>}
      {devices.map(d=><div className="journey-inset stack" key={d.id}><strong>{d.label} · {d.origin||d.source}</strong>
        <p>Последняя запись: {num.format(d.latest.value)} {d.display} · {formatDate(d.latest.date)}</p>
        <p className="muted">{d.baseline===undefined?'Для личного ориентира мало данных.':'Медиана предыдущих '+d.baselineDays+' дней: '+num.format(d.baseline)+' '+d.display+'.'}</p>
        <Spark points={d.points} label={d.label} format={v=>num.format(v)+' '+d.display}/>
      </div>)}
      <a className="btn align-start" href="#devices">Подключить или импортировать данные</a>
    </Section>
  </>;
}

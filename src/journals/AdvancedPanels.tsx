import { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import type { WorkoutRow } from '../workouts/engine';
import type { SleepEntry, WellbeingEntry, MealEntry, WaterEntry } from './model';
import { today } from '../store';
import { dayOffset,pairedObservations,sleepDays } from './sleepPro';
import { trainingStats,previousRange,pearson,reportSummary,reportHtml,type Range } from './advancedAnalytics';
import { Empty,Section,Spark,num } from './common';
import { offerDownload } from '../backup/download';
import { muscleDetails } from './progressPro';

const shapes: {name:string;front?:string;back?:string}[]=[
  {name:'Грудь',front:'M54 52 Q68 44 79 53 L79 82 Q63 83 52 71Z M81 53 Q92 44 106 52 L108 71 Q97 83 81 82Z'},
  {name:'Плечи',front:'M38 52 Q47 44 56 52 L50 73 35 76Z M104 52 Q113 44 122 52 L125 76 110 73Z',back:'M38 52 Q47 44 56 52 L50 73 35 76Z M104 52 Q113 44 122 52 L125 76 110 73Z'},
  {name:'Бицепс',front:'M35 78 L49 75 43 112 27 110Z M111 75 L125 78 133 110 117 112Z'},
  {name:'Трицепс',back:'M35 78 L49 75 43 112 27 110Z M111 75 L125 78 133 110 117 112Z'},
  {name:'Предплечья',front:'M27 114 L42 116 32 150 18 146Z M118 116 L133 114 142 146 128 150Z',back:'M27 114 L42 116 32 150 18 146Z M118 116 L133 114 142 146 128 150Z'},
  {name:'Спина',back:'M55 51 L78 48 78 111 53 94 48 72Z M82 48 105 51 112 72 107 94 82 111Z'},
  {name:'Пресс',front:'M64 85 L96 85 98 116 80 135 62 116Z'},
  {name:'Кор',front:'M51 85 L62 85 61 115 56 128 50 107Z M98 85 L109 85 110 107 104 128 99 115Z',back:'M53 99 L77 115 77 131 57 128Z M83 115 L107 99 103 128 83 131Z'},
  {name:'Ягодицы',back:'M58 132 Q69 126 78 136 L78 159 56 156Z M82 136 Q91 126 102 132 L104 156 82 159Z'},
  {name:'Квадрицепсы',front:'M58 136 L78 137 74 190 53 186Z M82 137 L102 136 107 186 86 190Z'},
  {name:'Бицепс бедра',back:'M56 160 L77 163 73 190 53 186Z M83 163 L104 160 107 186 87 190Z'},
  {name:'Икры',front:'M52 193 L73 194 68 232 53 232Z M87 194 L108 193 107 232 92 232Z',back:'M52 193 L73 194 68 232 53 232Z M87 194 L108 193 107 232 92 232Z'},
];
function MuscleMap({groups,history,range}:{groups:ReturnType<typeof trainingStats>['groups'];history:WorkoutRow[];range:Range}) {
  const counts=new Map(groups.map(g=>[g.name,g.sets]));
  const [picked,setPicked]=useState('');
  const [view,setView]=useState<'both'|'front'|'back'>('both');
  const [metric,setMapMetric]=useState<'sets'|'volume'>('sets');
  const maximum=Math.max(1,...groups.map(g=>g[metric]));
  const details=useMemo(()=>picked?muscleDetails(history,range,picked):undefined,[history,range,picked]);
  const allGroups=[...new Set([...shapes.map(s=>s.name),...groups.map(g=>g.name)])];
  return <div className="stack">
    <div className="row"><label className="field">Вид карты<select value={view} onChange={e=>setView(e.target.value as typeof view)}><option value="both">Обе стороны</option><option value="front">Спереди</option><option value="back">Сзади</option></select></label><label className="field">Показатель карты<select value={metric} onChange={e=>setMapMetric(e.target.value as typeof metric)}><option value="sets">Рабочие подходы</option><option value="volume">Тоннаж</option></select></label></div>
    <div className={'muscle-map-pair'+(view==='both'?'':' single')}>{(['front','back'] as const).filter(side=>view==='both'||view===side).map(side=><div key={side} className="stack">
      <svg viewBox="0 0 160 255" role="group" aria-label={side==='front'?'Схема макаки спереди':'Схема макаки сзади'}>
        <path d="M56 39 Q44 40 44 28 Q44 17 57 20 M104 39 Q116 40 116 28 Q116 17 103 20" fill="var(--raised)" stroke="var(--line)" strokeWidth="2"/>
        <ellipse cx="80" cy="27" rx="26" ry="25" fill="var(--raised)" stroke="var(--line)" strokeWidth="2"/>
        {side==='front'&&<g fill="var(--muted)"><ellipse cx="72" cy="27" rx="2.6" ry="3.1"/><ellipse cx="88" cy="27" rx="2.6" ry="3.1"/><ellipse cx="80" cy="36" rx="11" ry="7" opacity=".55"/></g>}
        <path d="M64 44 L96 44 Q115 42 125 61 L141 113 150 146 139 157 128 154 116 121 106 96 105 137 110 190 110 231 115 246 90 246 80 172 70 246 45 246 50 231 50 190 55 137 54 96 44 121 32 154 21 157 10 146 19 113 35 61 Q45 42 64 44Z" fill="var(--raised)" stroke="var(--line)" strokeWidth="2"/>
        {side==='back'&&<path d="M82 143 Q135 152 142 177 Q148 197 130 211" fill="none" stroke="var(--line)" strokeWidth="9" strokeLinecap="round"/>}
        {shapes.filter(s=>s[side]).map(s=>{const amount=groups.find(g=>g.name===s.name)?.[metric]??0;return <path key={s.name} d={s[side]} className="muscle-region" role="button" tabIndex={0} aria-label={'Выбрать область: '+s.name} aria-pressed={picked===s.name} onClick={()=>setPicked(p=>p===s.name?'':s.name)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setPicked(p=>p===s.name?'':s.name)}}} fill={amount?'var(--accent)':'var(--surface)'} opacity={amount ? 0.25+0.75*amount/maximum : 1} stroke={picked===s.name?'var(--text)':'var(--line)'} strokeWidth={picked===s.name?2:1.2}><title>{s.name}: {num.format(amount)} {metric==='sets'?'подходов':'кг'}</title></path>})}
      </svg><small className="muted">{side==='front'?'Спереди':'Сзади'}</small>
    </div>)}</div>
    <p className="muted">Нажмите на область или её название. Цвет показывает относительное количество записанных подходов или тоннаж основной группы. Нулевая запись не означает отсутствие активности. Это не оценка восстановления мышцы.</p>
    <div className="muscle-key">{allGroups.map(name=><button type="button" className={'chip'+(picked===name?' selected':'')} aria-pressed={picked===name} key={name} onClick={()=>setPicked(p=>p===name?'':name)}>{name} · {num.format(groups.find(g=>g.name===name)?.[metric]??0)}</button>)}</div>
    {picked&&details&&<div className="journey-inset stack"><h3>{picked}</h3><p role="status">{counts.get(picked)??0} подходов · {num.format(groups.find(g=>g.name===picked)?.volume??0)} кг тоннажа · {details.days} записанных дней.</p><p className="muted">Последняя запись в периоде: {details.last??'нет'}</p>{details.exercises.map(ex=><div key={ex.id} className="row between"><span>{ex.name}</span><strong>{ex.sets} подх. · {ex.days.size} дн.</strong></div>)}</div>}
    {groups.some(g=>!shapes.some(s=>s.name===g.name))&&<p className="muted">Группы без отдельной зоны (например, «Всё тело») учитываются в списке, но не раскрашивают карту.</p>}
  </div>;
}
type Props={range:Range;history:WorkoutRow[];logs:SleepEntry[];wellbeing:WellbeingEntry[];meals:MealEntry[];water:WaterEntry[];hideCalories:boolean};
export function AdvancedPanels({range,history,logs,wellbeing,meals,water,hideCalories}:Props) {
  const stats=useMemo(()=>trainingStats(history,range),[history,range]);
  const prev=previousRange(range);
  const before=prev?trainingStats(history,prev):undefined;
  const [metric,setMetric]=useState<'sets'|'volume'|'sessions'>('sets');
  const metrics={sets:'Рабочие подходы',volume:'Тоннаж, кг',sessions:'Тренировки'};
  const [relation,setRelation]=useState<'energy'|'fatigue'|'stress'|'soreness'|'rpe'|'workingSets'>('energy');
  const relations={energy:'Энергия',fatigue:'Усталость',stress:'Стресс',soreness:'Мышечная болезненность',rpe:'RPE',workingSets:'Рабочие подходы'};
  const count=Math.floor((Date.parse(range.end+'T12:00:00Z')-Date.parse(range.start+'T12:00:00Z'))/86400000)+1;
  const pairDays=Number.isFinite(count)&&count>0?Math.min(90,count):0;
  const days=useMemo(()=>sleepDays(logs,range.end,pairDays,Date.now()),[logs,range.end,pairDays]);
  const pairs=useMemo(()=>pairedObservations(days,wellbeing,history,Date.now()),[days,wellbeing,history]);
  const matched=pairs.filter(p=>p[relation]!==undefined).map(p=>({x:p.minutes,y:p[relation]!,date:p.date}));
  const r=pearson(matched);
  const [reportRange,setReportRange]=useState<'selected'|'week'|'month'>('selected');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const effective=reportRange==='selected'?range:{start:reportRange==='week'?dayOffset(today(),-6):today().slice(0,8)+'01',end:today()};
  const summary=useMemo(()=>reportSummary(effective,history,logs,wellbeing,meals,water,hideCalories),[effective,history,logs,wellbeing,meals,water,hideCalories]);
  async function save(){
    if(busy||effective.start>effective.end)return;
    setBusy(true);setStatus('');
    try{
      const data=new TextEncoder().encode(reportHtml(effective,summary));
      const item=await offerDownload(data,'MAKAK_FIT_Report_'+effective.end+'.html','text/html;charset=utf-8');
      if(item.kind==='web')window.setTimeout(()=>URL.revokeObjectURL(item.href),60000);
      setStatus('Отчёт подготовлен. Откройте сохранённый HTML в браузере и выберите печать в PDF.');
    }catch(error){setStatus(error instanceof Error?error.message:'Не удалось сохранить отчёт.')}
    finally{setBusy(false)}
  }
  return <>
    <Section title="Карта мышц">
      <MuscleMap groups={stats.groups} history={history} range={range}/>
      {!stats.groups.length&&<Empty>Карта заполнится после завершённых рабочих подходов.</Empty>}
    </Section>
    <Section title="Недельная нагрузка">
      <label className="field">Показатель<select value={metric} onChange={e=>setMetric(e.target.value as keyof typeof metrics)}>{Object.entries(metrics).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <Spark points={stats.weeks.map(w=>({date:w.date,value:w[metric]}))} label={metrics[metric]+' по неделям'}/>
      <p className="muted">Неделя начинается в понедельник. Первая и последняя недели могут быть неполными. На графике до 31 недели; при периоде свыше года показаны только недели с записями.</p>
      <details className="journey-details"><summary>Последние 12 недель</summary>{stats.weeks.slice(-12).reverse().map(w=><div className="row between" key={w.date}><span>{w.date}</span><strong>{num.format(w[metric])}</strong></div>)}</details>
    </Section>
    {before&&prev&&<Section title="Сравнение с предыдущим периодом">
      <p className="muted">{prev.start} — {prev.end} → {range.start} — {range.end}. Отсутствие записи не означает отсутствие активности.</p>
      <div className="analytics-compare">{(['sessions','days','sets','volume','minutes'] as const).map(key=>{const names={sessions:'Тренировки',days:'Дни с тренировкой',sets:'Рабочие подходы',volume:'Тоннаж, кг',minutes:'Минуты'};const a=before[key],b=stats[key];return <div className="journey-inset" key={key}><small>{names[key]}</small><strong>{num.format(a)} → {num.format(b)}</strong><small className="muted">{a>0?'Изменение: '+num.format((b-a)/a*100)+'%':'Нет ненулевой базы сравнения'}</small></div>})}</div>
    </Section>}
    <Section title="Связи между записями">
      <label className="field">Ночной сон и…<select value={relation} onChange={e=>setRelation(e.target.value as keyof typeof relations)}>{Object.entries(relations).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <p>Совпадающих дней: {matched.length} (до 90 последних дней периода).</p>
      {r===undefined?<p className="muted">Для описательной корреляции нужно минимум 7 пар с меняющимися значениями.</p>:<><div className="journey-inset"><small>Коэффициент корреляции Пирсона</small><strong className="analytics-correlation">{num.format(r)}</strong></div><svg viewBox="0 0 300 150" role="img" aria-label="Точки сопоставленных записей сна и выбранного показателя" className="analytics-scatter">{matched.map(p=>{const xs=matched.map(a=>a.x),ys=matched.map(a=>a.y);return <circle key={p.date} cx={14+272*(p.x-Math.min(...xs))/(Math.max(...xs)-Math.min(...xs)||1)} cy={136-122*(p.y-Math.min(...ys))/(Math.max(...ys)-Math.min(...ys)||1)} r="3.5" fill="var(--accent)"><title>{p.date}: {p.x} мин · {num.format(p.y)}</title></circle>})}</svg><p className="muted">Горизонталь: сон, вертикаль: выбранный показатель. Связь не доказывает причинность и не определяет безопасную нагрузку.</p></>}
    </Section>
    <Section title="Персональный отчёт">
      <label className="field">Период<select value={reportRange} onChange={e=>{setReportRange(e.target.value as typeof reportRange);setStatus('')}}><option value="selected">Выбранный период</option><option value="week">Последние 7 дней</option><option value="month">Текущий месяц</option></select></label>
      <div className="analytics-report"><h3>MAKAK FIT · {effective.start} — {effective.end}</h3>{summary.rows.map(row=><div className="row between" key={row.label}><span>{row.label}</span><strong>{row.value}</strong></div>)}</div>
      <p className="muted">Сводка по записанным данным; калории скрываются согласно возрасту и настройкам. Отчёт не включает фото, имя, цикл, заметки и сырые данные здоровья. Сохранённый файл не зашифрован.</p>
      <div className="row"><button className="btn primary" type="button" disabled={busy} onClick={()=>void save()}>Сохранить HTML-отчёт</button>{!Capacitor.isNativePlatform()&&<button className="btn" type="button" onClick={()=>window.print()}>Печать / PDF</button>}</div>
      <p className="muted">PDF создаётся средствами печати браузера. В нативном приложении сохраните HTML, откройте в браузере и выберите печать в PDF, если система это поддерживает.</p>
      {status&&<p role="status">{status}</p>}
      <div className="analytics-print-only"><h1>MAKAK FIT · Отчёт за период</h1><p>{effective.start} — {effective.end}</p><table><thead><tr><th>Показатель</th><th>Значение</th></tr></thead><tbody>{summary.rows.map(row=><tr key={row.label}><td>{row.label}</td><td>{row.value}</td></tr>)}</tbody></table><h2>Основные мышечные группы</h2><table><thead><tr><th>Группа</th><th>Подходы</th><th>Тоннаж, кг</th></tr></thead><tbody>{summary.groups.map(g=><tr key={g.name}><td>{g.name}</td><td>{g.sets}</td><td>{num.format(g.volume)}</td></tr>)}</tbody></table><h2>Недельная статистика</h2><table><thead><tr><th>Начало недели</th><th>Тренировки</th><th>Подходы</th><th>Тоннаж, кг</th></tr></thead><tbody>{summary.weeks.map(w=><tr key={w.date}><td>{w.date}</td><td>{w.sessions}</td><td>{w.sets}</td><td>{num.format(w.volume)}</td></tr>)}</tbody></table><p>Сводка записей, не медицинская оценка.</p></div>
    </Section>
  </>;
}

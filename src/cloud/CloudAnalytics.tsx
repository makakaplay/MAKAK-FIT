import { useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, CalendarDays, Droplet, Dumbbell, Flame, MessageCircle, Moon, Scale, Settings2, Sparkles } from 'lucide-react';
import { dayIn, mean, type analyze, type recoveryScore } from '../../supabase/functions/health/analytics';
import type { Saved } from '../../supabase/functions/health/schema';
import { art } from '../profile';
import { download, type CloudProfile } from './client';
import { Records } from './CloudRecords';
import { Chart, type ChartMode } from './PerformanceChart';
import { calendarDays, mealSummary, muscleKey, muscleNames, observations, rollingWeight, trainingHighlights } from './performance';
import { formatRange, measureName, num, sources, stampLabel, time } from './presentation';

export type Report = ReturnType<typeof analyze> & {
  latest: {weight:Extract<Saved,{type:'body_weight'}>|null;sleep:Extract<Saved,{type:'sleep'}>|null;workout:Extract<Saved,{type:'workout'}>|null};
  recent:Saved[]; synced_at:string; recovery:ReturnType<typeof recoveryScore>;
};

export const emptyValue = 'Нет данных';
export const valueOf = (value: number | null | undefined, unit = '') => value == null ? emptyValue : num(value,unit);
export const duration = (value: number | null | undefined) => value == null ? emptyValue : time(value);
export const series = (report:Report,metric:keyof Report['series'][number]) => report.series.map(row=>({date:row.date,value:typeof row[metric]==='number'?row[metric] as number:null}));
type StatIcon = typeof Scale;

export function Stat({label,value,detail,icon:Icon,href}:{label:string;value:string;detail?:string;icon?:StatIcon;href?:string}) {
  const content = <><span className="cf-stat-label">{Icon&&<Icon size={16}/>}{label}</span>
    <strong className={value===emptyValue?'cf-stat-missing':undefined}>{value}</strong>{detail&&<small>{detail}</small>}</>;
  return href ? <a href={href} className="panel cf-stat">{content}</a> : <article className="panel cf-stat">{content}</article>;
}

export function Macro({values,caption}:{values:{protein:number|null;fat:number|null;carbs:number|null};caption?:string}) {
  const parts = [
    {label:'Белки',value:values.protein,kcal:(values.protein??0)*4,color:'var(--accent)'},
    {label:'Жиры',value:values.fat,kcal:(values.fat??0)*9,color:'var(--cyan)'},
    {label:'Углеводы',value:values.carbs,kcal:(values.carbs??0)*4,color:'var(--green)'},
  ];
  const total = parts.reduce((sum,part)=>sum+part.kcal,0);
  const known = parts.every(part=>part.value!==null);
  let edge = 0;
  const colors = known&&total>0?parts.map(part=>{
    const start=edge;
    edge+=part.kcal/total*100;
    return [part.color,start+'%',edge+'%'].join(' ');
  }):[];
  return <section className="panel cf-macro">
    <div><h3>Баланс КБЖУ</h3>{caption&&<p className="muted">{caption}</p>}</div>
    <div className="cf-macro-content">
      <div className="cf-donut" style={{background:colors.length?'conic-gradient('+colors.join(',')+')':undefined}}>
        <div><strong>{colors.length?num(total):'—'}</strong><small>ккал из БЖУ</small></div>
      </div>
      <dl className="cf-macro-legend">{parts.map(part=><div key={part.label}><dt><i style={{background:part.color}}/>{part.label}</dt><dd>{valueOf(part.value,'г')}</dd></div>)}</dl>
    </div>
    {!known&&<small className="muted">Для распределения нужны все три макронутриента.</small>}
  </section>;
}

export function Intelligence({report,previous,brief=false}: { report: Report; previous?: Report | null; brief?: boolean }) {
  const findings = observations(report,previous);
  return <section className="panel cf-intelligence stack">
    <header className="row between cf-wrap"><h2><Sparkles size={19}/> MAKAK Intelligence</h2>{brief&&<a href="#analytics">Открыть отчёт <ArrowRight size={15}/></a>}</header>
    <small className="muted">{formatRange({from:report.from??undefined,to:report.to??undefined})}</small>
    {findings.length?<ul>{findings.slice(0,brief?4:8).map(item=><li data-tone={item.tone} key={item.title}><strong>{item.title}</strong><p>{item.detail}</p></li>)}</ul>:<p className="cf-empty">Для выводов пока нет сопоставимых записей.</p>}
  </section>;
}

const widgets = { metrics:'Показатели', progress:'Динамика', training:'Тренировки и рекорды', intelligence:'MAKAK Intelligence', records:'Последние записи' } as const;
const widgetIds = Object.keys(widgets) as (keyof typeof widgets)[];
const homeTrends = [
  {id:'kcal', tab:'Питание', title:'Калорийность по дням', unit:'ккал', scope:'meal', tone:'violet', mode:'bars', method:'sum'},
  {id:'sleep', tab:'Сон', title:'Продолжительность сна', unit:'мин', scope:'sleep', tone:'cyan', mode:'line', method:'mean'},
  {id:'volume', tab:'Тренировки', title:'Тренировочный объём', unit:'кг × повт.', scope:'workout', tone:'green', mode:'bars', method:'sum'},
  {id:'weight', tab:'Вес', title:'Динамика веса', unit:'кг', scope:'body_weight', tone:'gold', mode:'line', method:'last'},
  {id:'water', tab:'Вода', title:'Жидкость по дням', unit:'мл', scope:'water', tone:'cyan', mode:'bars', method:'sum'},
] as const;
type Widget = keyof typeof widgets;
type Layout = { order: Widget[]; hidden: Widget[] };

function storedLayout(key: string): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem(key)??'null') as Partial<Layout>|null;
    const valid = (values: unknown) => Array.isArray(values) ? values.filter((id):id is Widget=>widgetIds.includes(id)) : [];
    return { order:[...new Set([...valid(saved?.order),...widgetIds])], hidden:valid(saved?.hidden) };
  } catch { return {order:widgetIds,hidden:[]}; }
}

export function Overview({report,profile,changed,periodLabel,today,next,previous,weekStart,weekCount}:{report:Report;profile:CloudProfile;changed:()=>void;periodLabel:string;today:Report|null;next:Saved|null;previous:Report|null;weekStart:string;weekCount:number|null}) {
  const key = 'makak-dashboard-layout:'+profile.id;
  const [layout,setLayout] = useState(()=>storedLayout(key));
  const [editing,setEditing] = useState(false);
  const [preferenceError,setPreferenceError] = useState(false);
  const allowed = (kind:string)=>profile.read.includes(kind);
  const trends = homeTrends.filter(row=>allowed(row.scope));
  const [metric,setMetric] = useState<(typeof homeTrends)[number]['id']>('kcal');
  const trend = trends.find(row=>row.id===metric)??trends.find(row=>report.series.some(point=>point[row.id]!==null))??trends[0];
  const localToday = dayIn(new Date(),profile.timezone);
  const day = today?.series.find(row=>row.date===localToday)??report.series.find(row=>row.date===localToday);
  const sleep = today?.latest.sleep ?? report.latest.sleep;
  const training = today?.latest.workout ?? report.latest.workout;
  const recent = today ? [...new Map([...today.recent,...report.recent].map(row=>[row.id,row])).values()].slice(0,6) : report.recent;
  const best = report.personal_records?.slice(0,4)??[];
  const periodBest = report.exercises.filter(item=>item.personal_record&&item.best_load!==null).sort((a,b)=>b.personal_record!.localeCompare(a.personal_record!)).slice(0,4);
  const week = weekCount ?? (report.from && report.from>weekStart || report.to && report.to<localToday
    ? null : report.series.filter(row=>row.date>=weekStart&&row.date<=localToday).reduce((sum,row)=>sum+row.sessions,0));
  const set = (next:Layout) => {
    setLayout(next);
    try { localStorage.setItem(key,JSON.stringify(next));setPreferenceError(false); }
    catch { setPreferenceError(true); }
  };
  const move = (item:Widget,direction:number) => {
    const order=[...layout.order], index=order.indexOf(item);
    [order[index],order[index+direction]]=[order[index+direction],order[index]];
    set({...layout,order});
  };
  const panels = {
    metrics:<section className="stack cf-today" aria-label="Сводка дня">
      <div className="row between cf-wrap"><h2>Сегодня</h2><a href="#calendar">Дневник <ArrowRight size={16}/></a></div>
      <div className="cf-stat-grid cf-home-metrics">
        {allowed('meal')&&<Stat label="Калории сегодня" value={valueOf(day?.kcal,'ккал')} icon={Flame} href="#nutrition" detail={day?.meals?num(day.meals)+' зап. о питании':undefined}/>}
        {allowed('sleep')&&<Stat label="Сон сегодня" value={duration(day?.sleep)} icon={Moon} href="#sleep" detail={sleep&&day?.sleep!=null?'Последняя запись · '+stampLabel(sleep.recorded_at,profile.timezone):undefined}/>}
        {allowed('water')&&<Stat label="Вода сегодня" value={valueOf(day?.water,'мл')} icon={Droplet} href="#water"/>}
        {allowed('workout')&&<Stat label="Тренировки за 7 дней" value={valueOf(week||null)} icon={Dumbbell} href="#workouts"/>}
        {allowed('body_weight')&&<Stat label="Последний вес" value={valueOf(report.latest.weight?.data.value,'кг')} icon={Scale} href="#body"/>}
      </div>
    </section>,
    progress:<section className="stack cf-home-progress" aria-label="Динамика">
      <div className="row between cf-wrap"><div><h2>Динамика</h2><small>{periodLabel}</small></div><a href="#analytics">Все графики <ArrowRight size={16}/></a></div>
      {trend?<div className={'cf-home-grid'+(allowed('meal')?'':' cf-full-trend')}><div className="stack cf-trend">
        <div className="cf-tabs cf-trend-tabs" role="group" aria-label="Показатель главного графика">{trends.map(row=><button type="button" className="btn" aria-pressed={trend.id===row.id} key={row.id} onClick={()=>setMetric(row.id)}>{row.tab}</button>)}</div>
        <Chart key={trend.id} title={trend.title} mode={trend.mode} points={series(report,trend.id)} unit={trend.unit} method={trend.method} tone={trend.tone} dayLinks/>
      </div>{allowed('meal')&&<Macro values={{protein:day?.protein??null,fat:day?.fat??null,carbs:day?.carbs??null}} caption="Сегодня"/>}</div>:<p className="cf-empty">Нет доступных показателей для графика.</p>}
    </section>,
    training:allowed('workout')?<div className="cf-home-grid cf-home-training">
      <section className="panel stack"><h2><CalendarDays size={19}/> План тренировок</h2>
        {next?.type==='workout'?<><strong>{next.data.title}</strong><p className="muted">{stampLabel(next.recorded_at,profile.timezone)}</p><a href={'#workout?id='+next.id}>Открыть тренировку</a></>:<p className="cf-empty">Предстоящих тренировок нет в календаре.</p>}
        {training?.type==='workout'&&<a href={'#workout?id='+training.id}>Последняя · {training.data.title}</a>}
        <a href="#calendar">Календарь <ArrowRight size={16}/></a>
      </section>
      <section className="panel stack"><h2>{best.length?'Личные рекорды':'Лучшие веса за период'}</h2>
        {best.length?<dl className="cf-kv">{best.map(item=><div key={item.key+item.workout_id}><dt><a href={'#workout?id='+item.workout_id}>{item.name}</a><small>{item.date}</small></dt><dd>{num(item.value,item.unit)}</dd></div>)}</dl>:
          periodBest.length?<dl className="cf-kv">{periodBest.map(item=><div key={item.key}><dt><a href={'#exercise?key='+encodeURIComponent(item.key)}>{item.name}</a><small>{item.personal_record}</small></dt><dd>{num(item.best_load,'кг')}</dd></div>)}</dl>:<p className="cf-empty">Нет данных о рабочих весах.</p>}
      </section>
    </div>:null,
    intelligence:<Intelligence report={report} previous={previous} brief/>,
    records:<section className="panel stack"><div className="row between cf-wrap"><h2>Последние записи</h2><a href="#history">Вся история <ArrowRight size={16}/></a></div>
      <Records profile={profile} rows={recent} changed={changed}/></section>,
  };
  return <div className="stack cf-report cf-dashboard">
    <section className="cf-hero">
      <div className="cf-hero-content"><span className="cf-hero-date">{new Intl.DateTimeFormat('ru',{timeZone:profile.timezone,dateStyle:'full'}).format(new Date())}</span>
        <h2>{profile.own?'Привет, '+profile.name:profile.name}</h2>
        <p className="cf-hero-lede">{profile.own?'Твой дневник и динамика в одном месте.':profile.managed?'Отдельная история и графики.':'История и графики по разрешённым категориям.'}</p>
        <details className="cf-chat-guide"><summary><MessageCircle size={16}/> Как добавить из чата</summary>
          <div className="cf-chat-guide-copy">
            <p>Напиши в чате с подключённым MAKAK FIT: «Сегодня съел 200 г творога», «Спал с 00:00 до 07:10» или отправь упражнения, веса и подходы.</p>
            <p>Запись появится здесь после сообщения о сохранении. При возврате на сайт данные подгружаются автоматически.</p>
          </div>
        </details>
      </div>
      <img src={art('emblem')} alt="" className="cf-hero-image"/>
    </section>
    <div className="row cf-home-layout"><button className="btn" type="button" aria-expanded={editing} onClick={()=>setEditing(!editing)}><Settings2 size={16}/> Виджеты</button></div>
    {editing&&<section className="panel stack"><h3>Порядок и видимость</h3>
      {layout.order.map((id,index)=><div className="cf-widget-row" key={id}>
        <label><input type="checkbox" checked={!layout.hidden.includes(id)} onChange={event=>set({...layout,hidden:event.target.checked?layout.hidden.filter(item=>item!==id):[...layout.hidden,id]})}/>{widgets[id]}</label>
        <button type="button" className="icon-btn" disabled={!index} aria-label={'Выше · '+widgets[id]} onClick={()=>move(id,-1)}><ArrowUp size={17}/></button>
        <button type="button" className="icon-btn" disabled={index===layout.order.length-1} aria-label={'Ниже · '+widgets[id]} onClick={()=>move(id,1)}><ArrowDown size={17}/></button>
      </div>)}
      {preferenceError&&<p role="status">Браузер не смог сохранить настройки виджетов.</p>}
    </section>}
    {layout.order.filter(id=>!layout.hidden.includes(id)&&panels[id]!==null).map(id=><div key={id}>{panels[id]}</div>)}
  </div>;
}

export function Health({section,report,comparison,dayReport,dayRows,day,setDay,profile,changed}:{section:string;report:Report;comparison:Report|null;dayReport:Report|null;dayRows:Saved[];day:string;setDay:(value:string)=>void;profile:CloudProfile;changed:()=>void}) {
  if(section==='nutrition') {
    const recorded = mealSummary(dayRows,profile.timezone);
    const selected = dayReport?.series.find(row=>row.date===day)??report.series.find(row=>row.date===day);
    const foodDays = report.series.filter(row=>row.meals!==null);
    const strengthDates=new Set(report.workouts.filter(row=>row.movements.some(item=>item.best_reps!==null))
      .map(row=>dayIn(row.at,profile.timezone)));
    const trainingDays = foodDays.filter(row=>strengthDates.has(row.date));
    const otherDays = foodDays.filter(row=>!strengthDates.has(row.date));
    const average = (rows:typeof foodDays) => mean(rows.flatMap(row=>row.kcal===null?[]:[row.kcal]));
    const allMeals = foodDays.reduce((sum,row)=>sum+(row.meals??0),0);
    const withAll = foodDays.some(row=>row.full_meals!==undefined)?foodDays.reduce((sum,row)=>sum+(row.full_meals??0),0):null;
    return <div className="stack cf-report">
      <div className="row between cf-wrap"><h2>Дневной отчёт</h2><label className="field">День питания<input type="date" value={day} onChange={event=>{if(event.target.value)setDay(event.target.value);}}/></label></div>
      <div className="cf-home-grid"><section className="panel cf-nutrition-hero stack"><span>Зарегистрировано за день</span><strong>{valueOf(selected?.kcal,'ккал')}</strong>
        <dl className="cf-kv"><div><dt>Вода</dt><dd>{valueOf(selected?.water,'мл')}</dd></div><div><dt>Клетчатка</dt><dd>{valueOf(selected?.fiber??recorded.fiber,'г')}</dd></div><div><dt>Сахар</dt><dd>{valueOf(selected?.sugar??recorded.sugar,'г')}</dd></div>
          <div><dt>Калории и БЖУ указаны</dt><dd>{!selected?.meals?emptyValue:(selected.full_meals??recorded.complete)+' / '+selected.meals}</dd></div></dl></section>
        <Macro values={{protein:selected?.protein??null,fat:selected?.fat??null,carbs:selected?.carbs??null}}/>
      </div>
      {recorded.disagreements.length>0&&<p className="panel cf-note" role="status">Калории и энергия из БЖУ расходятся · {recorded.disagreements.map(row=>row.data.name).join(', ')}.</p>}
      <section className="panel stack"><h2>Приёмы пищи</h2>{recorded.groups.length
        ?recorded.groups.map(group=><div key={group.name} className="cf-meal-group stack"><div className="row between cf-wrap"><h3>{group.name}</h3><span>{valueOf(group.kcal,'ккал')}</span></div>
          <Records profile={profile} rows={group.rows} changed={changed} editable create={false}/>
          <small className="muted">{[...new Set(group.rows.map(row=>row.data.nutrition_source??sources[row.source]))].join(' · ')}</small>
        </div>):<p className="cf-empty">Нет данных о приёмах пищи.</p>}
      </section>
      <h2>Питание за период</h2>
      <div className="cf-stat-grid"><Stat label="Средняя калорийность" value={valueOf(report.averages.kcal,'ккал')}/><Stat label="Дни с силовой тренировкой" value={valueOf(average(trainingDays),'ккал')} detail={trainingDays.length+' дн. с питанием и подходами на повторения'}/><Stat label="Дни без записанной силовой" value={valueOf(average(otherDays),'ккал')} detail={otherDays.length+' дн. с питанием'}/><Stat label="Записи с полным КБЖУ" value={withAll!==null&&allMeals?withAll+' / '+allMeals:emptyValue}/></div>
      <div className="cf-two"><Chart title="Калорийность по дням" points={series(report,'kcal')} unit="ккал" mode="bars" method="sum" dayLinks/><Macro values={report.averages} caption="Среднее за дни с записанным показателем"/></div>
      <Chart title="Регулярность записей о питании" points={series(report,'meals')} unit="зап." mode="heat" dayLinks/>
      {report.nutrition&&<div className="cf-two">
        <Chart title="Часто записываемые продукты" points={report.nutrition.foods.map(row=>({date:row.name,value:row.count}))} unit="зап." mode="horizontal"/>
        <Chart title="Приёмы пищи за период" points={report.nutrition.meal_types.map(row=>({date:row.name,value:row.count}))} unit="зап." mode="horizontal"/>
      </div>}
    </div>;
  }
  if(section==='body')return <div className="stack cf-report">
    <div className="cf-stat-grid"><Stat label="Последний вес" value={valueOf(report.latest.weight?.data.value,'кг')} icon={Scale}/><Stat label="Изменение за период" value={valueOf(report.weight_change,'кг')}/><Stat label="Последнее среднее за 7 дней" value={valueOf(rollingWeight(report.series).at(-1)?.value,'кг')}/></div>
    <Chart title="История веса" points={series(report,'weight')} unit="кг" method="last" dayLinks/>
    <Chart title="Скользящее среднее за 7 дней" points={rollingWeight(report.series)} unit="кг" method="last" dayLinks/>
    <small className="muted">Среднее учитывает доступные замеры за последние семь календарных дней в выбранном периоде.</small>
    {comparison&&<section className="panel stack"><h2>Динамика за два периода</h2><dl className="cf-kv">
      <div><dt>Изменение веса</dt><dd>{valueOf(report.weight_change,'кг')} / {valueOf(comparison.weight_change,'кг')}</dd></div>
      {report.measurements.map(row=><div key={row.metric}><dt>{measureName(row.metric)}</dt>
        <dd>{valueOf(row.change)} / {valueOf(comparison.measurements.find(item=>item.metric===row.metric)?.change)}</dd></div>)}
    </dl></section>}
    <div className="cf-two">{report.measurements.map(row=><Chart key={row.metric} title={measureName(row.metric)} points={row.points} method="last" dayLinks/>)}</div>
  </div>;
  if(section==='water')return <div className="stack cf-report">
    <div className="cf-stat-grid"><Stat label="Зарегистрировано жидкости" value={valueOf(report.totals.water,'мл')} icon={Droplet}/><Stat label="Среднее за дни с записями" value={valueOf(report.averages.water,'мл')}/></div>
    <div className="cf-two"><Chart title="Жидкость по дням" points={series(report,'water')} unit="мл" mode="bars" method="sum" dayLinks/><Chart title="Жидкость по часам" points={report.water_by_hour.map((value,index)=>({date:String(index).padStart(2,'0')+':00',value}))} unit="мл" mode="bars"/></div>
  </div>;
  const inSleep=section==='sleep';
  const recentDates = calendarDays(report.to??day,'week');
  return <div className="stack cf-report">
    {!inSleep&&<Intelligence report={report}/>}
    <div className="cf-stat-grid"><Stat label="Средний сон" value={duration(report.averages.sleep)} icon={Moon}/>
      <Stat label="Разброс времени засыпания" value={duration(report.sleep.bedtime_spread)}/>
      <Stat label="Средняя оценка качества" value={valueOf(mean(report.series.flatMap(row=>row.sleep_quality==null?[]:[row.sleep_quality])),'/ 10')}/>
      <Stat label="Разброс времени пробуждения" value={duration(report.sleep.wake_spread)}/></div>
    <div className="cf-two"><Chart title="Продолжительность сна" points={series(report,'sleep')} unit="мин" dayLinks/>
      {inSleep?<Chart title="Время пробуждения" points={series(report,'wake')} unit="мин от полуночи" dayLinks/>:<Chart title="Сон и нагрузка" points={series(report,'sleep')} unit="мин" mode="combined" second={{points:series(report,'volume'),title:'Тоннаж',unit:'кг × повт.'}} dayLinks/>}</div>
    {inSleep?<div className="cf-two"><Chart title="Время засыпания" points={series(report,'bedtime')} unit="мин от полуночи" dayLinks/><Chart title="Качество сна" points={series(report,'sleep_quality')} unit="/ 10" dayLinks/></div>:<>
      <section className="panel stack"><div className="row between cf-wrap"><h2>Последняя неделя периода</h2><a href="#calendar">Календарь восстановления</a></div>
        <div className="cf-recovery-days">{recentDates.map(date=>{const row=report.series.find(item=>item.date===date);
          return <a key={date} href={'#calendar?date='+date}><span>{date.slice(8)}</span><strong>{duration(row?.sleep)}</strong><small>{row?.sessions?row.sessions+' трен.':'—'}</small></a>;})}</div>
      </section>
      <div className="cf-two">{([['fatigue','Усталость','/ 10'],['soreness','Болезненность','/ 10'],['stress','Стресс','/ 10'],['mood','Настроение','/ 10'],['pulse','Пульс в покое','уд/мин'],['hrv','HRV','мс'],['water','Вода','мл']] as const).map(([metric,label,unit])=><Chart key={metric} title={label} points={series(report,metric)} unit={unit} dayLinks/>)}</div>
    </>}
    {report.sleep.minimum!==null&&<small>Возрастной ориентир для сравнения · <a href="https://www.cdc.gov/sleep/about/index.html" rel="noreferrer" target="_blank">CDC</a></small>}
  </div>;
}

const chartMetrics={weight:['Вес','кг'],sleep:['Сон','мин'],water:['Вода','мл'],kcal:['Калории','ккал'],protein:['Белки','г'],fat:['Жиры','г'],carbs:['Углеводы','г'],steps:['Шаги','шагов'],volume:['Тоннаж','кг × повт.'],sessions:['Тренировки',''],fatigue:['Усталость','/ 10'],readiness:['Самооценка готовности','/ 10'],pulse:['Пульс','уд/мин']} as const;
const formats: [ChartMode,string][] = [['line','Линия'],['bars','Столбцы'],['horizontal','Горизонтальный'],['heat','Тепловая карта'],['combined','Комбинированный'],['scatter','Рассеяние'],['ring','Кольцо']];
const relationshipLabels: Record<keyof Report['relations'],string> = {sleep_recovery:'Сон и самооценка готовности',sleep_load:'Сон и нагрузка',sleep_mood:'Сон и настроение',load_fatigue:'Нагрузка и усталость',kcal_steps:'Калории и шаги',kcal_weight:'Калории и вес'};

export function General({report,comparison,profile}:{report:Report;comparison:Report|null;profile:CloudProfile}) {
  const [a,setA]=useState<keyof typeof chartMetrics>('volume');
  const [b,setB]=useState<keyof typeof chartMetrics>('sleep');
  const [mode,setMode]=useState<ChartMode>('line');
  const [unit,setUnit]=useState('metric');
  const [exercise,setExercise]=useState('');
  const [muscle,setMuscle]=useState('');
  const tags=[...new Set(report.workouts.flatMap(item=>item.movements.flatMap(row=>row.muscles.map(muscleKey))))].sort();
  const filtered=!!exercise||!!muscle;
  const points=(metric:keyof typeof chartMetrics)=>{
    const data=series(report,metric);
    const scale=unit==='imperial'&&['weight','volume'].includes(metric)?2.20462262:1;
    const grouped = filtered && (metric==='volume'||metric==='sessions') ? new Map<string,{sessions:number;volumes:number[]}>() : null;
    if(grouped)for(const workout of report.workouts){
      const movements=workout.movements.filter(item=>(!exercise||item.key===exercise)&&(!muscle||item.muscles.some(tag=>muscleKey(tag)===muscle)));
      if(!movements.length)continue;
      const date=dayIn(workout.at,profile.timezone), entry=grouped.get(date)??{sessions:0,volumes:[]};
      entry.sessions++;
      entry.volumes.push(...movements.flatMap(item=>item.volume===null?[]:[item.volume]));
      grouped.set(date,entry);
    }
    return data.map(point=>{
      const group=grouped?.get(point.date);
      const volume=group?.volumes.length?group.volumes.reduce((sum,value)=>sum+value,0):null;
      const value=grouped?(metric==='volume'?volume:group?.sessions??null):point.value;
      return {...point,value:value===null?null:Math.round(value*scale*100)/100};
    });
  };
  const units=(metric:keyof typeof chartMetrics)=>unit==='imperial'&&metric==='weight'?'фунт':unit==='imperial'&&metric==='volume'?'фунт × повт.':chartMetrics[metric][1];
  const primary=points(a);
  function exportChart(format:'csv'|'json') {
    const rows=primary.map(point=>({...point,unit:units(a),metric:a}));
    const data=format==='json'?JSON.stringify(rows,null,2):['date,metric,value',...rows.map(row=>[row.date,row.metric,row.value??''].join(','))].join('\r\n');
    download(new Blob([data],{type:format==='json'?'application/json':'text/csv;charset=utf-8'}),'makak-analytics-'+a+'.'+format);
  }
  return <div className="stack cf-report">
    <section className="panel cf-analysis-controls stack"><div className="row between cf-wrap"><h2>Конструктор графиков</h2><div className="row cf-wrap"><button type="button" className="btn" onClick={()=>exportChart('csv')}>CSV</button><button type="button" className="btn" onClick={()=>exportChart('json')}>JSON</button></div></div>
      <div className="cf-controls">
        <label className="field">Показатель<select value={a} onChange={event=>setA(event.target.value as typeof a)}>{Object.entries(chartMetrics).map(([id,[label]])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label className="field">Вид графика<select value={mode} onChange={event=>setMode(event.target.value as ChartMode)}>{formats.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        {(mode==='scatter'||mode==='combined')&&<label className="field">Второй показатель<select value={b} onChange={event=>setB(event.target.value as typeof b)}>{Object.entries(chartMetrics).map(([id,[label]])=><option key={id} value={id}>{label}</option>)}</select></label>}
        <label className="field">Масса<select value={unit} onChange={event=>setUnit(event.target.value)}><option value="metric">Килограммы</option><option value="imperial">Фунты</option></select></label>
        {(a==='volume'||a==='sessions'||((mode==='scatter'||mode==='combined')&&(b==='volume'||b==='sessions')))&&<>
          <label className="field">Упражнение<select value={exercise} onChange={event=>setExercise(event.target.value)}><option value="">Все упражнения</option>{report.exercises.map(item=><option key={item.key} value={item.key}>{item.name} · {item.equipment}</option>)}</select></label>
          <label className="field">Мышечная группа<select value={muscle} onChange={event=>setMuscle(event.target.value)}><option value="">Все группы</option>{tags.map(tag=><option key={tag} value={tag}>{muscleNames[tag as keyof typeof muscleNames]??tag}</option>)}</select></label>
        </>}
      </div>
    </section>
    <Chart title={chartMetrics[a][0]} points={primary} unit={units(a)} mode={mode} method={['kcal','volume','water','steps','sessions'].includes(a)?'sum':a==='weight'?'last':'mean'}
      second={mode==='scatter'||mode==='combined'?{points:points(b),title:chartMetrics[b][0],unit:units(b)}:undefined} dayLinks/>
    {comparison&&<section className="panel stack"><h2>Сравнение периодов</h2><dl className="cf-kv">
      <div><dt>Средняя длительность сна</dt><dd>{duration(report.averages.sleep)} / {duration(comparison.averages.sleep)}</dd></div>
      <div><dt>Средняя калорийность</dt><dd>{valueOf(report.averages.kcal,'ккал')} / {valueOf(comparison.averages.kcal,'ккал')}</dd></div>
      <div><dt>Тренировки</dt><dd>{report.totals.sessions} / {comparison.totals.sessions}</dd></div>
      <div><dt>Тоннаж</dt><dd>{valueOf(report.totals.volume,'кг × повт.')} / {valueOf(comparison.totals.volume,'кг × повт.')}</dd></div>
      <div><dt>Изменение веса</dt><dd>{valueOf(report.weight_change,'кг')} / {valueOf(comparison.weight_change,'кг')}</dd></div>
    </dl></section>}
    <Intelligence report={report} previous={comparison}/>
    <section className="panel stack"><h2>Связи между показателями</h2><dl className="cf-kv">{Object.entries(report.relations).map(([key,value])=><div key={key}><dt>{relationshipLabels[key as keyof typeof relationshipLabels]}</dt><dd>{value.r===null?'Мало данных':'r = '+num(value.r)} · {value.days} дн.</dd></div>)}</dl>
      <small className="muted">Коэффициент корреляции описывает совпадение изменений в днях с обоими показателями.</small>
    </section>
    {trainingHighlights(report.exercises).length>0&&<a className="btn align-start" href="#workouts">Силовая аналитика <ArrowRight size={17}/></a>}
  </div>;
}

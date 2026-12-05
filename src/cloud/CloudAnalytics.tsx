import { useMemo, useState } from 'react';
import { Activity, Dumbbell, Droplet, Flame, HeartPulse, Moon, Scale, Utensils } from 'lucide-react';
import { analyze, recoveryScore, sleepMinutes } from '../../supabase/functions/health/analytics';
import type { Saved } from '../../supabase/functions/health/schema';
import { Empty, Records } from './CloudRecords';
import type { CloudProfile } from './client';
import { heading, measureName, num, stampLabel, time } from './presentation';

export type Report = ReturnType<typeof analyze> & {
  latest: {weight:Extract<Saved,{type:'body_weight'}>|null;sleep:Extract<Saved,{type:'sleep'}>|null;workout:Extract<Saved,{type:'workout'}>|null};
  recent:Saved[]; synced_at:string; recovery:ReturnType<typeof recoveryScore>;
};
type Point = {date:string;value:number|null};
const group = (points:Point[], method:'sum'|'mean' = 'mean') => {
  if(points.length<=45)return points;
  const step = Math.ceil(points.length/40);
  return Array.from({length:Math.ceil(points.length/step)},(_,index)=>{
    const segment=points.slice(index*step,(index+1)*step), values=segment.flatMap(point=>point.value===null?[]:[point.value]);
    return {date:segment.length>1?segment[0].date+' — '+segment.at(-1)!.date:segment[0].date,
      value:values.length?values.reduce((sum,value)=>sum+value,0)/(method==='mean'?values.length:1):null};
  });
};
export function Chart({title,points,unit='',second,method='mean'}:{title:string;points:Point[];unit?:string;second?:{points:Point[];title:string;unit:string};method?:'sum'|'mean'}) {
  const values=useMemo(()=>group(points,method),[points,method]);
  const extra=useMemo(()=>second?group(second.points):[],[second]);
  const [picked,setPicked]=useState<number|null>(null);
  const max=Math.max(1,...values.map(point=>point.value??0));
  const otherMax=Math.max(1,...extra.map(point=>point.value??0));
  const current=picked===null?null:values[picked];
  return <section className="panel cf-chart">
    <div className="row between cf-wrap"><h3>{title}</h3><span className="muted">{unit}</span></div>
    {!values.some(point=>point.value!==null)&&!extra.some(point=>point.value!==null)?<Empty/>:<>
      <div className="cf-chart-plot" role="group" aria-label={title}>
        {values.map((point,index)=><button type="button" className={'cf-bar'+(picked===index?' selected':'')} key={index}
          aria-label={point.date+' · '+num(point.value,unit)+(second?' · '+second.title+' '+num(extra[index]?.value,second.unit):'')} title={point.date+' · '+num(point.value,unit)}
          onClick={()=>setPicked(index)} onFocus={()=>setPicked(index)} onPointerEnter={()=>setPicked(index)}>
          {point.value!==null&&<span style={{height:Math.max(3,point.value/max*100)+'%'}}/>}
          {extra[index]?.value!=null&&<span className="cf-bar-alt" style={{height:Math.max(3,extra[index].value!/otherMax*100)+'%'}}/>}
        </button>)}
      </div>
      <div className="row between cf-wrap cf-chart-foot"><span>{values[0].date}</span><span>{values.at(-1)?.date}</span></div>
      <p className="cf-chart-label" aria-live="polite">{current?current.date+' · '+num(current.value,unit)+(second&&picked!==null?' · '+second.title+' '+num(extra[picked]?.value,second.unit):''):'Нажмите на столбец, чтобы увидеть значение.'}</p>
      {second&&<small>Фиолетовый — {title}. Голубой — {second.title}. У рядов отдельные шкалы.</small>}
      {points.length>45&&<small>Для длинного периода соседние даты объединены. Столбец показывает {method==='sum'?'сумму':'среднее'} записанных значений.</small>}
    </>}
  </section>;
}
const series = (report:Report,metric:keyof Report['series'][number]) => report.series.map(row=>({date:row.date,value:typeof row[metric]==='number'?row[metric] as number:null}));
function Stat({label,value,detail,icon:Icon}:{label:string;value:string;detail?:string;icon?:typeof Activity}) {
  return <article className="panel cf-stat"><div>{Icon&&<Icon size={18}/>}<span>{label}</span></div><strong>{value}</strong>{detail&&<small>{detail}</small>}</article>;
}
function Macro({report}:{report:Report}) {
  const {protein,fat,carbs}=report.totals;
  const total=(protein??0)+(fat??0)+(carbs??0);
  return <section className="panel stack cf-macro"><h3>Белки, жиры и углеводы</h3>
    {total>0&&<div className="cf-macro-track" aria-hidden="true">{[protein,fat,carbs].map((value,index)=><span key={index} style={{width:100*(value??0)/total+'%'}}/>)}</div>}
    <div className="cf-stat-grid"><Stat label="Белки" value={num(protein,'г')}/><Stat label="Жиры" value={num(fat,'г')}/><Stat label="Углеводы" value={num(carbs,'г')}/></div>
  </section>;
}
export function Overview({report,profile,changed,periodLabel}:{report:Report;profile:CloudProfile;changed:()=>void;periodLabel:string}) {
  const last=report.latest;
  return <div className="stack cf-report">
    <div className="cf-stat-grid">
      <Stat label="Последний вес" value={num(last.weight?.data.value,'кг')} icon={Scale} detail={report.weight_change===null?undefined:'За период '+(report.weight_change>0?'+':'')+num(report.weight_change,'кг')}/>
      <Stat label="Калории за период" value={num(report.totals.kcal,'ккал')} icon={Flame}/>
      <Stat label="Жидкость за период" value={num(report.totals.water,'мл')} icon={Droplet}/>
      <Stat label="Последний сон" value={time(last.sleep?sleepMinutes(last.sleep):null)} icon={Moon} detail={report.averages.sleep===null?undefined:'В среднем '+time(report.averages.sleep)}/>
      <Stat label="Последняя тренировка" value={last.workout?.data.title??'—'} icon={Dumbbell} detail={last.workout?stampLabel(last.workout.recorded_at,profile.timezone):undefined}/>
      <Stat label="Нагрузка за период" value={num(report.totals.volume,'кг × повт.')} icon={Dumbbell} detail={report.workouts.length?report.totals.sets+' рабочих подходов':undefined}/>
      <Stat label="Восстановление" value={num(report.recovery.score,'/ 100')} icon={HeartPulse} detail={report.recovery.score===null?'Мало данных':report.recovery.confidence==='high'?'Больше исходных данных':'Ограниченная оценка'}/>
      <Stat label="Шаги за период" value={num(report.totals.steps,'шагов')} icon={Activity} detail={report.totals.active_minutes===null?undefined:time(report.totals.active_minutes)+' активности'}/>
    </div>
    <section className="stack" aria-label="Аналитика за период">
      <div className="row between cf-wrap"><h2>Аналитика за период</h2><small>{periodLabel}</small><a href="#analytics">Вся аналитика</a></div>
      <div className="cf-two"><Chart title="Калории по дням" points={series(report,'kcal')} unit="ккал" method="sum"/>
        <Chart title="Тренировочная нагрузка по дням" points={series(report,'volume')} unit="кг × повт." method="sum"/>
        <Chart title="Динамика веса" points={series(report,'weight')} unit="кг"/><Macro report={report}/>
      </div>
    </section>
    <section className="panel stack"><div className="row between"><h2>Последние записи</h2><a href="#history">Вся история</a></div>
      <Records profile={profile} rows={report.recent} changed={changed}/></section>
  </div>;
}

const targets = {load:'С внешним весом',bodyweight:'Собственный вес',added_load:'С отягощением',assisted:'С помощью',time:'На время',distance:'Дистанция'};
const equipment = {barbell:'Штанга',dumbbells:'Гантели',machine:'Тренажёр',cable:'Блок',bodyweight:'Собственный вес',other:'Другое'};
export function Training({report}:{report:Report}) {
  const [exercise,setExercise] = useState('');
  const [a,setA] = useState('');
  const [b,setB] = useState('');
  const picked=report.exercises.find(item=>item.key===exercise)??report.exercises[0];
  const left=report.workouts.find(row=>row.id===a)??report.workouts.at(-1);
  const right=report.workouts.find(row=>row.id===b)??report.workouts.at(-2);
  const workoutDays=report.series.filter(row=>row.sessions>0);
  const pause=workoutDays.length>1?Math.max(...workoutDays.slice(1).map((row,index)=>Math.round((Date.parse(row.date)-Date.parse(workoutDays[index].date))/86400000)-1)):null;
  return <div className="stack cf-report">
    <div className="cf-stat-grid"><Stat label="Тренировки" value={report.workouts.length?num(report.totals.sessions):'—'}/><Stat label="Рабочие подходы" value={report.workouts.length?num(report.totals.sets):'—'}/>
      <Stat label="Повторения" value={num(report.totals.reps)}/><Stat label="Общая длительность" value={time(report.totals.duration===null?null:report.totals.duration/60)}/><Stat label="Самый длинный перерыв" value={num(pause,'дн.')}/></div>
    <div className="cf-two"><Chart title="Объём по дням" points={series(report,'volume')} unit="кг × повт." method="sum"/><Chart title="Частота тренировок" points={series(report,'sessions')} unit="занятий" method="sum"/></div>
    <section className="panel stack"><h2>Нагрузка по мышцам</h2>
      {report.muscles.length?<dl className="cf-kv">{report.muscles.map(row=><div key={row.muscle}><dt>{row.muscle}</dt><dd>{num(row.sets,'подх.')}</dd></div>)}</dl>:<Empty>Нет рабочих подходов с указанием мышц.</Empty>}
      <small>Подход распределяется поровну между указанными для упражнения группами мышц.</small>
    </section>
    <section className="panel stack"><h2>История упражнения</h2>
      {picked?<><label className="field">Упражнение<select value={picked.key} onChange={event=>setExercise(event.target.value)}>{report.exercises.map(row=><option key={row.key} value={row.key}>{row.name} · {equipment[row.equipment]} · {targets[row.mode]}</option>)}</select></label>
        <div className="cf-stat-grid"><Stat label="Макс. рабочий вес" value={num(picked.best_load,'кг')} detail={picked.personal_record??undefined}/><Stat label="Расчётный 1ПМ" value={num(picked.best_e1rm,'кг')}/><Stat label="Изменение веса" value={num(picked.change,'кг')}/></div>
        <div className="cf-two"><Chart title="Рабочий вес" points={picked.points.map(row=>({date:row.date,value:row.load}))} unit="кг"/>
          <Chart title={picked.mode==='time'?'Лучшее время':picked.mode==='distance'?'Наибольшая дистанция':'Лучший подход по повторениям'} points={picked.points.map(row=>({date:row.date,value:picked.mode==='time'?row.max_seconds:picked.mode==='distance'?row.max_distance:row.best_reps}))} unit={picked.mode==='time'?'с':picked.mode==='distance'?'м':'повт.'}/></div>
        <small>Расчётный 1ПМ по формуле Эпли применяется к внешнему весу и подходам до 10 повторений. Вес гантелей сравнивается по тому формату, в котором он был записан.</small>
        <p>Сон и сила {relation(picked.sleep_strength)} · отдых и сила {relation(picked.rest_strength)}</p>
      </>:<Empty/>}
    </section>
    <section className="panel stack"><h2>Сравнение тренировок</h2>
      {left&&right?<><div className="cf-controls">{([[left,setA],[right,setB]] as const).map(([row,update],index)=><label className="field" key={index}>Тренировка {index+1}<select value={row.id} onChange={event=>update(event.target.value)}>{report.workouts.map(item=><option key={item.id} value={item.id}>{item.at.slice(0,10)} · {item.title}</option>)}</select></label>)}</div>
        <div className="cf-two">{[left,right].map((row,index)=><div className="cf-compare" key={index}><h3>{row.title}</h3><p>{num(row.volume,'кг × повт.')} · {num(row.sets,'подх.')} · {time(row.duration===null?null:row.duration/60)}</p>{row.kcal!==null&&<p>Оценка {num(row.kcal,'ккал')} · {row.kcal_source}</p>}</div>)}</div>
      </>:<Empty>Для сравнения нужны две завершённые тренировки.</Empty>}
    </section>
  </div>;
}

export function Health({section,report}:{section:string;report:Report}) {
  if(section==='nutrition')return <div className="stack cf-report"><div className="cf-stat-grid">
    <Stat label="Калории в среднем" value={num(report.averages.kcal,'ккал / день')} icon={Utensils}/>
    <Stat label="Приёмов пищи в дни с записями" value={num(report.averages.meals)}/>
    <Stat label="Приёмов с оценочными значениями" value={num(report.series.reduce((sum,row)=>sum+row.estimated_meals,0))}/>
    </div><div className="cf-two"><Chart title="Калории по дням" points={series(report,'kcal')} unit="ккал" method="sum"/><Macro report={report}/></div>
    <Chart title="Питание" points={series(report,'kcal')} unit="ккал" second={{points:series(report,'steps'),title:'Шаги',unit:'шагов'}}/></div>;
  if(section==='body')return <div className="stack cf-report"><div className="cf-two">
    <Chart title="Вес" points={series(report,'weight')} unit="кг"/>
    <section className="panel stack"><h3>Изменения за период</h3><dl className="cf-kv"><div><dt>Вес</dt><dd>{num(report.weight_change,'кг')}</dd></div>{report.measurements.map(row=><div key={row.metric}><dt>{measureName(row.metric)}</dt><dd>Среднее {num(row.mean)} · изменение {num(row.change)}</dd></div>)}</dl></section>
    {report.measurements.map(row=><Chart key={row.metric} title={measureName(row.metric)} points={row.points}/>)}</div></div>;
  if(section==='sleep')return <div className="stack cf-report"><div className="cf-stat-grid">
    <Stat label="Средний сон" value={time(report.averages.sleep)} icon={Moon}/>
    <Stat label="Разброс времени засыпания" value={time(report.sleep.bedtime_spread)}/>
    <Stat label="Разброс времени пробуждения" value={time(report.sleep.wake_spread)}/>
    <Stat label="В среднем ниже возрастного ориентира" value={time(report.sleep.shortage_minutes)} detail={report.sleep.minimum===null?'Укажите дату рождения':'Нижняя граница '+time(report.sleep.minimum)}/>
    </div><div className="cf-two"><Chart title="Продолжительность сна" points={series(report,'sleep')} unit="мин"/><Chart title="Время пробуждения" points={series(report,'wake')} unit="мин после полуночи"/><Chart title="Засыпание" points={series(report,'bedtime')} unit="мин после полуночи"/></div>
    <small>Сон относится к дате пробуждения в часовом поясе профиля. Ориентир по продолжительности — <a href="https://www.cdc.gov/sleep/about/index.html" rel="noreferrer" target="_blank">CDC</a>.</small></div>;
  if(section==='water')return <div className="stack cf-report"><div className="cf-stat-grid"><Stat label="Всего жидкости" value={num(report.totals.water,'мл')} icon={Droplet}/><Stat label="Среднее за дни с записями" value={num(report.averages.water,'мл')}/></div>
    <div className="cf-two"><Chart title="Жидкость по дням" points={series(report,'water')} unit="мл" method="sum"/><Chart title="Распределение по часам" points={report.water_by_hour.map((value,index)=>({date:String(index).padStart(2,'0')+':00',value}))} unit="мл"/></div></div>;
  return <div className="stack cf-report">
    <section className="panel stack"><h2>Оценка восстановления</h2><strong className="cf-score">{num(report.recovery.score,'/ 100')}</strong>
      <p className="muted">{report.recovery.score===null?'Для оценки пока мало данных.':report.recovery.confidence==='high'?'Оценка учитывает несколько разных показателей.':'Оценка опирается на ограниченный набор показателей.'}</p>
      {report.recovery.factors.length>0&&<dl className="cf-kv">{report.recovery.factors.map(row=><div key={row.label}><dt>{row.label} · {row.observed}</dt><dd>{num(row.score,'/ 100')}</dd></div>)}</dl>}
      <small>Это ориентир для дневника. За динамикой пульса и HRV следим после семи отдельных дней наблюдений. Среднее баллов доступных факторов даёт итоговую оценку.</small>
    </section>
    <div className="cf-two"><Chart title="Готовность к тренировке" points={series(report,'readiness')} unit="/ 10"/><Chart title="Пульс в покое" points={series(report,'pulse')} unit="уд/мин"/><Chart title="HRV" points={series(report,'hrv')} unit="мс"/><Chart title="Активность" points={series(report,'steps')} unit="шагов"/></div>
  </div>;
}
const relation = (stat:{r:number|null;days:number}) => stat.r===null?'недостаточно сопоставимых данных ('+stat.days+')':'r = '+num(stat.r)+' · '+stat.days+' дн.';
const relationshipLabels = {sleep_recovery:'Сон и готовность',sleep_load:'Сон и тренировочная нагрузка',sleep_mood:'Сон и настроение',load_fatigue:'Нагрузка и усталость',kcal_steps:'Питание и шаги',kcal_weight:'Питание и вес'};
const chartMetrics={weight:['Вес','кг'],sleep:['Сон','мин'],water:['Вода','мл'],kcal:['Питание','ккал'],steps:['Шаги','шагов'],volume:['Нагрузка','кг × повт.'],fatigue:['Усталость','/ 10'],readiness:['Готовность','/ 10']} as const;
export function General({report,comparison}:{report:Report;comparison:Report|null}) {
  const [a,setA]=useState<keyof typeof chartMetrics>('sleep');
  const [b,setB]=useState<keyof typeof chartMetrics>('readiness');
  return <div className="stack cf-report"><div className="cf-stat-grid">
    <Stat label="Дни с записями" value={num(report.recorded_days)}/><Stat label="Дни без записей" value={num(report.missing_days)}/>
    <Stat label="Средняя калорийность" value={num(report.averages.kcal,'ккал')}/><Stat label="Средний сон" value={time(report.averages.sleep)}/>
    </div>
    {comparison&&<section className="panel stack"><h2>Сравнение периодов</h2><dl className="cf-kv">
      <div><dt>Сон в среднем</dt><dd>{time(report.averages.sleep)} / {time(comparison.averages.sleep)}</dd></div>
      <div><dt>Калории в среднем</dt><dd>{num(report.averages.kcal)} / {num(comparison.averages.kcal)}</dd></div>
      <div><dt>Вода в среднем</dt><dd>{num(report.averages.water,'мл')} / {num(comparison.averages.water,'мл')}</dd></div>
      <div><dt>Тренировки</dt><dd>{report.totals.sessions} / {comparison.totals.sessions}</dd></div>
      <div><dt>Изменение веса</dt><dd>{num(report.weight_change,'кг')} / {num(comparison.weight_change,'кг')}</dd></div>
    </dl></section>}
    <section className="panel stack"><h2>Совмещённый график</h2><div className="cf-controls">
      {([[a,setA],[b,setB]] as const).map(([value,setValue],index)=><label className="field" key={index}>{index===0?'Первый показатель':'Второй показатель'}<select value={value} onChange={event=>setValue(event.target.value as keyof typeof chartMetrics)}>{Object.entries(chartMetrics).map(([key,[label]])=><option key={key} value={key}>{label}</option>)}</select></label>)}
    </div><Chart title={chartMetrics[a][0]} points={series(report,a)} unit={chartMetrics[a][1]} second={{title:chartMetrics[b][0],points:series(report,b),unit:chartMetrics[b][1]}}/></section>
    <section className="panel stack"><h2>Связи между показателями</h2><dl className="cf-kv">{Object.entries(report.relations).map(([key,value])=><div key={key}><dt>{relationshipLabels[key as keyof typeof relationshipLabels]}</dt><dd>{relation(value)}</dd></div>)}</dl>
      <small>Коэффициент корреляции описывает совпадение изменений в днях с обоими показателями. Причинную связь по нему определить нельзя.</small>
    </section>
    {report.recent.length>0&&<section className="panel stack"><h2>Из чего сложился отчёт</h2><ul className="cf-audit">{report.recent.map(row=><li key={row.id}>{heading(row)}</li>)}</ul></section>}
  </div>;
}

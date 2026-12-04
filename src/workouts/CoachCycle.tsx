import {useMemo,useState} from 'react';
import {newId,today,useCollection,writeRecords,exportRecords} from '../store';
import {useExercises} from './Library';
import type {WorkoutRow} from './engine';
import {alternatives,buildTemplate,defaultDays,equipmentFromText,reviewCycle,schedule,weekdayOptions,type EquipmentMode,type Assessment} from './coachPlan';
import {dateOffset,type CoachProfile} from './coachRules';

type Plan={id:string;date:string;title:string;notes?:string;programId?:string;coachCycleId?:string};
type Cycle={id:string;kind:'coach-cycle';start:string;end:string;title:string;programIds:string[];planIds:string[];createdAt:string};
const isCycle=(row:unknown):row is Cycle=>{
  if(!row||typeof row!=='object')return false;
  const c=row as Partial<Cycle>;
  return c.kind==='coach-cycle'&&typeof c.id==='string'&&typeof c.title==='string'&&typeof c.start==='string'&&typeof c.end==='string'&&Array.isArray(c.programIds)&&Array.isArray(c.planIds);
};
export function CoachCycle({assessment,profile,history,navigate}:{assessment:Assessment;profile?:CoachProfile&{days?:string[]};history:WorkoutRow[];navigate:(page:string)=>void}){
  const catalog=useExercises();
  const plans=useCollection<Plan>('plannedWorkouts');
  const cycles=useCollection<Cycle>('recommendations').filter(isCycle);
  const [start,setStart]=useState(today());
  const [weeks,setWeeks]=useState(4);
  const [days,setDays]=useState(()=>defaultDays(profile));
  const [equipment,setEquipment]=useState<EquipmentMode>(()=>equipmentFromText(profile?.equipment));
  const [minutes,setMinutes]=useState(()=>profile?.duration&&profile.duration<=25?20:40);
  const [overrides,setOverrides]=useState<Record<string,string>>({});
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const validStart=start>=today()&&start<=dateOffset(today(),60);
  const end=validStart?dateOffset(start,weeks*7-1):'';
  const dates=useMemo(()=>validStart?schedule(start,weeks,days,plans.map(p=>p.date)):[],[start,weeks,days,plans,validStart]);
  const programs=[0,1].map(variant=>buildTemplate(equipment,variant,minutes,assessment,catalog,'preview-'+variant,overrides));
  const canSave=validStart&&confirmed&&dates.length>0&&programs.every(Boolean)&&!busy;
  const latest=cycles.slice().sort((a,b)=>b.start.localeCompare(a.start)).slice(0,6);
  function reset(){setConfirmed(false);setMessage('')}
  async function save(){
    if(!canSave)return;
    setBusy(true);setMessage('');
    try{
      const data=await exportRecords();
      const fresh=(data.plannedWorkouts??[]) as Plan[];
      const current=schedule(start,weeks,days,fresh.map(p=>p.date));
      if(JSON.stringify(current)!==JSON.stringify(dates))throw Error('Календарь изменился. Проверьте даты заново.');
      const id=newId();
      const saved=programs.map((program,index)=>({...program!,id:newId(),title:'Цикл '+(index===0?'A':'B')+' · '+start,days:[]}));
      const rows:Plan[]=dates.map(d=>({id:newId(),date:d.date,title:saved[d.variant].title,programId:saved[d.variant].id,coachCycleId:id,notes:'План, не обязательство. Перед занятием проверьте сон и самочувствие.'}));
      const cycle:Cycle={id,kind:'coach-cycle',start,end,title:'Цикл '+weeks+' нед. · '+start,programIds:saved.map(p=>p.id),planIds:rows.map(r=>r.id),createdAt:new Date().toISOString()};
      await writeRecords([...saved.map(row=>({collection:'programs',row})),...rows.map(row=>({collection:'plannedWorkouts',row})),{collection:'recommendations',row:cycle}]);
      setConfirmed(false);setMessage('Календарный цикл сохранён. Каждую тренировку нужно заново согласовать с текущим самочувствием.');
    }catch(error){setMessage(error instanceof Error?error.message:'Не удалось сохранить цикл.')}
    finally{setBusy(false)}
  }
  return <section className="panel stack">
    <div><p className="eyebrow">SMART COACH · 2.0</p><h2>План на несколько недель</h2></div>
    <p className="muted">Чередование двух шаблонов. Даты — намерения, а не обязательная нагрузка. Веса и повторения выбираются вручную; объём не растёт автоматически. Предпочтения анкеты — только начальные значения.</p>
    <div className="grid workout-form-grid">
      <label className="field">Начало цикла<input type="date" min={today()} max={dateOffset(today(),60)} value={start} onChange={e=>{setStart(e.target.value);reset()}}/></label>
      <label className="field">Длительность цикла<select value={weeks} onChange={e=>{setWeeks(Number(e.target.value));reset()}}>{[2,4,6].map(n=><option key={n} value={n}>{n} недель</option>)}</select></label>
      <label className="field">Оборудование для цикла<select value={equipment} onChange={e=>{setEquipment(e.target.value as EquipmentMode);setOverrides({});reset()}}><option value="home">Без оборудования</option><option value="dumbbells">Гантели и опора</option><option value="gym">Оборудованный зал</option></select></label>
      <label className="field">Время занятия (ориентир)<select value={minutes} onChange={e=>{setMinutes(Number(e.target.value));reset()}}><option value={20}>Около 20 мин</option><option value={40}>Около 40 мин</option></select></label>
    </div>
    <fieldset className="workout-fieldset"><legend>Дни недели (до 3)</legend><div className="row">{weekdayOptions.map(([day,label])=><button type="button" className={'chip'+(days.includes(day)?' selected':'')} aria-pressed={days.includes(day)} disabled={!days.includes(day)&&days.length>=3} key={day} onClick={()=>{setDays(old=>old.includes(day)?old.filter(x=>x!==day):[...old,day]);reset()}}>{label}</button>)}</div></fieldset>
    <p className="muted">Даты рядом с другой запланированной тренировкой пропускаются. Не нужно наверстывать пропущенные дни. Длительность и количество занятий — не гарантии безопасной нагрузки.</p>
    <div className="coach-cycle-grid">{[0,1].map(index=><div className="coach-plan stack" key={index}><h3>Шаблон {index===0?'A':'B'}</h3>{programs[index]?programs[index]!.exercises.map(item=>{
      const exercise=catalog.find(e=>e.id===item.exerciseId);
      return <div key={item.exerciseId}><strong>{exercise?.name??item.exerciseId}</strong><p className="muted">{item.sets} подх. · нагрузка вручную</p></div>;
    }):<p className="muted">Черновик недоступен при текущих данных или выбранной комбинации.</p>}</div>)}</div>
    {programs.every(Boolean)&&<details><summary>Подобрать альтернативы упражнений</summary>{[0,1].flatMap(index=>buildTemplate(equipment,index,minutes,assessment,catalog,'base')?.exercises??[]).filter((item,i,all)=>all.findIndex(x=>x.exerciseId===item.exerciseId)===i).map(item=>{
      const ex=catalog.find(e=>e.id===item.exerciseId);
      if(!ex)return null;
      const options=alternatives(ex,equipment,catalog);
      if(!options.length)return null;
      return <label key={item.exerciseId} className="field">{ex.name}<select value={overrides[item.exerciseId]??item.exerciseId} onChange={e=>{setOverrides(old=>({...old,[item.exerciseId]:e.target.value}));reset()}}><option value={ex.id}>Оставить исходное</option>{options.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>;
    })}<small className="muted">Альтернативы по основной группе, типу нагрузки и доступному оборудованию, не полные биомеханические аналоги.</small></details>}
    <h3>Календарь · {dates.length} дат</h3>
    {dates.length>0?<div className="coach-cycle-dates">{dates.map(d=><div key={d.date}><small>Неделя {d.week}</small><strong>{d.date.slice(5).split('-').reverse().join('.')}</strong><span>Шаблон {d.variant===0?'A':'B'}</span></div>)}</div>:<p className="muted">Выберите допустимые даты и дни недели.</p>}
    <p className="muted">Цели: {profile?.goals?.join(', ')||'не заданы'}. Этот цикл использует общие движения и не обещает конкретных результатов.</p>
    <label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Проверил оборудование, упражнения и расписание.</label>
    <button className="btn primary align-start" type="button" disabled={!canSave} onClick={()=>void save()}>Сохранить цикл в календарь</button>
    {message&&<p role="status">{message}</p>}
    <div className="row"><button className="btn" type="button" onClick={()=>navigate('calendar')}>Календарь</button><button className="btn" type="button" onClick={()=>navigate('programs')}>Шаблоны цикла</button></div>
    {latest.length>0&&<><h3>Сохранённые циклы</h3>{latest.map(c=>{
      const relevant=plans.filter(p=>c.planIds.includes(p.id));
      const summary=reviewCycle(c.start,c.end<today()?c.end:today(),relevant,history);
      return <div key={c.id} className="coach-plan stack"><strong>{c.title}</strong><p>{c.start} — {c.end}</p><p>Запланированных дат всего: {relevant.length}. До сегодня: {summary.plannedDays}. Дней с любыми тренировками: {summary.recordedDays}. Совпали по дате: {summary.matchedDays}.</p><p className="muted">Рабочих подходов за прошедшие даты: {summary.workingSets}. Совпадение дат не подтверждает выполнение именно шаблона.</p></div>;
    })}</>}
  </section>;
}

import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Dumbbell, Timer, Trophy } from 'lucide-react';
import { workoutStats } from '../../supabase/functions/health/analytics';
import type { Saved } from '../../supabase/functions/health/schema';
import { Chart, type Point } from './PerformanceChart';
import { duration, Intelligence, series, Stat, valueOf, type Report } from './CloudAnalytics';
import { Empty, Records } from './CloudRecords';
import type { CloudProfile } from './client';
import { muscleNames, muscleSummary, type Muscle } from './performance';
import { num, stampLabel } from './presentation';

const modes = {load:'Внешний вес',bodyweight:'Собственный вес',added_load:'Отягощение',assisted:'С поддержкой',time:'На время',distance:'Дистанция'};
const equipment = {barbell:'Штанга',dumbbells:'Гантели',machine:'Тренажёр',cable:'Блок',bodyweight:'Собственный вес',other:'Другое'};
const workoutLink = (id: string) => '#workout?id='+encodeURIComponent(id);
const exerciseLink = (id: string) => '#exercise?key='+encodeURIComponent(id);

const silhouette = 'M63 40 Q53 46 41 47 Q29 49 25 63 L18 92 14 112 6 144 Q4 156 12 158 L20 153 28 136 40 112 46 94 48 112 43 139 43 166 48 190 44 214 48 239 40 250 Q40 255 61 254 L66 245 68 220 71 203 77 176 81 164 85 176 91 203 94 220 96 245 101 254 Q122 255 122 250 L114 239 118 214 114 190 119 166 119 139 114 112 116 94 122 112 134 136 142 153 150 158 Q158 156 156 144 L148 112 144 92 137 63 Q133 49 121 47 Q109 46 99 40 L95 32 67 32Z';
const primary: Partial<Record<Muscle,string>> = {
  chest:'M48 54 Q62 45 78 52 L78 79 Q61 81 46 71 Z M84 52 Q100 45 114 54 L116 71 Q101 81 84 79Z',
  anterior:'M37 49 Q44 46 48 54 L43 70 33 73 29 62Z M125 49 Q118 46 114 54 L119 70 129 73 133 62Z',
  lateral:'M29 61 Q24 66 23 79 L31 78 40 71 34 71Z M133 61 Q138 66 139 79 L131 78 122 71 128 71Z',
  biceps:'M25 81 L39 75 37 94 29 108 20 104Z M137 81 L123 75 125 94 133 108 142 104Z',
  forearms:'M18 108 L28 112 23 131 15 145 9 142Z M144 108 L134 112 139 131 147 145 153 142Z',
  abs:'M64 83 Q81 85 98 83 L99 113 81 137 63 113Z',
  quadriceps:'M48 134 Q61 132 73 146 L71 168 62 190 49 185 45 163Z M114 134 Q101 132 89 146 L91 168 100 190 113 185 117 163Z',
  adductors:'M74 139 L81 149 88 139 87 164 83 180 81 170 79 180 75 164Z',
  calves:'M49 193 L61 195 66 208 62 226 53 239 47 218Z M113 193 L101 195 96 208 100 226 109 239 115 218Z',
};
const reverse: Partial<Record<Muscle,string>> = {
  posterior:'M36 49 Q46 45 49 54 L43 69 29 75 28 62Z M126 49 Q116 45 113 54 L119 69 133 75 134 62Z',
  lateral:'M27 58 Q23 65 23 79 L29 78 34 68Z M135 58 Q139 65 139 79 L133 78 128 68Z',
  traps:'M81 42 Q68 44 56 50 L64 65 81 95 98 65 106 50 Q94 44 81 42Z',
  lats:'M47 64 L55 57 77 98 75 116 57 105 50 86Z M115 64 L107 57 85 98 87 116 105 105 112 86Z',
  lumbar:'M57 110 L76 118 81 107 86 118 105 110 102 129 81 143 60 129Z',
  triceps:'M25 80 L41 72 38 92 31 107 20 103Z M137 80 L121 72 124 92 131 107 142 103Z',
  forearms:primary.forearms,
  glutes:'M52 136 Q67 128 78 143 L78 160 60 169 47 161Z M110 136 Q95 128 84 143 L84 160 102 169 115 161Z',
  hamstrings:'M48 165 Q58 177 74 164 L72 180 63 198 51 190Z M114 165 Q104 177 88 164 L90 180 99 198 111 190Z',
  calves:'M49 195 Q59 191 66 205 L63 218 55 238 50 225 46 212Z M113 195 Q103 191 96 205 L99 218 107 238 112 225 116 212Z',
};

function MuscleMap({report,zone}:{report:Report;zone:string}) {
  const muscles=useMemo(()=>muscleSummary(report.workouts,zone),[report.workouts,zone]);
  const [picked,setPicked]=useState('');
  const ranked=[...muscles].sort((a,b)=>b[1].sets-a[1].sets);
  const selected=picked||ranked[0]?.[0]||'chest';
  const detail=muscles.get(selected);
  const max=ranked[0]?.[1].sets??1;
  const label=(key:string)=>muscleNames[key as Muscle]??key;
  return <section className="panel cf-muscle-panel stack">
    <div className="row between cf-wrap"><h2>Карта нагрузки</h2><label className="field">Мышечная группа<select value={selected} onChange={event=>setPicked(event.target.value)}>{[...new Set([...Object.keys(muscleNames),...muscles.keys()])].map(id=><option key={id} value={id}>{label(id)}</option>)}</select></label></div>
    <div className="cf-muscle-content">
      <div className="cf-anatomy">
        {([[primary,'Спереди'],[reverse,'Сзади']] as const).map(([regions,view])=><figure key={view}>
          <svg viewBox="0 0 162 260" role="group" aria-label={'Мышцы · '+view.toLowerCase()}>
            <path d={silhouette} className="cf-anatomy-base"/>
            <path d="M66 14 Q68 3 81 3 Q94 3 96 14 L96 25 Q94 39 81 41 Q68 39 66 25Z" className="cf-anatomy-base"/>
            {Object.entries(regions).map(([id,path])=>{
              const amount=muscles.get(id)?.sets??0;
              return <path key={id} d={path} tabIndex={0} role="button" aria-pressed={selected===id} aria-label={label(id)+' · '+(amount?num(amount,'подх.'):'нет данных')}
                className={'cf-muscle-region'+(selected===id?' chosen':'')} fill={amount?'var(--accent)':'var(--raised)'}
                fillOpacity={amount?0.25+0.75*amount/max:1} onClick={()=>setPicked(id)}
                onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setPicked(id);}}}><title>{label(id)}</title></path>;
            })}
          </svg><figcaption>{view}</figcaption>
        </figure>)}
      </div>
      <div className="cf-muscle-detail stack">
        <h3>{label(selected)}</h3>
        {detail?<><dl className="cf-kv">
          <div><dt>Доля рабочих подходов</dt><dd>{num(detail.sets)}</dd></div>
          <div><dt>Тренировок</dt><dd>{detail.workouts}</dd></div>
          <div><dt>Последняя тренировка</dt><dd><a href={'#calendar?date='+detail.last}>{detail.last}</a></dd></div>
          <div><dt>Последний интервал</dt><dd>{valueOf(detail.interval,'дн.')}</dd></div>
          {!!(detail.direct+detail.indirect)&&<><div><dt>Прямые подходы с разметкой</dt><dd>{num(detail.direct)}</dd></div>
            <div><dt>Косвенные подходы с разметкой</dt><dd>{num(detail.indirect)}</dd></div></>}
        </dl><p>{detail.exercises.join(' · ')}</p><Chart title="Рабочие подходы" points={detail.days} mode="bars" unit="подх." dayLinks/></>:<Empty>Нет рабочих подходов с этой группой за период.</Empty>}
      </div>
    </div>
    <small className="muted">Подход делится поровну между указанными группами. Цвет отражает зарегистрированную нагрузку.</small>
  </section>;
}

type Exercise = Report['exercises'][number];
type Metric = 'load'|'best_reps'|'volume'|'e1rm'|'sets'|'max_seconds'|'max_distance'|'assistance'|'mean_rpe'|'mean_rir'|'mean_rest';
const exerciseMetrics:Record<Metric,[string,string]> = {load:['Рабочий вес','кг'],best_reps:['Повторения в подходе','повт.'],
  volume:['Тоннаж','кг × повт.'],e1rm:['Расчётный 1ПМ','кг'],sets:['Рабочие подходы','подх.'],
  max_seconds:['Длительность','с'],max_distance:['Дистанция','м'],assistance:['Максимальная помощь','кг'],
  mean_rpe:['Средняя RPE','/ 10'],mean_rir:['Средний RIR','повт.'],mean_rest:['Средний отдых','с']};
const byMode:Record<Exercise['mode'],Metric[]> = {load:['load','e1rm','volume','best_reps'],added_load:['load','volume','best_reps'],
  bodyweight:['best_reps'],assisted:['assistance','best_reps'],time:['max_seconds'],distance:['max_distance']};

function ExercisePanel({item,report,zone}:{item:Exercise;report:Report;zone:string}) {
  const [choice,setChoice]=useState<Metric>(byMode[item.mode][0]);
  const choices=[...byMode[item.mode],'sets','mean_rpe','mean_rir','mean_rest'] as Metric[];
  const active=choices.includes(choice)?choice:choices[0];
  const metrics:Point[]=item.points.map(row=>({date:row.date,value:row[active]??null,href:workoutLink(row.workout_id)}));
  const [label,unit]=exerciseMetrics[active];
  const last=item.points.at(-1), previous=item.points.at(-2);
  return <div className="stack cf-report">
    <a className="btn align-start" href="#workouts"><ArrowLeft size={17}/> Все упражнения</a>
    <div className="panel cf-training-header"><div><h2>{item.name}</h2><p>{equipment[item.equipment]} · {modes[item.mode]}</p></div><Dumbbell size={36}/></div>
    <div className="cf-stat-grid"><Stat label="Макс. рабочий вес" value={valueOf(item.best_load,'кг')} detail={item.personal_record??undefined}/><Stat label="Расчётный 1ПМ" value={valueOf(item.best_e1rm,'кг')}/><Stat label="Рабочие подходы" value={valueOf(item.points.reduce((sum,row)=>sum+row.sets,0))}/><Stat label={label+' · последняя запись'} value={valueOf(last?.[active],unit)} detail={previous?.[active]!=null?'Предыдущая · '+num(previous[active],unit):undefined}/></div>
    <label className="field cf-labeled-control">Метрика упражнения<select value={active} onChange={event=>setChoice(event.target.value as Metric)}>{choices.map(key=><option key={key} value={key}>{exerciseMetrics[key][0]}</option>)}</select></label>
    <Chart title={label} points={metrics} unit={unit}/>
    <section className="panel stack"><h2>Выполнения</h2>{[...item.points].reverse().map((row,index)=>{
      const session=report.workouts.find(workout=>workout.id===row.workout_id);
      return <a className="cf-session-link" key={row.workout_id+index} href={workoutLink(row.workout_id)}><span><strong>{session?.title??'Тренировка'}</strong><small>{session?stampLabel(session.at,zone):row.date}</small></span><span>{valueOf(row[active],unit)}</span><ArrowRight size={17}/></a>;
    })}</section>
  </div>;
}

export function Training({report,profile,exercise,previous}:{report:Report;profile:CloudProfile;exercise?:string;previous:Report|null}) {
  const [a,setA]=useState('');
  const [b,setB]=useState('');
  const current=report.exercises.find(item=>item.key===exercise);
  if(exercise)return current?<ExercisePanel key={exercise} item={current} report={report} zone={profile.timezone}/>:<div className="panel stack"><Empty>Упражнение не найдено в выбранном периоде.</Empty><a href="#workouts">Все упражнения</a></div>;
  const left=report.workouts.find(row=>row.id===a)??report.workouts.at(-1);
  const right=report.workouts.find(row=>row.id===b)??report.workouts.at(-2);
  const recordedDuration=report.workouts.filter(row=>row.duration!==null).length;
  return <div className="stack cf-report">
    <div className="panel cf-training-header"><div><h2>Рабочий объём</h2><strong>{valueOf(report.totals.volume,'кг × повт.')}</strong><p>Зарегистрированный внешний вес × повторения</p></div><Dumbbell size={38}/></div>
    <div className="cf-stat-grid">
      <Stat label="Тренировки" value={valueOf(report.workouts.length||null)} icon={Dumbbell}/><Stat label="Варианты упражнений" value={valueOf(report.exercises.length||null)}/>
      <Stat label="Рабочие подходы" value={valueOf(report.workouts.length?report.totals.sets:null)}/><Stat label="Повторения" value={valueOf(report.totals.reps)}/>
      <Stat label="Общая длительность" value={duration(report.totals.duration===null?null:report.totals.duration/60)} icon={Timer}/>
      <Stat label="Средняя длительность" value={duration(recordedDuration&&report.totals.duration!==null?report.totals.duration/recordedDuration/60:null)}/>
    </div>
    <div className="cf-two"><Chart title="Динамика тоннажа" points={series(report,'volume')} mode="bars" unit="кг × повт." method="sum" dayLinks/>
      <Chart title="Частота тренировок" points={series(report,'sessions').filter(row=>!!row.value)} mode="bars" method="sum" dayLinks/></div>
    <MuscleMap report={report} zone={profile.timezone}/>
    <section className="panel stack"><h2><Trophy size={20}/> Аналитика упражнений</h2>{report.exercises.length?report.exercises.map(item=><a href={exerciseLink(item.key)} className="cf-session-link" key={item.key}><span><strong>{item.name}</strong><small>{equipment[item.equipment]} · {modes[item.mode]}</small></span><span>{item.points.length} зап.</span><ArrowRight size={17}/></a>):<Empty/>}</section>
    {left&&right&&<section className="panel stack"><h2>Сравнение тренировок</h2>
      <div className="cf-two">{([[left,setA],[right,setB]] as const).map(([item,set],index)=><div className="stack" key={index}><label className="field">Тренировка {index+1}<select value={item.id} onChange={event=>set(event.target.value)}>{report.workouts.map(row=><option value={row.id} key={row.id}>{stampLabel(row.at,profile.timezone)} · {row.title}</option>)}</select></label>
        <dl className="cf-kv"><div><dt>Тоннаж</dt><dd>{valueOf(item.volume,'кг × повт.')}</dd></div><div><dt>Подходы</dt><dd>{item.sets}</dd></div><div><dt>Длительность</dt><dd>{duration(item.duration===null?null:item.duration/60)}</dd></div></dl></div>)}</div>
    </section>}
    <Intelligence report={report} previous={previous}/>
  </div>;
}

export function WorkoutDetail({row,profile,changed}:{row:Saved;profile:CloudProfile;changed:()=>void}) {
  if(row.type!=='workout')return <Empty>Тренировка недоступна.</Empty>;
  const stats=workoutStats(row);
  return <div className="stack cf-report"><a className="btn align-start" href="#workouts"><ArrowLeft size={17}/> Тренировки</a>
    <div className="panel cf-training-header"><div><h2>{row.data.title}</h2><p>{stampLabel(row.recorded_at,profile.timezone)}</p></div><Dumbbell size={37}/></div>
    <div className="cf-stat-grid"><Stat label="Длительность" value={duration(stats.duration===null?null:stats.duration/60)}/><Stat label="Рабочие подходы" value={num(stats.sets)}/><Stat label="Тоннаж" value={valueOf(stats.volume,'кг × повт.')}/></div>
    <section className="panel stack"><h2>Упражнения и подходы</h2><Records profile={profile} rows={[row]} changed={changed} editable create={false} expanded/></section>
  </div>;
}

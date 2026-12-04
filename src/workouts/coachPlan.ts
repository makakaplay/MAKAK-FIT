import type { Exercise } from './catalog';
import type { Program } from './Programs';
import type { WorkoutRow } from './engine';
import { dateOffset,conservativeDraft,type coachAssessment } from './coachRules';

export type EquipmentMode='home'|'dumbbells'|'gym';
export type Assessment=ReturnType<typeof coachAssessment>;
export const weekdayOptions=[[1,'Пн'],[2,'Вт'],[3,'Ср'],[4,'Чт'],[5,'Пт'],[6,'Сб'],[0,'Вс']] as const;
const weekday=(date:string)=>new Date(date+'T12:00:00Z').getUTCDay();
export function allowedEquipment(mode:EquipmentMode,equipment:string){
  return equipment==='Без оборудования'||(mode==='dumbbells'&&equipment==='Гантели')||(mode==='gym'&&['Гантели','Штанга','Гири','Тренажёр','Кроссовер','Турник и брусья'].includes(equipment));
}
const templates:Record<EquipmentMode,string[][]>={
  home:[['body-squat','incline-push-up','glute-bridge','bird-dog'],['body-squat','incline-push-up','standing-calf','dead-bug']],
  dumbbells:[['db-squat','dumbbell-bench','db-row','dead-bug'],['db-rdl','incline-push-up','db-row','standing-calf']],
  gym:[['goblet-squat','dumbbell-bench','cable-row','plank'],['leg-press','db-press','lat-pulldown','standing-calf']],
};
export function defaultDays(profile?:{days?:string[];frequency?:number}){
  const n=Math.max(1,Math.min(3,Math.floor(profile?.frequency||2)));
  const picked=weekdayOptions.filter(([,label])=>profile?.days?.includes(label)).map(([day])=>day);
  return picked.length?picked.slice(0,3):n===1?[1]:n===2?[2,5]:[1,3,5];
}
export function equipmentFromText(text?:string):EquipmentMode{
  const lower=text?.toLocaleLowerCase('ru')??'';
  if(lower.includes('без оборудования'))return 'home';
  return lower.includes('гантел')?'dumbbells':'home';
}
export function schedule(start:string,weeks:number,days:readonly number[],occupied:readonly string[]){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(Date.parse(start+'T12:00:00Z'))||![2,4,6].includes(weeks))return [];
  const selected=new Set(days.filter(d=>Number.isInteger(d)&&d>=0&&d<=6));
  if(!selected.size||selected.size>3)return [];
  const existing=new Set(occupied), result:{date:string;week:number;variant:number}[]=[];
  // Avoid scheduling on days that already have a plan or directly beside one.
  for(let i=0;i<weeks*7;i++){
    const date=dateOffset(start,i);
    if(!selected.has(weekday(date))||existing.has(date)||existing.has(dateOffset(date,-1))||existing.has(dateOffset(date,1)))continue;
    result.push({date,week:Math.floor(i/7)+1,variant:result.length%2});existing.add(date);
  }
  return result;
}
export function buildTemplate(mode:EquipmentMode,variant:number,minutes:number,assessment:Assessment,catalog:readonly Exercise[],id:string,overrides:Record<string,string>={}):Program|undefined{
  const ids=templates[mode][variant%2]??[];
  const items=ids.slice(0,minutes<=25?3:4).flatMap(original=>{
    const exercise=catalog.find(e=>e.id===(overrides[original]??original));
    if(!exercise||!allowedEquipment(mode,exercise.equipment))return [];
    return [{exerciseId:exercise.id,sets:2,rest:90}];
  });
  if(items.length!==Math.min(ids.length,minutes<=25?3:4)||new Set(items.map(x=>x.exerciseId)).size!==items.length)return undefined;
  // A multi-week calendar is a scheduling draft, not a progressive loading
  // prescription. A current assessment only permits equal/reduced volume.
  const source:Program={id,title:'Цикл '+(variant%2===0?'A':'B'),description:'Календарный черновик. Проверяйте готовность перед каждым занятием.',days:[],exercises:items};
  return conservativeDraft(source,assessment,id);
}
export function alternatives(exercise:Exercise,mode:EquipmentMode,catalog:readonly Exercise[]){
  return catalog.filter(e=>e.id!==exercise.id&&e.muscle===exercise.muscle&&e.mode===exercise.mode&&e.level==='Базовый'&&allowedEquipment(mode,e.equipment)).slice(0,6);
}
export function reviewCycle(start:string,end:string,plans:readonly {date:string;title:string}[],history:readonly WorkoutRow[]){
  const planned=plans.filter(p=>p.date>=start&&p.date<=end);
  const completed=history.filter(r=>r.date>=start&&r.date<=end&&r.data.endedAt!==undefined&&r.data.exercises.some(e=>e.sets.some(s=>s.doneAt!==undefined)));
  const days=new Set(completed.map(r=>r.date));
  return {plannedDays:new Set(planned.map(p=>p.date)).size,recordedDays:days.size,matchedDays:new Set(planned.filter(p=>days.has(p.date)).map(p=>p.date)).size,
    sessions:completed.length,workingSets:completed.reduce((n,r)=>n+r.data.exercises.reduce((m,e)=>m+e.sets.filter(s=>s.doneAt!==undefined&&s.kind!=='warmup').length,0),0)};
}

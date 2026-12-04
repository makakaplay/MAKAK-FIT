import type { WorkoutRow } from '../workouts/engine';
import { activeSeconds } from '../workouts/engine';
import type { SleepEntry, WellbeingEntry, MealEntry, WaterEntry } from './model';
import { dayOffset } from './sleepPro';

export type Range = { start: string; end: string };
export const inRange = (date: string, range: Range) => date >= range.start && date <= range.end;
export function previousRange(range: Range): Range | undefined {
  const count = (Date.parse(range.end+'T12:00:00Z')-Date.parse(range.start+'T12:00:00Z'))/86400000+1;
  if (!Number.isInteger(count) || count < 1 || count > 366) return undefined;
  return {start:dayOffset(range.start,-count),end:dayOffset(range.start,-1)};
}
export function monday(date: string) {
  const day = new Date(date+'T12:00:00Z').getUTCDay();
  return dayOffset(date,-((day+6)%7));
}
export function trainingStats(history: readonly WorkoutRow[], range: Range) {
  const sessions = history.filter(row => inRange(row.date,range) && row.data.endedAt !== undefined);
  const groups = new Map<string,{name:string;sets:number;volume:number}>();
  const weeks = new Map<string,{date:string;sessions:number;sets:number;volume:number}>();
  const dates = new Set<string>();
  let sets=0,volume=0,reps=0,minutes=0;
  for (const row of sessions) {
    const key=monday(row.date), week=weeks.get(key)??{date:key,sessions:0,sets:0,volume:0};
    week.sessions++; dates.add(row.date);
    minutes+=activeSeconds(row.data,row.data.endedAt!)/60;
    for (const exercise of row.data.exercises) {
      const group=groups.get(exercise.muscle)??{name:exercise.muscle,sets:0,volume:0};
      for (const set of exercise.sets) {
        if(set.doneAt===undefined||set.kind==='warmup')continue;
        const count=Number.isFinite(set.reps)&&set.reps!>0?set.reps!:0;
        const kg=Number.isFinite(set.kg)&&set.kg!>0?set.kg!:0;
        const load=kg*count;
        sets++; reps+=count; volume+=load;
        group.sets++; group.volume+=load; week.sets++; week.volume+=load;
      }
      if(group.sets)groups.set(group.name,group);
    }
    weeks.set(key,week);
  }
  const span=(Date.parse(range.end+'T12:00:00Z')-Date.parse(range.start+'T12:00:00Z'))/86400000+1;
  // Include weeks with no recorded training, but bound the chart to avoid
  // constructing huge calendars for imported multi-year archives.
  if(Number.isFinite(span)&&span>0&&span<=366) {
    for(let d=monday(range.start);d<=range.end;d=dayOffset(d,7))if(!weeks.has(d))weeks.set(d,{date:d,sessions:0,sets:0,volume:0});
  }
  return {sessions:sessions.length,days:dates.size,sets,reps,minutes,volume,
    groups:[...groups.values()].sort((a,b)=>b.sets-a.sets||a.name.localeCompare(b.name,'ru')),
    weeks:[...weeks.values()].sort((a,b)=>a.date.localeCompare(b.date))};
}
export function pearson(pairs: readonly {x:number;y:number}[]) {
  const valid=pairs.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
  if(valid.length<7)return undefined;
  const x=valid.reduce((n,p)=>n+p.x,0)/valid.length,y=valid.reduce((n,p)=>n+p.y,0)/valid.length;
  let xx=0,yy=0,xy=0;
  for(const p of valid){const dx=p.x-x,dy=p.y-y;xx+=dx*dx;yy+=dy*dy;xy+=dx*dy}
  return xx>0&&yy>0?Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy))):undefined;
}
export function reportSummary(range:Range,history:readonly WorkoutRow[],sleep:readonly SleepEntry[],wellbeing:readonly WellbeingEntry[],meals:readonly MealEntry[],water:readonly WaterEntry[],hideCalories:boolean) {
  const stats=trainingStats(history,range);
  const nightDays=new Map<string,number>();
  for(const row of sleep)if(row.kind==='night'&&inRange(row.date,range)&&Number.isFinite(row.minutes)&&row.minutes>0&&row.minutes<=1440)
    nightDays.set(row.date,Math.max(nightDays.get(row.date)??0,row.minutes));
  const food=meals.filter(r=>inRange(r.date,range));
  const checkins=wellbeing.filter(r=>inRange(r.date,range));
  const hydration=water.filter(r=>inRange(r.date,range));
  const average=nightDays.size?[...nightDays.values()].reduce((n,v)=>n+v,0)/nightDays.size:undefined;
  const rows:{label:string;value:string}[]=[
    {label:'Завершённые тренировки',value:String(stats.sessions)},
    {label:'Дней с тренировками',value:String(stats.days)},
    {label:'Рабочие подходы',value:String(stats.sets)},
    {label:'Тоннаж (кг × повторы)',value:stats.volume.toLocaleString('ru',{maximumFractionDigits:1})+' кг'},
    {label:'Записано ночей',value:String(nightDays.size)},
    {label:'Средняя длительность основной ночной записи',value:average===undefined?'Нет данных':Math.round(average/60*10)/10+' ч'},
    {label:'Дней с самочувствием',value:String(new Set(checkins.map(r=>r.date)).size)},
    {label:'Дней с записями питания',value:String(new Set(food.map(r=>r.date)).size)},
    {label:'Дней с записями воды',value:String(new Set(hydration.map(r=>r.date)).size)},
  ];
  if(!hideCalories&&food.length)rows.push({label:'Записанная энергия за период',value:food.reduce((n,r)=>n+r.kcal,0).toLocaleString('ru',{maximumFractionDigits:0})+' ккал'});
  return {rows,groups:stats.groups,weeks:stats.weeks};
}
export function escapeReport(value:unknown) {
  return String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
}
export function reportHtml(range:Range,summary:ReturnType<typeof reportSummary>) {
  const e=escapeReport;
  const table=(headers:string[],rows:(string|number)[][])=>'<table><thead><tr>'+headers.map(h=>'<th>'+e(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+e(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  return '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MAKAK FIT · Отчёт</title><style>@page{size:A4;margin:16mm}body{font:15px system-ui,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#172033;background:#fff}h1{font-size:30px;color:#30215a}h2{font-size:20px;margin-top:24px}table{width:100%;border-collapse:collapse;break-inside:auto}tr{break-inside:avoid}td,th{padding:9px;border-bottom:1px solid #d6dae2;text-align:left;overflow-wrap:anywhere}th{background:#eee9fa}small{color:#555}thead{display:table-header-group}@media print{body{margin:0;padding:0}}</style></head><body><p>MAKAK FIT / PERSONAL REPORT</p><h1>Отчёт за период</h1><p>'+e(range.start)+' — '+e(range.end)+'</p><h2>Сводка</h2>'+table(['Показатель','Значение'],summary.rows.map(r=>[r.label,r.value]))+'<h2>Рабочие подходы по мышцам</h2>'+table(['Основная группа','Подходы','Тоннаж, кг'],summary.groups.map(g=>[g.name,g.sets,Math.round(g.volume*100)/100]))+'<h2>Недели (понедельник — начало)</h2>'+table(['Неделя с','Тренировки','Подходы','Тоннаж, кг'],summary.weeks.map(w=>[w.date,w.sessions,w.sets,Math.round(w.volume*100)/100]))+'<p><small>Записи могут быть неполными. Нагрузка показана по основным мышцам; тоннаж — внешний записанный вес × повторения. Не является медицинской оценкой. Для PDF откройте файл в браузере и выберите Печать → Сохранить как PDF.</small></p></body></html>';
}

import type {WorkoutRow} from '../workouts/engine';
import type {BodyEntry,BodyMetric} from './model';
import {inRange,type Range} from './advancedAnalytics';
export function muscleDetails(history:readonly WorkoutRow[],range:Range,group:string){
  const exercises=new Map<string,{id:string;name:string;sets:number;days:Set<string>;volume:number}>();
  const days=new Set<string>();
  for(const row of history){
    if(row.data.endedAt===undefined||!inRange(row.date,range))continue;
    for(const e of row.data.exercises){
      if(e.muscle!==group)continue;
      const sets=e.sets.filter(s=>s.doneAt!==undefined&&s.kind!=='warmup');
      if(!sets.length)continue;
      const item=exercises.get(e.exerciseId)??{id:e.exerciseId,name:e.name,sets:0,days:new Set<string>(),volume:0};
      item.sets+=sets.length;item.days.add(row.date);days.add(row.date);
      for(const s of sets)if(Number.isFinite(s.kg)&&Number.isFinite(s.reps)&&s.kg!>=0&&s.reps!>=0)item.volume+=s.kg!*s.reps!;
      exercises.set(e.exerciseId,item);
    }
  }
  return {days:days.size,last:[...days].sort().at(-1),exercises:[...exercises.values()].sort((a,b)=>b.sets-a.sets||a.name.localeCompare(b.name,'ru'))};
}
export function measurementSeries(rows:readonly BodyEntry[],metric:BodyMetric,range:Range){
  const map=new Map<string,number>();
  for(const row of rows){
    const value=row[metric];
    if(!inRange(row.date,range)||!Number.isFinite(value)||value===undefined||map.has(row.date))continue;
    map.set(row.date,value);
  }
  return [...map].sort(([a],[b])=>a.localeCompare(b)).map(([date,value])=>({date,value}));
}
export function chartCoordinates(points:readonly {date:string;value:number}[]){
  const valid=points.filter(p=>Number.isFinite(p.value)&&Number.isFinite(Date.parse(p.date+'T12:00:00Z')));
  if(!valid.length)return [];
  const sorted=[...valid].sort((a,b)=>a.date.localeCompare(b.date));
  let lo=Infinity,hi=-Infinity;
  for(const p of sorted){lo=Math.min(lo,p.value);hi=Math.max(hi,p.value)}
  const start=Date.parse(sorted[0].date+'T12:00:00Z'),end=Date.parse(sorted.at(-1)!.date+'T12:00:00Z');
  return sorted.map(p=>({...p,x:start===end?160:18+284*(Date.parse(p.date+'T12:00:00Z')-start)/(end-start),y:hi===lo?85:150-130*(p.value-lo)/(hi-lo)}));
}

import type { RestTimer,Workout,WorkoutRow,WorkoutSet } from './engine';
import { restSeconds } from './engine';
export function nextExercise(workout:Workout,after?:string){
  const list=workout.exercises;
  if(!list.length)return undefined;
  const index=list.findIndex(e=>e.id===after);
  const ordered=[...list.slice(index+1),...list.slice(0,index+1)];
  return ordered.find(e=>e.sets.some(s=>s.doneAt===undefined))?.id??list[0].id;
}
export function editRest(rest:RestTimer|undefined,delta:number,now:number):RestTimer|undefined{
  if(!rest||!Number.isFinite(delta)||!Number.isFinite(now))return rest;
  const before=rest.endsAt===undefined?(rest.remaining??0):Math.max(0,(rest.endsAt-now)/1000);
  const left=Math.max(0,Math.min(900,before+delta));
  const elapsed=Math.max(0,rest.total-before);
  const total=Math.max(1,Math.min(900,elapsed+left));
  return rest.endsAt===undefined?{total,remaining:left}:{total,endsAt:now+left*1000};
}
export function toggleRest(rest:RestTimer|undefined,now:number):RestTimer|undefined{
  if(!rest||!restSeconds(rest,now))return rest;
  return rest.endsAt===undefined?{total:rest.total,endsAt:now+(rest.remaining??0)*1000}:{total:rest.total,remaining:Math.max(0,(rest.endsAt-now)/1000)};
}
export function previousIndex(history:readonly WorkoutRow[]){
  const result=new Map<string,WorkoutSet[]>();
  const newest=[...history].sort((a,b)=>b.data.startedAt-a.data.startedAt);
  for(const row of newest){
    const same=new Map<string,WorkoutSet[]>();
    for(const exercise of row.data.exercises){
      if(result.has(exercise.exerciseId))continue;
      const done=exercise.sets.filter(s=>s.doneAt!==undefined);
      if(done.length)same.set(exercise.exerciseId,[...(same.get(exercise.exerciseId)??[]),...done]);
    }
    for(const [id,sets] of same)result.set(id,sets);
  }
  return result;
}
export function speakRestEnd(){
  if(!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined')return false;
  const voice=window.speechSynthesis.getVoices().find(v=>v.localService&&/^ru(?:[-_]|$)/i.test(v.lang));
  if(!voice)return false;
  const text=new SpeechSynthesisUtterance('Отдых завершён');
  text.voice=voice;text.lang=voice.lang;
  window.speechSynthesis.speak(text);
  return true;
}

import type { Mode,RestTimer,SetKind,SetSide,Workout,WorkoutRow,WorkoutSet } from './engine';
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
  return rest.endsAt===undefined?{...rest,total,remaining:left}:{...rest,total,endsAt:now+left*1000};
}
export function toggleRest(rest:RestTimer|undefined,now:number):RestTimer|undefined{
  if(!rest||!restSeconds(rest,now))return rest;
  const origin = rest.afterSetId ? { afterSetId: rest.afterSetId } : {};
  return rest.endsAt===undefined?{...origin,total:rest.total,endsAt:now+(rest.remaining??0)*1000}:{...origin,total:rest.total,remaining:Math.max(0,(rest.endsAt-now)/1000)};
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
// Keep positions occupied by unfinished approaches. A later completed
// approach must not be presented as the previous result for an earlier slot.
export function previousComparables(history: readonly WorkoutRow[]) {
  const match = new Map<string, WorkoutSet>();
  for (const row of [...history].sort((a, b) => b.data.startedAt - a.data.startedAt)) {
    const occurrences = new Map<string, number>();
    for (const exercise of row.data.exercises) {
      const exerciseKey = JSON.stringify([exercise.exerciseId, exercise.mode]);
      const occurrence = occurrences.get(exerciseKey) ?? 0;
      occurrences.set(exerciseKey, occurrence + 1);
      const positions = new Map<string, number>();
      for (const set of exercise.sets) {
        const side = set.side ?? 'both';
        const slot = `${set.kind}:${side}`;
        const position = positions.get(slot) ?? 0;
        const key = JSON.stringify([exercise.exerciseId, exercise.mode, occurrence, set.kind, side, position]);
        positions.set(slot, position + 1);
        if (set.doneAt !== undefined && !match.has(key)) match.set(key, set);
      }
    }
  }
  return (id: string, mode: Mode, occurrence: number, kind: SetKind, position: number, side: SetSide = 'both') =>
    match.get(JSON.stringify([id, mode, occurrence, kind, side, position]));
}

export function kilograms(value: number, pounds: boolean) {
  return Math.round((pounds ? value * 0.45359237 : value) * 1_000_000) / 1_000_000;
}

export function displayWeight(kg: number, pounds: boolean) {
  return Math.round((pounds ? kg / 0.45359237 : kg) * 1000) / 1000;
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

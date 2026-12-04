import type { SleepEntry, WellbeingEntry } from './model';
import type { HealthRecord } from '../devices';
import type { WorkoutRow } from '../workouts/engine';

export function dayOffset(date: string, offset: number) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
export function sleepReference(age?: number) {
  if (typeof age !== 'number' || !Number.isFinite(age) || age < 13 || age > 120) return undefined;
  return age < 18 ? 480 : 420;
}
function mean(values: readonly number[]) {
  return values.length ? values.reduce((n, v) => n + v, 0) / values.length : undefined;
}
function median(values: readonly number[]) {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a,b) => a-b), mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2;
}
function timeOfDay(instant: string, wall?: string) {
  if (wall && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(wall)) {
    const h = Number(wall.slice(11,13)), m = Number(wall.slice(14,16));
    if (h < 24 && m < 60) return h*60+m;
  }
  const time = new Date(instant);
  return time.getHours()*60+time.getMinutes();
}
export function circularSpread(values: number[]) {
  if (values.length < 3) return undefined;
  const angles = values.map(v => v*Math.PI/720);
  const x = mean(angles.map(Math.cos))!, y = mean(angles.map(Math.sin))!;
  if (Math.hypot(x,y) < .01) return undefined;
  const center = Math.atan2(y,x);
  return mean(angles.map(a => Math.abs(Math.atan2(Math.sin(a-center),Math.cos(a-center)))*720/Math.PI));
}
export type SleepDay = { date: string; night?: number; nap?: number; total?: number; start?: number; wake?: number; overlap: boolean };
export function sleepDays(logs: readonly SleepEntry[], end: string, count: number, now: number): SleepDay[] {
  const days = Array.from({length: count}, (_, i): SleepDay => ({date: dayOffset(end,i-count+1),overlap:false}));
  const groups = new Map(days.map(d => [d.date, [] as SleepEntry[]]));
  for (const log of logs) {
    const start = Date.parse(log.start), finish = Date.parse(log.end);
    if (!Number.isFinite(start) || !Number.isFinite(finish) || finish <= start || finish > now ||
      !Number.isFinite(log.minutes) || log.minutes <= 0 || log.minutes > 1440 ||
      log.minutes > (finish-start)/60000+1 || !['night','nap'].includes(log.kind)) continue;
    groups.get(log.date)?.push(log);
  }
  // Prefer manually recorded intervals, then longer intervals. Never sum
  // overlapping records: it can inflate duration and distort comparisons.
  const selected: SleepEntry[] = [];
  const rejected = new Set<string>();
  const ordered = [...groups.values()].flat().sort((a,b) =>
    Number(b.source === 'manual') - Number(a.source === 'manual') || b.minutes-a.minutes || a.id.localeCompare(b.id));
  for (const log of ordered) {
    if (selected.some(other => Date.parse(log.start) < Date.parse(other.end) && Date.parse(other.start) < Date.parse(log.end))) {
      rejected.add(log.date); continue;
    }
    selected.push(log);
  }
  for (const day of days) {
    const records = selected.filter(log => log.date === day.date);
    const night = records.filter(log=>log.kind==='night'), nap = records.filter(log=>log.kind==='nap');
    day.overlap = rejected.has(day.date);
    if (night.length) {
      day.night = Math.min(1440,night.reduce((n,v)=>n+v.minutes,0));
      const first = [...night].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))[0];
      const last = [...night].sort((a,b)=>Date.parse(b.end)-Date.parse(a.end))[0];
      day.start = timeOfDay(first.start,first.startLocal);
      day.wake = timeOfDay(last.end,last.endLocal);
    }
    if (nap.length) day.nap = Math.min(1440,nap.reduce((n,v)=>n+v.minutes,0));
    if (records.length) day.total = Math.min(1440,(day.night??0)+(day.nap??0));
  }
  return days;
}
export function sleepSummary(days: readonly SleepDay[], age?: number) {
  const target = sleepReference(age);
  const recorded = days.filter(d=>d.night!==undefined);
  const shortfall = target === undefined || !recorded.length ? undefined :
    recorded.reduce((sum,d)=>sum+Math.max(0,target-(d.total??0)),0);
  return { target, recorded:recorded.length, possible:days.length, averageNight:mean(recorded.map(d=>d.night!)),
    shortfall, shortDays:target===undefined ? undefined : recorded.filter(d=>(d.total??0)<target).length,
    wakeSpread:circularSpread(recorded.flatMap(d=>d.wake===undefined?[]:[d.wake])),
    startSpread:circularSpread(recorded.flatMap(d=>d.start===undefined?[]:[d.start])),
    overlapDays:days.filter(d=>d.overlap).length };
}
export function pairedObservations(days: readonly SleepDay[], wellbeing: readonly WellbeingEntry[], history: readonly WorkoutRow[], now: number) {
  const checkins = new Map(wellbeing.map(row=>[row.date,row]));
  const valid = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value>=1 && value<=5;
  return days.flatMap(day=>{
    if (day.night===undefined) return [];
    const row=checkins.get(day.date);
    const sessions=history.filter(w=>w.date===day.date && w.data.endedAt!==undefined && w.data.endedAt<=now);
    const sets=sessions.flatMap(w=>w.data.exercises.flatMap(ex=>ex.sets.filter(s=>s.doneAt!==undefined && s.kind!=='warmup')));
    return [{date:day.date, minutes:day.night, energy:valid(row?.energy)?row.energy:undefined,
      fatigue:valid(row?.fatigue)?row.fatigue:undefined, soreness:valid(row?.soreness)?row.soreness:undefined,
      stress:valid(row?.stress)?row.stress:undefined, workingSets:sets.length || undefined,
      rpe:mean(sets.flatMap(s=>typeof s.rpe==='number' && s.rpe>=1 && s.rpe<=10?[s.rpe]:[]))}];
  });
}
export function deviceTrends(records: readonly HealthRecord[], end: string, now: number) {
  const types = [{key:'restingHeartRate',unit:'bpm',label:'Пульс в покое',display:'уд/мин'},
    {key:'hrv',unit:'ms',label:'Вариабельность пульса',display:'мс'}];
  const start=dayOffset(end,-29);
  return types.flatMap(type=>{
    const groups=new Map<string,{source:string; origin:string; days:Map<string,Map<string,number>>}>();
    for(const row of records) {
      if(row.key!==type.key || row.unit!==type.unit || !Number.isFinite(row.value) || row.value<=0) continue;
      const instant=new Date(row.start);
      if(!Number.isFinite(instant.getTime()) || instant.getTime()>now) continue;
      const date=new Date(instant.getTime()-instant.getTimezoneOffset()*60000).toISOString().slice(0,10);
      if(date<start || date>end) continue;
      const origin=row.origin||'', key=JSON.stringify([row.source,origin]);
      const group=groups.get(key)??{source:row.source,origin,days:new Map()};
      const values=group.days.get(date)??new Map<string,number>();
      values.set(instant.toISOString(),row.value);
      group.days.set(date,values); groups.set(key,group);
    }
    return [...groups.entries()].map(([key,g])=>{
      const points=[...g.days.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,values])=>({date,value:median([...values.values()])!}));
      const latest=points.at(-1)!;
      const earlier=points.filter(p=>p.date<latest.date).slice(-14);
      const baseline=earlier.length>=5?median(earlier.map(p=>p.value)):undefined;
      return {...type,id:type.key+key,source:g.source,origin:g.origin,points,latest,baseline,baselineDays:earlier.length};
    });
  });
}

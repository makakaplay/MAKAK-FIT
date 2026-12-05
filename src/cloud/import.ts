import { records, type Input } from '../../supabase/functions/health/schema';
import { openZip } from '../backup/zip';
import { exportRecords, type Dataset } from '../store';
import type { BodyEntry, MealEntry, SleepEntry, WaterEntry, WellbeingEntry } from '../journals/model';
import type { WorkoutRow } from '../workouts/engine';
import type { HealthRecord } from '../devices';
import { call } from './client';

const stamp = (value: string | number) => new Date(value).toISOString();
async function keyFor(prefix: string, value: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
  return prefix + '.' + Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('');
}
export async function upload(records: Input[], onProgress: (done: number,total: number) => void) {
  const group: Input[] = [];
  let size = 0, count = 0;
  async function send() {
    await call('records/batch',{profile_id:group[0].profile_id,records:group,restore:true});
    count += group.length; onProgress(count, records.length); group.length = 0; size = 0;
  }
  for (const record of records) {
    const bytes = new TextEncoder().encode(JSON.stringify(record)).length + 4;
    if (group.length && (group.length === 30 || size + bytes > 1_750_000)) await send();
    group.push(record); size += bytes;
  }
  if (group.length) await send();
}

export async function fromFile(file: File, profile: string) {
  if (file.size > 30_000_000) throw new Error('Файл превышает 30 МБ.');
  let contents: string;
  if (file.name.toLowerCase().endsWith('.zip')) {
    const files = await openZip(new Uint8Array(await file.arrayBuffer()),{files:30,expandedBytes:35_000_000});
    const json = files.get('health.json');
    if (!json) throw new Error('В архиве отсутствует health.json.');
    contents = new TextDecoder().decode(json);
  } else contents = await file.text();
  const raw = JSON.parse(contents);
  const items = Array.isArray(raw) ? raw : raw?.records;
  if (!Array.isArray(items) || items.length > 20000) throw new Error('Нужен список записей короче 20 001 строки.');
  const exported = raw?.format === 'makak-fit-cloud';
  if (!exported && (raw?.profile_id && raw.profile_id !== profile || items.some(item => item?.profile_id && item.profile_id !== profile)))
    throw new Error('В файле указан другой профиль. Проверьте владельца данных.');
  return await Promise.all(items.map(async (row, index) => {
    try {
      return records.parse({ profile_id:profile,type:row.type,recorded_at:row.recorded_at,
        source:exported ? row.source : row.source === 'chatgpt' ? 'chatgpt' : 'import',
        confidence:row.confidence,idempotency_key:await keyFor('restore',JSON.stringify(row)),data:row.data });
    } catch { throw new Error('Проверьте тип, дату и значения записи №' + (index+1) + '.'); }
  }));
}

export async function browserRecords(profile: string, supplied?: Dataset) {
  const local = supplied ?? await exportRecords();
  const result: Input[] = [];
  let skipped = 0;
  const add = async (id: string, type: Input['type'], at: string, data: object, confidence: Input['confidence'] = 'user_reported') => {
    const candidate = records.safeParse({profile_id:profile,type,recorded_at:at,source:'import',confidence,data,
      idempotency_key:await keyFor('legacy',JSON.stringify([id,type,at,data]))});
    if (candidate.success) result.push(candidate.data);
    else skipped++;
  };
  // Older day-only records use local midnight as their sortable timestamp.
  const localDay = (day: string) => stamp(day + 'T00:00:00');
  for (const row of local.bodyMeasurements as BodyEntry[] ?? []) {
    const mapping = {weight:'weight',height:'height',chest:'chest',waist:'waist',shoulders:'custom:Плечи',biceps:'upper_arm',forearms:'forearm',thighs:'thigh',glutes:'hips',calves:'calf',bodyFat:'custom:Жир по замеру (%)'} as const;
    for (const [field, label] of Object.entries(mapping)) {
      const value = row[field as keyof typeof mapping];
      if (value === undefined) continue;
      if (label === 'weight') await add(row.id,'body_weight',localDay(row.date),{value,unit:'kg'});
      else await add(row.id,'measurement',localDay(row.date),{metric:label,value,unit:label.startsWith('custom:')?'custom':'cm',note:row.note});
    }
    if (row.customName && row.customValue !== undefined) await add(row.id,'measurement',localDay(row.date),{metric:'custom:'+row.customName,value:row.customValue,unit:'custom',note:row.note});
  }
  for (const row of local.nutrition as MealEntry[] ?? []) await add(row.id,'meal',row.loggedAt ? stamp(row.loggedAt) : localDay(row.date), {
    name:row.name,meal:row.meal,grams:row.grams || undefined,kcal:row.kcal,protein:row.protein,fat:row.fat,carbs:row.carbs,fiber:row.fiber,nutrition_source:row.source,
  },row.estimated?'estimated':'user_reported');
  for (const row of local.water as WaterEntry[] ?? []) await add(row.id,'water',localDay(row.date),{ml:row.ml});
  for (const row of local.sleep as SleepEntry[] ?? []) await add(row.id,'sleep',row.end,{start:row.start,end:row.end,minutes:row.minutes,kind:row.kind,awakenings:row.awakenings,quality:row.quality,note:row.note});
  for (const row of local.wellbeing as WellbeingEntry[] ?? []) {
    const scale = (value?: number) => value === undefined ? undefined : value * 2;
    await add(row.id,'recovery',localDay(row.date),{readiness:scale(row.wellbeing),energy:scale(row.energy),mood:scale(row.mood),
      stress:scale(row.stress),fatigue:scale(row.fatigue),soreness:scale(row.soreness),appetite:scale(row.appetite),symptoms:row.pain,
      note:['Архив. Оценки пересчитаны из шкалы 1–5.',row.note].filter(Boolean).join(' ')});
  }
  for (const row of [...(local.workouts as WorkoutRow[] ?? []),...(local.activeWorkout as WorkoutRow[] ?? [])]) {
    const data = row.data;
    const modeNames = {weight:'load',body:'bodyweight',time:'time',distance:'distance',assisted:'assisted'} as const;
    await add(row.id,'workout',stamp(data.startedAt),{title:data.title,status:row.id==='current'?'open':'finished',
      ended_at:data.endedAt ? stamp(data.endedAt) : undefined, difficulty:data.rating ? data.rating*2 : undefined,
      duration_seconds:data.endedAt && !data.durationUnknown ? Math.max(0,Math.floor((data.endedAt-data.startedAt-data.pausedMs)/1000)) : undefined,
      note:data.note,exercises:data.exercises.map(entry => {
        const mode = entry.mode === 'body' && entry.sets.some(set=>set.addedKg) ? 'added_load' : modeNames[entry.mode];
        return { exercise_id:entry.exerciseId,name:entry.name,equipment:entry.mode==='body'?'bodyweight':'other',mode,muscles:entry.muscle?[entry.muscle]:[],
          comment:entry.note,sets:entry.sets.filter(set=>set.doneAt !== undefined && (set.reps || set.seconds || set.distance)).map(set=>({
            kind:set.kind, reps:set.reps || undefined, seconds:set.seconds || undefined,distance_m:set.distance || undefined,
            load_kg:mode==='load'?(set.kg??0):undefined,extra_kg:mode==='added_load'?(set.addedKg??0):undefined,
            assistance_kg:mode==='assisted'?(set.kg??0):undefined,rest_seconds:entry.rest,rpe:set.rpe,rir:set.rir,side:set.side,comment:set.note,
          })) };
      }) });
  }
  for (const row of local.healthRecords as HealthRecord[] ?? []) {
    if (row.key==='weight') await add(row.id,'body_weight',row.start,{value:row.value,unit:'kg'},'measured');
    else if (row.key==='sleep') await add(row.id,'sleep',row.end,{start:row.start,end:row.end,minutes:row.value,kind:'night',note:row.origin},'measured');
    else if (['steps','distance','energy'].includes(row.key)) await add(row.id,'activity',row.start,{
      steps:row.key==='steps'?row.value:undefined,distance_m:row.key==='distance'?row.value:undefined,
      energy_kcal:row.key==='energy'?row.value:undefined,energy_source:row.key==='energy'?(row.origin??row.source):undefined,
    },row.key==='energy'?'estimated':'measured');
    else if (['restingHeartRate','hrv'].includes(row.key)) await add(row.id,'recovery',row.start,
      {[row.key==='hrv'?'hrv_ms':'resting_bpm']:row.value,note:row.origin},'measured');
    else skipped++;
  }
  return { records:result,skipped };
}

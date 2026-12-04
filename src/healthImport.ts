import type { HealthRecord } from './devices';

export type HealthSample = Omit<HealthRecord, 'id' | 'source' | 'importedAt'>;
export const units: Readonly<Record<string,string>> = {
  steps:'count',distance:'m',heartRate:'bpm',restingHeartRate:'bpm',hrv:'ms',
  sleep:'min',sleepStage:'stage',weight:'kg',workout:'min',energy:'kcal',spo2:'%',
};
const maximum: Readonly<Record<string,number>> = {steps:1000000,distance:10000000,heartRate:300,restingHeartRate:300,hrv:10000,sleep:1440,sleepStage:10,weight:750,workout:1440,energy:100000,spo2:100};
const allowedSources = new Set(['file','apple','android','apple-export','mi-file','huawei-file','scale-file']);
export function isoInstant(input: unknown) {
  if(typeof input!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(input)) throw new Error('Время должно быть в формате ISO 8601.');
  const result=new Date(input);
  if(!Number.isFinite(result.valueOf())) throw new Error('Некорректное время записи.');
  return result.toISOString();
}
export function normalizeHealth(source:string, row:HealthSample, importedAt=new Date().toISOString()):HealthRecord {
  if(!allowedSources.has(source) || !row || typeof row!=='object' || typeof row.key!=='string' ||
    !Object.hasOwn(units,row.key) || units[row.key]!==row.unit ||
    typeof row.recordId!=='string' || !row.recordId.trim() || row.recordId.length>110 ||
    typeof row.value!=='number' || !Number.isFinite(row.value) || row.value<0 || row.value>maximum[row.key] ||
    (row.origin!==undefined && (typeof row.origin!=='string' || row.origin.length>160))) throw new Error('Некорректные данные записи здоровья.');
  const start=isoInstant(row.start), end=isoInstant(row.end);
  if(end<start || (row.key==='sleep' && (row.value<=0 || row.value>(Date.parse(end)-Date.parse(start))/60000+1)) || (row.key==='weight' && row.value<2)) throw new Error('Проверьте длительность и значение показателя.');
  return { id:source+':'+row.key+':'+row.recordId,source,key:row.key,recordId:row.recordId,start,end,value:row.value,unit:row.unit,origin:row.origin,importedAt };
}
// RFC 4180-style quoted fields; delimiter is chosen from the header.
export function parseTable(input:string):string[][] {
  const text=input.replace(/^\uFEFF/,'');
  const first=text.split(/\r?\n/,1)[0];
  const delimiter=first.includes(';')?';':',';
  const rows:string[][]=[];
  let row:string[]=[],field='',quoted=false,closed=false;
  const push=()=>{row.push(field);field='';closed=false};
  const finish=()=>{push();if(row.some(v=>v.trim()))rows.push(row);row=[];if(rows.length>50001)throw new Error('Не более 50 000 строк за импорт.')};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=c;if(field.length>4096)throw new Error('Поле CSV слишком длинное.');continue}
    if(c===delimiter){push();continue}
    if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;finish();continue}
    if(closed)throw new Error('Некорректные кавычки CSV.');
    if(c==='"'){if(field.length)throw new Error('Некорректные кавычки CSV.');quoted=true;continue}
    field+=c;
    if(field.length>4096)throw new Error('Поле CSV слишком длинное.');
  }
  if(quoted)throw new Error('Незакрытые кавычки CSV.');
  if(row.length||field.length||closed)finish();
  return rows;
}
export function csvHealth(text:string, source='file') {
  const rows=parseTable(text), header=rows.shift()?.map(v=>v.trim().toLowerCase());
  if(header?.join(',')!=='id,category,start,end,value,unit,origin')throw new Error('Нужны заголовки id,category,start,end,value,unit,origin. Скачайте шаблон.');
  return rows.map((row,index)=>{
    const fields=row.map(v=>v.trim());
    if(fields.length!==7||!fields[4])throw new Error('Некорректная строка '+(index+2)+'.');
    const [recordId,key,start,end,value,unit,origin]=fields;
    return normalizeHealth(source,{recordId,key,start,end,value:Number(value.replace(',','.')),unit,origin});
  });
}
export function jsonHealth(text:string,source='file') {
  const raw:unknown=JSON.parse(text);
  const rows=Array.isArray(raw)?raw:raw&&typeof raw==='object'&&'records' in raw?raw.records:undefined;
  if(!Array.isArray(rows)||rows.length>50000)throw new Error('Нужен массив записей (или объект records), до 50 000.');
  return rows.map((row:unknown)=>{
    if(!row||typeof row!=='object')throw new Error('Некорректная запись JSON.');
    const r=row as Record<string,unknown>;
    return normalizeHealth(source,{recordId:r.recordId??r.id,key:r.key??r.category,start:r.start,end:r.end,value:r.value,unit:r.unit,origin:r.origin} as HealthSample);
  });
}
export function appleDate(value:string) {
  const m=/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/.exec(value);
  return isoInstant(m?m[1]+'T'+m[2]+m[3]+':'+m[4]:value);
}
const appleTypes:Record<string,{key:string;unit:string;convert:(n:number,u:string)=>number|undefined}> = {
  HKQuantityTypeIdentifierStepCount:{key:'steps',unit:'count',convert:(v,u)=>u==='count'?v:undefined},
  HKQuantityTypeIdentifierDistanceWalkingRunning:{key:'distance',unit:'m',convert:(v,u)=>u==='km'?v*1000:u==='m'?v:undefined},
  HKQuantityTypeIdentifierHeartRate:{key:'heartRate',unit:'bpm',convert:(v,u)=>u==='count/min'?v:undefined},
  HKQuantityTypeIdentifierRestingHeartRate:{key:'restingHeartRate',unit:'bpm',convert:(v,u)=>u==='count/min'?v:undefined},
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN:{key:'hrv',unit:'ms',convert:(v,u)=>u==='ms'?v:undefined},
  HKQuantityTypeIdentifierBodyMass:{key:'weight',unit:'kg',convert:(v,u)=>u==='kg'?v:u==='lb'?v*0.45359237:undefined},
  HKQuantityTypeIdentifierActiveEnergyBurned:{key:'energy',unit:'kcal',convert:(v,u)=>u==='kcal'?v:undefined},
  HKQuantityTypeIdentifierOxygenSaturation:{key:'spo2',unit:'%',convert:(v,u)=>u==='%'?v:undefined},
};
async function fingerprint(text:string) {
  const bytes=new TextEncoder().encode(text);
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
export function cleanAppleXml(text:string){
  if(/<!ENTITY/i.test(text))throw new Error('XML с объявлениями сущностей не поддерживается.');
  // The prefix must stop at the first closing angle bracket or subset.
  // Never consume the document after a simple DOCTYPE.
  const cleaned=text.replace(/<!DOCTYPE[^<>[\]]*(?:\[[\s\S]*?\]\s*)?>/i,'');
  if(/<!DOCTYPE/i.test(cleaned))throw new Error('Неподдерживаемое объявление XML.');
  return cleaned;
}
export async function appleXmlHealth(text:string,from:string,to:string,keys:string[]) {
  // Apple exports include a DOCTYPE. Strip the declaration before parsing,
  // reject entity declarations; never insert imported markup into the DOM.
  const cleaned=cleanAppleXml(text);
  const doc=new DOMParser().parseFromString(cleaned,'application/xml');
  if(doc.querySelector('parsererror')||doc.documentElement.localName!=='HealthData')throw new Error('Ожидался export.xml из Apple Health.');
  const selected=new Set(keys), records:HealthRecord[]=[];
  let skipped=0;
  const elements=doc.getElementsByTagName('Record');
  if(elements.length>250000)throw new Error('Слишком много элементов XML. Используйте сокращённый экспорт или CSV.');
  for(let i=0;i<elements.length;i++){
    const el=elements[i], get=(key:string)=>el.getAttribute(key)??'';
    const type=get('type'), spec=appleTypes[type];
    const isSleep=type==='HKCategoryTypeIdentifierSleepAnalysis';
    if(!spec&&!isSleep){skipped++;continue}
    try{
      const start=appleDate(get('startDate')),end=appleDate(get('endDate'));
      if(end<from||start>to){skipped++;continue}
      const key=isSleep?'sleep':spec.key;
      if(!selected.has(key)){skipped++;continue}
      // Only actual asleep intervals, not in-bed or awake records.
      if(isSleep&&!['HKCategoryValueSleepAnalysisAsleep','HKCategoryValueSleepAnalysisAsleepUnspecified','HKCategoryValueSleepAnalysisAsleepCore','HKCategoryValueSleepAnalysisAsleepDeep','HKCategoryValueSleepAnalysisAsleepREM','1','3','4','5'].includes(get('value'))){skipped++;continue}
      const value=isSleep?(Date.parse(end)-Date.parse(start))/60000:spec.convert(get('value').trim()?Number(get('value')):NaN,get('unit'));
      if(value===undefined||!Number.isFinite(value)){skipped++;continue}
      const unit=isSleep?'min':spec.unit;
      const origin=(get('sourceName')+(key==='hrv'?' · SDNN':'')).slice(0,160);
      const recordId=await fingerprint(JSON.stringify([type,start,end,origin,value,unit]));
      records.push(normalizeHealth('apple-export',{recordId,key,start,end,value,unit,origin}));
      if(records.length>50000)throw new Error('Слишком много записей. Сократите период.');
    }catch(error){if(records.length>50000)throw error;skipped++}
  }
  return {records,skipped};
}
function signature(row:HealthRecord) {
  // Exact sample identity only within the same source and origin. Two devices
  // measuring the same metric at the same time may legitimately disagree.
  return JSON.stringify([row.source,row.origin??'',row.key,row.start,row.end,row.value,row.unit]);
}
export function reviewHealth(existing:readonly HealthRecord[],incoming:readonly HealthRecord[]) {
  const ids=new Map(existing.map(row=>[row.id,row]));
  const signatures=new Set(existing.map(signature)), rows:HealthRecord[]=[];
  let duplicates=0,conflicts=0;
  for(const row of incoming){
    const same=ids.get(row.id), key=signature(row);
    if(same){if(signature(same)===key)duplicates++;else conflicts++;continue}
    if(signatures.has(key)){duplicates++;continue}
    ids.set(row.id,row);signatures.add(key);rows.push(row);
  }
  return {rows,duplicates,conflicts};
}

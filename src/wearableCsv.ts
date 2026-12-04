import type {HealthRecord} from './devices';
import {isoInstant,normalizeHealth,parseTable,units} from './healthImport';

export const mappedMetrics=[
  {key:'steps',label:'Шаги',units:['count']},
  {key:'distance',label:'Расстояние',units:['m','km']},
  {key:'heartRate',label:'Пульс',units:['bpm']},
  {key:'restingHeartRate',label:'Пульс в покое',units:['bpm']},
  {key:'hrv',label:'Вариабельность пульса',units:['ms']},
  {key:'sleep',label:'Сон',units:['min','h','s']},
  {key:'weight',label:'Вес',units:['kg','lb']},
  {key:'workout',label:'Тренировка',units:['min','h','s']},
  {key:'spo2',label:'Насыщение кислородом',units:['%','fraction']},
] as const;
export type Mapping={key:string;unit:string;start:number;end:number;value:number;offset:string;origin:string;source:string};
export function mappedTime(value:string,offset:string){
  const raw=value.trim();
  if(/(?:Z|[+-]\d{2}:\d{2})$/.test(raw))return isoInstant(raw.replace(' ','T').replace(/T(\d{2}:\d{2})(?=Z|[+-])/,'T$1:00'));
  if(!/^(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(offset)||!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?$/.test(raw))throw Error('Для локального времени нужен явный UTC-сдвиг.');
  const wall=raw.replace(' ','T');
  return isoInstant(wall+(wall.length===16?':00':'')+offset);
}
export function csvColumns(text:string){
  const rows=parseTable(text);
  const headers=rows.shift()?.map(v=>v.trim())??[];
  if(headers.length<2||headers.length>100||headers.some(h=>!h||h.length>100)||!rows.length)throw Error('Нужны заголовки и хотя бы одна строка CSV.');
  return {headers,rows};
}
async function hash(text:string){
  const value=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return [...new Uint8Array(value)].map(v=>v.toString(16).padStart(2,'0')).join('');
}
export async function mapWearableRows(table:ReturnType<typeof csvColumns>,mapping:Mapping){
  const {headers,rows}=table;
  const metric=mappedMetrics.find(m=>m.key===mapping.key);
  if(!metric||!(metric.units as readonly string[]).includes(mapping.unit)||mapping.start<0||mapping.value<0||mapping.start>=headers.length||mapping.value>=headers.length||mapping.start===mapping.value||mapping.end>=headers.length||!mapping.origin.trim()||mapping.origin.length>160)throw Error('Проверьте соответствие колонок и единиц.');
  if(mapping.key==='sleep'&&mapping.end<0)throw Error('Для сна нужна отдельная колонка окончания.');
  const records:HealthRecord[]=[];let skipped=0;const issues:string[]=[];
  for(const [index,row] of rows.entries()){
    try{
      if(row.length!==headers.length)throw Error('Число колонок не совпадает.');
      const start=mappedTime(row[mapping.start],mapping.offset);
      const end=mapping.end<0?start:mappedTime(row[mapping.end],mapping.offset);
      if(mapping.end<0&&['steps','distance','workout'].includes(mapping.key))throw Error('Для интервальных записей укажите окончание.');
      const raw=row[mapping.value].trim().replace(',','.');
      if(!/^\d+(?:\.\d+)?$/.test(raw))throw Error('Некорректное число.');
      const v=Number(raw);
      const value=v*(mapping.unit==='lb'?.45359237:mapping.unit==='km'?1000:mapping.unit==='h'?60:mapping.unit==='s'?1/60:mapping.unit==='fraction'?100:1);
      const origin=mapping.origin.trim();
      const recordId=await hash(JSON.stringify([mapping.key,start,end,value,origin]));
      records.push(normalizeHealth(mapping.source,{recordId,key:mapping.key,start,end,value,unit:units[mapping.key],origin}));
    }catch(error){skipped++;if(issues.length<5)issues.push('Строка '+(index+2)+': '+(error instanceof Error?error.message:'Ошибка'))}
  }
  return {records,skipped,issues};
}
export function sourceOverview(records:readonly HealthRecord[]){
  const groups=new Map<string,{source:string;origin:string;count:number;keys:Set<string>;last:string}>();
  for(const row of records){
    const origin=row.origin??'',key=JSON.stringify([row.source,origin]);
    const g=groups.get(key)??{source:row.source,origin,count:0,keys:new Set<string>(),last:''};
    g.count++;g.keys.add(row.key);if(row.end>g.last)g.last=row.end;groups.set(key,g);
  }
  return [...groups.values()].sort((a,b)=>b.last.localeCompare(a.last));
}

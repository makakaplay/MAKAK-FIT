import { shiftDay } from '../../supabase/functions/health/analytics';
import { records, type Input } from '../../supabase/functions/health/schema';
import { toInstant } from '../journals/model';

const decimal='(\\d+(?:[,.]\\d+)?)';
const value=(text:string)=>Number(text.replace(',','.'));
const captures=(pattern:string)=>new RegExp(pattern,'iu');
type Point={type:Input['type'];data:object;at?:string};
const equipment={штанга:'barbell',гантели:'dumbbells',тренажёр:'machine',блок:'cable'} as const;

export function wallClock(at: Date, zone: string) {
  const format=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  return format.format(at).replace(' ','T');
}

function inZone(wall:string,zone:string) {
  const center=Date.parse(wall+'Z');
  if(!Number.isFinite(center))throw Error('Проверьте дату и время.');
  const formatter=new Intl.DateTimeFormat('en-US',{timeZone:zone,timeZoneName:'longOffset'});
  const offsets=new Set([-24,0,24].map(hours=>{
    const format=formatter.formatToParts(new Date(center+hours*3600000)).find(part=>part.type==='timeZoneName')?.value;
    return format==='GMT'?'+00:00':format?.replace(/^GMT/,'');
  }));
  const stamps=[...offsets].flatMap(offset=>{
    if(!offset)return [];
    const stamp=toInstant(wall,offset);
    return stamp&&wallClock(new Date(stamp),zone)===wall?[stamp]:[];
  });
  if(stamps.length!==1)throw Error('Это время неоднозначно или отсутствует в часовом поясе профиля.');
  return stamps[0];
}

function parse(line:string,at:string,zone:string): Point {
  const weight=captures('^вес\\s*[:=]?\\s*'+decimal+'\\s*кг$').exec(line);
  if(weight)return {type:'body_weight',data:{value:value(weight[1]),unit:'kg'}};
  const water=captures('^(?:вод[аы]\\s*[:=]?\\s*|выпил[аи]?\\s+)'+decimal+'\\s*(мл|л)(?:\\s+(воды|чая|кофе|сока))?$').exec(line);
  if(water)return {type:'water',data:{ml:value(water[1])*(water[2].toLowerCase()==='л'?1000:1),drink:water[3]??(line.toLowerCase().startsWith('вод')?'вода':undefined)}};
  const sleep=/^(?:(дневной)\s+)?(?:сон|спал[аи]?)\s*[:=]?\s*(?:с\s+)?([01]\d|2[0-3]):([0-5]\d)\s*(?:до|[–—-])\s*([01]\d|2[0-3]):([0-5]\d)$/iu.exec(line);
  if(sleep) {
    const start=sleep[2]+':'+sleep[3],end=sleep[4]+':'+sleep[5];
    if(start===end)throw Error('Укажите разные время засыпания и время пробуждения.');
    const day=at.slice(0,10);
    const startTime=inZone((start>end?shiftDay(day,-1):day)+'T'+start,zone);
    const endTime=inZone(day+'T'+end,zone);
    return {type:'sleep',at:endTime,data:{start:startTime,end:endTime,minutes:(Date.parse(endTime)-Date.parse(startTime))/60000,kind:sleep[1]?'nap':'night'}};
  }
  const measurement=captures('^(рост|грудь|талия|бёдра|бедра|плечо|предплечье|бедро|икра|шея)\\s*[:=]?\\s*'+decimal+'\\s*см$').exec(line);
  if(measurement) {
    const metrics={рост:'height',грудь:'chest',талия:'waist',бёдра:'hips',бедра:'hips',плечо:'upper_arm',предплечье:'forearm',бедро:'thigh',икра:'calf',шея:'neck'} as const;
    return {type:'measurement',data:{metric:metrics[measurement[1].toLowerCase() as keyof typeof metrics],value:value(measurement[2]),unit:'cm'}};
  }
  const steps=/^(?:шаги\s*[:=]?\s*)?(\d+(?:[ \u00a0]\d{3})*)\s*(?:шаг(?:ов|а)?|steps)$/iu.exec(line)||/^шаги\s*[:=]?\s*(\d+(?:[ \u00a0]\d{3})*)$/iu.exec(line);
  if(steps)return {type:'activity',data:{steps:Number(steps[1].replace(/\s/g,''))}};
  const meal=/^(еда|завтрак|обед|ужин|перекус)\s*:\s*(.+)$/iu.exec(line);
  if(meal) {
    const fields=meal[2].split(/\s*[;·]\s*/u);
    const name=fields.shift();
    const data:Record<string,string|number|undefined>={name,meal:meal[1].toLowerCase()};
    const units={г:'grams',ккал:'kcal','г белка':'protein','г жира':'fat','г углеводов':'carbs'} as const;
    for(const field of fields) {
      const match=captures('^'+decimal+'\\s*(г|ккал|г белка|г жира|г углеводов)$').exec(field);
      if(!match)throw Error('После названия блюда укажите массу, калории или БЖУ через точку с запятой.');
      const key=units[match[2].toLowerCase() as keyof typeof units];
      if(data[key]!==undefined)throw Error('Показатель блюда указан дважды.');
      data[key]=value(match[1]);
    }
    return {type:'meal',data};
  }
  const recovery=/^(?:восстановление|самочувствие)\s*:\s*(.+)$/iu.exec(line);
  if(recovery)return {type:'recovery',data:{note:recovery[1]}};
  const exercise=/^([^:]+):\s*(\d.+)$/u.exec(line);
  if(exercise) {
    const name=exercise[1].trim();
    // Decimal commas stay in the weight. A comma followed by whitespace separates sets.
    const sets=exercise[2].split(/;\s*|,\s+/u).map(part=>{
      const match=captures('^'+decimal+'\\s*кг\\s*(?:на|[x×х])\\s*(\\d+)$').exec(part.trim());
      if(!match)throw Error('Для упражнения укажите каждый подход как «60 кг на 12».');
      return {kind:'work',load_kg:value(match[1]),reps:Number(match[2])};
    });
    const kind=/\((штанга|гантели|тренажёр|блок)\)$/iu.exec(name)?.[1]?.toLowerCase() as keyof typeof equipment|undefined;
    return {type:'workout',data:{title:name,status:'finished',exercises:[{exercise_id:name.toLowerCase(),name,equipment:kind?equipment[kind]:'other',mode:'load',muscles:[],sets}]}};
  }
  throw Error('Формат не распознан. Посмотрите примеры и запишите один показатель на строку.');
}

export function previewEntries(text:string,wall:string,profile:{id:string;timezone:string;write:string[]},idempotencyKey:()=>string) {
  const lines=text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  if(!lines.length||lines.length>30)throw Error('Введите от 1 до 30 непустых строк.');
  const at=inZone(wall,profile.timezone);
  return lines.map((input,index)=>{
    try {
      const estimated=/^(?:примерно|около)\s+/iu.test(input);
      const line=input.replace(/^(?:примерно|около)\s+/iu,'').replace(/[.!]$/u,'');
      const point=parse(line,wall,profile.timezone);
      if(!profile.write.includes(point.type))throw Error('Для этой категории нет права записи.');
      const result=records.safeParse({profile_id:profile.id,type:point.type,source:'manual',confidence:estimated?'estimated':'user_reported',
        idempotency_key:idempotencyKey(),recorded_at:point.at??at,data:point.data});
      if(!result.success)throw Error('Проверьте значения и допустимый диапазон.');
      return result.data;
    } catch(problem) {throw Error('Строка '+(index+1)+'. '+(problem instanceof Error?problem.message:'Проверьте значения.'));}
  });
}

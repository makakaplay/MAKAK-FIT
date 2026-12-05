import { localDateTime } from '../journals/model';
import type { Saved } from '../../supabase/functions/health/schema';

type Field = {
  key: string;
  label: string;
  kind?: 'number' | 'time' | 'note' | 'list' | 'check';
  options?: Record<string, string>;
  required?: boolean;
};
type Values = Record<string, unknown>;
const number = (key:string,label:string,required=false):Field => ({key,label,kind:'number',required});
const text = (key:string,label:string,required=false):Field => ({key,label,required});
const choice = (key:string,label:string,options:Record<string,string>):Field => ({key,label,options,required:true});
const date = (key:string,label:string,required=false):Field => ({key,label,kind:'time',required});
const comment = (key='note',label='Комментарий'):Field => ({key,label,kind:'note'});
const rating = (key:string,label:string) => number(key,label+' (1–10)');
const energy = [number('energy_kcal','Оценка расхода, ккал'),text('energy_source','Источник оценки')];
const fields: Record<Saved['type'], Field[]> = {
  body_weight:[number('value','Вес, кг',true)],
  measurement:[text('metric','Показатель (код или custom:название)',true),number('value','Значение',true),
    choice('unit','Единица',{cm:'Сантиметры',custom:'Своя единица'}),comment()],
  meal:[text('name','Название блюда',true),text('meal','Приём пищи'),number('grams','Порция, г'),
    number('kcal','Калорийность, ккал'),number('protein','Белки, г'),number('fat','Жиры, г'),number('carbs','Углеводы, г'),
    number('fiber','Клетчатка, г'),number('sugar','Сахар, г'),text('nutrition_source','Источник расчёта'),
    {key:'photo_estimate',label:'Оценено по фотографии',kind:'check'},comment()],
  water:[number('ml','Объём, мл',true),text('drink','Название напитка'),comment()],
  sleep:[date('start','Засыпание',true),date('end','Пробуждение',true),number('minutes','Фактическая длительность, мин'),
    choice('kind','Вид сна',{night:'Ночной',nap:'Дневной'}),number('awakenings','Ночные пробуждения'),
    rating('quality','Качество сна'),number('pulse_bpm','Пульс во сне, уд/мин'),number('hrv_ms','HRV, мс'),comment()],
  workout:[text('title','Название тренировки',true),choice('status','Статус',{open:'В процессе',finished:'Завершена'}),
    date('ended_at','Окончание тренировки'),number('duration_seconds','Длительность, с'),...energy,rating('difficulty','Сложность'),
    rating('wellbeing','Самочувствие'),comment()],
  recovery:[number('resting_bpm','Пульс в покое, уд/мин'),number('hrv_ms','HRV, мс'),rating('soreness','Болезненность'),
    rating('fatigue','Усталость'),rating('stress','Стресс'),rating('mood','Настроение'),rating('energy','Энергичность'),
    rating('appetite','Аппетит'),rating('readiness','Готовность к тренировке'),comment('symptoms','Симптомы'),comment()],
  activity:[number('steps','Шаги'),number('distance_m','Дистанция, м'),number('active_minutes','Активное время, мин'),...energy,comment()],
};
const phases = [number('deep_minutes','Глубокий сон, мин'),number('rem_minutes','Быстрый сон, мин'),
  number('light_minutes','Лёгкий сон, мин'),number('awake_minutes','Бодрствование, мин')];
const exercises = [text('name','Название упражнения',true),text('exercise_id','Код варианта упражнения',true),
  choice('equipment','Оборудование',{bodyweight:'Собственный вес',barbell:'Штанга',dumbbells:'Гантели',machine:'Тренажёр',cable:'Блок',other:'Другое'}),
  choice('mode','Режим',{load:'Вес',bodyweight:'Собственный вес',added_load:'Дополнительный вес',assisted:'С поддержкой',time:'Время',distance:'Дистанция'}),
  {key:'muscles',label:'Группы мышц через запятую',kind:'list'} as Field,comment('comment')];
const sets = [choice('kind','Тип подхода',{work:'Рабочий',warmup:'Разминка',drop:'Дроп-сет',test:'Контрольный'}),
  number('load_kg','Вес, кг'),number('extra_kg','Дополнительный вес, кг'),number('assistance_kg','Поддержка, кг'),
  number('reps','Повторения'),number('seconds','Длительность, с'),number('distance_m','Дистанция, м'),number('rest_seconds','Отдых, с'),
  number('rpe','RPE'),number('rir','RIR'),{...choice('side','Сторона',{both:'Обе',left:'Левая',right:'Правая'}),required:false},comment('comment')];

export function editedDate(value:string, original?:string) {
  return original && value===localDateTime(new Date(original)) ? original : new Date(value).toISOString();
}

function valuesFrom(form:FormData, schema:Field[], original:Values, prefix='') {
  const values = {...original};
  for (const {key,kind} of schema) {
    const raw = String(form.get(prefix+key)??'').trim();
    if (kind==='list') values[key]=raw.split(',').map(item=>item.trim()).filter(Boolean);
    else if (!raw) delete values[key];
    else if (kind==='number') values[key]=Number(raw);
    else if (kind==='time') values[key]=editedDate(raw,original[key] as string|undefined);
    else if (kind==='check') values[key]=true;
    else values[key]=raw;
  }
  return values;
}

export function editData(form:FormData, row:Saved) {
  const data = valuesFrom(form,fields[row.type],row.data);
  if (row.type==='sleep') {
    const phaseData=valuesFrom(form,phases,row.data.phases??{},'phases.');
    if (Object.keys(phaseData).length) data.phases=phaseData;
    else delete data.phases;
  }
  if (row.type==='workout') {
    data.exercises=row.data.exercises.map((exercise,index)=>{
      const prefix=`exercises.${index}.`;
      return {...valuesFrom(form,exercises,exercise,prefix),
        sets:exercise.sets.map((set,setIndex)=>valuesFrom(form,sets,set,`${prefix}sets.${setIndex}.`))};
    });
  }
  return data;
}

function Inputs({schema,values,prefix=''}:{schema:Field[];values:Values;prefix?:string}) {
  return <div className="cf-controls">
    {schema.map(({key,label,kind,options,required})=>{
      const value=values[key];
      const name=prefix+key;
      if (kind==='check') return <label key={key} className="field cf-check"><input type="checkbox" name={name} defaultChecked={value===true}/>{label}</label>;
      return <label key={key} className="field">{label}
        {options?<select name={name} required={required} defaultValue={String(value??'')}>
          {!required&&<option value="">Не указано</option>}
          {Object.entries(options).map(([id,title])=><option key={id} value={id}>{title}</option>)}
        </select>:kind==='note'?<textarea name={name} rows={2} maxLength={2000} defaultValue={String(value??'')}/>:<input
          name={name} required={required} type={kind==='time'?'datetime-local':kind==='number'?'number':'text'}
          step={kind==='number'?'any':undefined} min={kind==='number'?0:undefined} maxLength={kind===undefined?200:undefined}
          defaultValue={kind==='time'&&value?localDateTime(new Date(String(value))):Array.isArray(value)?value.join(', '):String(value??'')}/>}
      </label>;
    })}
  </div>;
}

export function RecordFields({row}:{row:Saved}) {
  return <>
    <Inputs schema={fields[row.type]} values={row.data}/>
    {row.type==='sleep'&&<fieldset className="stack"><legend>Фазы сна</legend><Inputs schema={phases} values={row.data.phases??{}} prefix="phases."/></fieldset>}
    {row.type==='workout'&&row.data.exercises.map((exercise,index)=>{
      const prefix=`exercises.${index}.`;
      return <fieldset className="stack" key={index}><legend>{exercise.name}</legend>
        <Inputs schema={exercises} values={exercise} prefix={prefix}/>
        {exercise.sets.map((set,setIndex)=><fieldset className="stack" key={setIndex}><legend>Подход {setIndex+1}</legend>
          <Inputs schema={sets} values={set} prefix={`${prefix}sets.${setIndex}.`}/></fieldset>)}
      </fieldset>;
    })}
  </>;
}

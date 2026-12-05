import { useState, type FormEvent } from 'react';
import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { call, errorText, type CloudProfile } from './client';
import { confidenceLabels, heading, labels, num, sources, stampLabel, time } from './presentation';
import type { Input, Saved } from '../../supabase/functions/health/schema';
import { editedDate, editData, RecordFields } from './RecordFields';
import { localDateTime } from '../journals/model';

export const emptyText = 'За этот период записей пока нет.';
export function Empty({children=emptyText}:{children?:string}) {return <p className="cf-empty">{children}</p>;}

function editorPayload(form: FormData, type: Input['type']) {
  const numeric = (field:string) => form.get(field)===''||form.get(field)===null ? undefined : Number(form.get(field));
  const text = (field:string) => String(form.get(field)??'').trim() || undefined;
  const local = (field:string) => new Date(String(form.get(field))).toISOString();
  switch(type) {
    case 'body_weight': return {value:numeric('value'),unit:'kg'};
    case 'water': return {ml:numeric('ml'),drink:text('drink')};
    case 'meal': return {name:text('name'),grams:numeric('grams'),kcal:numeric('kcal'),protein:numeric('protein'),fat:numeric('fat'),carbs:numeric('carbs'),nutrition_source:text('nutrition_source')};
    case 'sleep': return {start:local('start'),end:local('end'),kind:text('kind')};
    default:return JSON.parse(String(form.get('json')));
  }
}
function Editor({profile,record,close,changed}:{profile:CloudProfile;record:Saved|null;close:()=>void;changed:()=>void}) {
  const available = (['body_weight','water','meal','sleep','measurement','recovery','activity'] as const).filter(type=>profile.write.includes(type));
  const [type,setType] = useState<Input['type']>(record?.type ?? available[0] ?? 'workout');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [operation,setOperation] = useState<{key:string;signature:string}>();
  const canEdit = !!record || available.length>0;
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(busy)return;
    const form=new FormData(event.currentTarget);
    setBusy(true);setError('');
    try {
      const body = {profile_id:profile.id,type,source:record?.source??'manual',confidence:form.get('confidence'),
        recorded_at: type==='sleep' ? editedDate(String(form.get('end')),record?.type==='sleep'?record.data.end:undefined)
          : editedDate(String(form.get('when')),record?.recorded_at),
        data:record ? editData(form,record) : editorPayload(form,type)};
      const signature = JSON.stringify(body);
      const key = signature===operation?.signature ? operation.key : crypto.randomUUID();
      setOperation({key,signature});
      const saved = await call<Saved>(record?'records/update':'records/create',record?
        {profile_id:profile.id,record_id:record.id,revision:record.revision,idempotency_key:key,record:{...body,idempotency_key:key}}
        :{...body,idempotency_key:key});
      if(!saved.id)throw new Error('Ответ не содержит идентификатор записи.');
      close();changed();
    } catch(problem) {setError(problem instanceof SyntaxError||problem instanceof RangeError?'Проверьте поля и даты.':errorText(problem));}
    finally {setBusy(false);}
  }
  return <form className="panel stack cf-editor" onSubmit={save}>
    <h3>{record?'Исправить запись':'Добавить запись вручную'}</h3>
    {!record&&<label className="field">Категория<select value={type} onChange={event=>setType(event.target.value as Input['type'])}>{available.map(item=><option key={item} value={item}>{labels[item]}</option>)}</select></label>}
    {(type!=='sleep')&&<label className="field">Время записи на этом устройстве<input required type="datetime-local" name="when" defaultValue={localDateTime(record?new Date(record.recorded_at):new Date())}/></label>}
    {record?<RecordFields row={record}/>:
      type==='body_weight'?<label className="field">Вес, кг<input required name="value" type="number" step="any" min="0.01" max="750"/></label>:
      type==='water'?<><label className="field">Объём, мл<input required name="ml" type="number" min="1" max="10000"/></label><label className="field">Напиток<input name="drink" maxLength={200}/></label></>:
      type==='meal'?<div className="cf-controls">
        <label className="field">Блюдо<input required name="name" maxLength={200}/></label>
        {([['grams','Порция, г'],['kcal','Энергия, ккал'],['protein','Белки, г'],['fat','Жиры, г'],['carbs','Углеводы, г']] as const).map(([field,label])=><label key={field} className="field">{label}<input name={field} type="number" min={field==='grams'?0.01:0} step="any"/></label>)}
        <label className="field">Источник расчёта<input name="nutrition_source" maxLength={200}/></label>
      </div>:
      type==='sleep'?<div className="cf-controls"><label className="field">Засыпание<input required type="datetime-local" name="start"/></label><label className="field">Пробуждение<input required type="datetime-local" name="end"/></label>
        <label className="field">Вид сна<select name="kind"><option value="night">Ночной</option><option value="nap">Дневной</option></select></label></div>:
        <label className="field">Данные JSON<textarea required className="cf-json" key={type} name="json" rows={4} placeholder={type==='measurement'?'{"metric":"waist","value":70,"unit":"cm"}':type==='recovery'?'{"readiness":7}':'{"steps":1000}'}/></label>}
    <label className="field">Достоверность<select name="confidence" defaultValue={record?.confidence??'user_reported'}>{Object.entries(confidenceLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    {error&&<p role="alert" className="cf-alert">{error}</p>}
    <div className="row cf-wrap"><button className="btn primary" disabled={busy||!canEdit}>{busy?'Сохраняется…':'Сохранить'}</button><button type="button" className="btn" disabled={busy} onClick={close}>Отмена</button></div>
  </form>;
}
export function RecordDetails({row,zone}:{row:Saved;zone:string}) {
  const values = row.data as Record<string,unknown>;
  const fields: Record<string,string> = {
    grams:'Масса порции, г', kcal:'Калорийность, ккал', protein:'Белки, г',fat:'Жиры, г',carbs:'Углеводы, г', fiber:'Клетчатка, г', sugar:'Сахар, г',
    nutrition_source:'Источник расчёта',meal:'Приём пищи',note:'Комментарий',start:'Засыпание',end:'Пробуждение',awakenings:'Пробуждения',quality:'Качество сна',
    pulse_bpm:'Пульс во сне',hrv_ms:'HRV, мс',resting_bpm:'Пульс в покое',soreness:'Болезненность',fatigue:'Усталость',stress:'Стресс',mood:'Настроение',
    energy:'Энергичность',appetite:'Аппетит',readiness:'Готовность',symptoms:'Симптомы',steps:'Шаги',distance_m:'Дистанция, м',active_minutes:'Активное время, мин',
    energy_kcal:'Оценка расхода, ккал',energy_source:'Источник оценки', difficulty:'Сложность', wellbeing:'Самочувствие',
  };
  return <div className="stack cf-record-details">
    <dl>{Object.entries(fields).filter(([key])=>values[key]!==undefined).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{key==='start'||key==='end'?stampLabel(String(values[key]),zone):String(values[key])}</dd></div>)}
      <div><dt>Добавлено</dt><dd>{stampLabel(row.created_at,zone)}</dd></div>
      {row.revision>1&&<div><dt>Изменено</dt><dd>{stampLabel(row.updated_at,zone)} · версия {row.revision}</dd></div>}
    </dl>
    {row.type==='sleep'&&row.data.phases&&<p>Фазы сна · глубокий {num(row.data.phases.deep_minutes,'мин')} · быстрый {num(row.data.phases.rem_minutes,'мин')} · лёгкий {num(row.data.phases.light_minutes,'мин')}</p>}
    {row.type==='workout'&&<>
      {row.data.duration_seconds!==undefined&&<p>Длительность {time(row.data.duration_seconds/60)}</p>}
      <ol className="cf-movements">{row.data.exercises.map((exercise,index)=><li key={index}><strong>{exercise.name}</strong> <span className="muted">{exercise.muscles.join(', ')}</span>
        {exercise.comment&&<p>{exercise.comment}</p>}
        <ol>{exercise.sets.map((set,index)=><li key={index}>{[
          ({work:'Рабочий',warmup:'Разминка',drop:'Дроп-сет',test:'Контрольный'})[set.kind],
          set.load_kg!==undefined?num(set.load_kg,'кг'):null,set.extra_kg!==undefined?'+'+num(set.extra_kg,'кг'):null,
          set.assistance_kg!==undefined?'помощь '+num(set.assistance_kg,'кг'):null,set.reps?num(set.reps,'повт.'):null,
          set.seconds?num(set.seconds,'с'):null,set.distance_m?num(set.distance_m,'м'):null,set.rest_seconds!==undefined?'отдых '+num(set.rest_seconds,'с'):null,
          set.rpe!==undefined?'RPE '+num(set.rpe):null,set.rir!==undefined?'RIR '+num(set.rir):null,
          set.side&&set.side!=='both'?(set.side==='left'?'левая':'правая'):null,set.comment].filter(Boolean).join(' · ')}</li>)}</ol>
      </li>)}</ol>
    </>}
  </div>;
}
export function Records({profile,rows,changed,onMore,editable=false}:{profile:CloudProfile;rows:Saved[];changed:()=>void;onMore?:()=>void;editable?:boolean}) {
  const [editing,setEditing] = useState<Saved|null|false>(false);
  const [confirmation,setConfirmation] = useState<{row:Saved;key:string}|null>(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [audit,setAudit] = useState<{id:string;events:{revision:number;operation:string;changed_at:string}[]}>();
  async function remove() {
    if(!confirmation||busy)return;
    const {row,key}=confirmation;
    setBusy(true);setError('');
    try {
      await call(row.deleted_at?'records/restore':'records/delete',{profile_id:profile.id,record_id:row.id,revision:row.revision,idempotency_key:key,confirm:true});
      setConfirmation(null);changed();
    } catch(problem){setError(errorText(problem));}
    finally{setBusy(false);}
  }
  return <div className="stack cf-records">
    {editable&&profile.write.length>0&&editing===false&&<button className="btn align-start" onClick={()=>setEditing(null)}><Plus size={16}/>Ручной ввод</button>}
    {editing===null&&<Editor profile={profile} record={null} close={()=>setEditing(false)} changed={changed}/>}
    {error&&<p role="alert" className="cf-alert">{error}</p>}
    {confirmation&&<div className="panel stack"><p>{confirmation.row.deleted_at?'Восстановить':'Удалить'} запись «{heading(confirmation.row)}» от {stampLabel(confirmation.row.recorded_at,profile.timezone)}?</p>
      <div className="row cf-wrap"><button className="btn primary" disabled={busy} onClick={()=>void remove()}>Подтвердить</button><button className="btn" disabled={busy} onClick={()=>setConfirmation(null)}>Отмена</button></div></div>}
    {!rows.length&&<Empty/>}
    {rows.map(row=><details className="cf-record" key={row.id}><summary><span><small>{labels[row.type]}</small><strong>{heading(row)}</strong></span>
      <span className="cf-record-meta">{stampLabel(row.recorded_at,profile.timezone)} <small>{sources[row.source]} · {confidenceLabels[row.confidence]}</small></span></summary>
      <RecordDetails row={row} zone={profile.timezone}/>
      {editing&&editing.id===row.id&&<Editor key={editing.id} profile={profile} record={editing} close={()=>setEditing(false)} changed={changed}/>}
      {editable&&<div className="row cf-wrap cf-record-actions">
        {editing===false&&!row.deleted_at&&profile.write.includes(row.type)&&<button className="btn" onClick={()=>setEditing(row)}><Pencil size={14}/>Редактировать</button>}
        {profile.own&&<button className="btn" onClick={()=>setConfirmation({row,key:crypto.randomUUID()})}>{row.deleted_at?<RotateCcw size={14}/>:<Trash2 size={14}/>} {row.deleted_at?'Восстановить':'В корзину'}</button>}
        {profile.own&&<button className="btn" onClick={()=>{void call<{revision:number;operation:string;changed_at:string}[]>('records/events',{profile_id:profile.id,record_id:row.id}).then(events=>setAudit({id:row.id,events})).catch(problem=>setError(errorText(problem)));}}>Изменения</button>}
      </div>}
      {audit?.id===row.id&&<ol className="cf-audit">{audit.events.map(event=><li key={event.revision}>Версия {event.revision} · {({create:'Создано',update:'Исправлено',delete:'В корзине',restore:'Восстановлено',append:'Добавлены подходы',finish:'Завершено'})[event.operation]??event.operation} · {stampLabel(event.changed_at,profile.timezone)}</li>)}</ol>}
    </details>)}
    {onMore&&<button type="button" className="btn align-start" onClick={onMore}>Загрузить ещё</button>}
  </div>;
}

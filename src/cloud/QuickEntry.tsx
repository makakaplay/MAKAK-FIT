import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { call, errorText, type CloudProfile } from './client';
import { heading, labels, stampLabel } from './presentation';
import { previewEntries, wallClock } from './quick-entry';
import type { Input, Saved } from '../../supabase/functions/health/schema';

export function QuickEntry({profile,refresh}:{profile:CloudProfile;refresh:()=>void}) {
  const [open,setOpen]=useState(false);
  const [text,setText]=useState('');
  const [wall,setWall]=useState(()=>wallClock(new Date(),profile.timezone));
  const [draft,setDraft]=useState<{signature:string;records:Input[]}>();
  const [preview,setPreview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  function prepare(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setError('');setNotice('');
    const signature=JSON.stringify([text,wall]);
    try {
      if(draft?.signature!==signature)setDraft({signature,records:previewEntries(text,wall,profile,()=>crypto.randomUUID())});
      setPreview(true);
    } catch(problem) {setPreview(false);setError(problem instanceof Error?problem.message:'Проверьте значения.');}
  }
  async function save() {
    if(!draft||!preview||busy)return;
    setBusy(true);setError('');
    try {
      const rows=await call<Saved[]>('records/batch',{profile_id:profile.id,records:draft.records});
      if(!Array.isArray(rows)||rows.length!==draft.records.length||rows.some(row=>row.profile_id!==profile.id||!row.id))
        throw Error('Не удалось подтвердить сохранение. Повторите отправку.');
      setNotice('Сохранено записей — '+rows.length+'.');setText('');setPreview(false);setDraft(undefined);refresh();
    } catch(problem) {setError(problem instanceof Error&&problem.message.includes('подтвердить')?problem.message:errorText(problem));}
    finally {setBusy(false);}
  }
  if(!profile.write.length)return null;
  if(!open)return <button type="button" className="btn primary align-start" onClick={()=>{setWall(wallClock(new Date(),profile.timezone));setOpen(true);}}><Plus size={18}/>Записать текстом</button>;
  return <section className="panel stack cf-editor">
    <h2>Быстрая запись</h2>
    <p>Профиль — <strong>{profile.name}</strong>. Один показатель или упражнение на строку.</p>
    <form className="stack" onSubmit={prepare}>
      <label className="field">Данные<textarea autoFocus value={text} onChange={event=>{setText(event.target.value);setPreview(false);setError('');setNotice('');}} required maxLength={4000} rows={5} disabled={busy} placeholder={'Вес 73,4 кг\nВыпил 500 мл воды\nСон с 00:30 до 07:15'}/></label>
      <label className="field">Дата и время ({profile.timezone})<input type="datetime-local" value={wall} required disabled={busy}
        onChange={event=>{setWall(event.target.value);setPreview(false);}}/></label>
      <details>
        <summary>Примеры записи</summary>
        <ul><li>Завтрак: овсянка; 250 г; 310 ккал</li><li>Жим лёжа (штанга): 60 кг на 12, 65 кг на 10</li><li>Шаги 7500</li><li>Талия 76 см</li><li>Самочувствие: устал после тренировки</li></ul>
        <p>Для сна дата относится к пробуждению. КБЖУ берётся только из указанного текста.</p>
      </details>
      <div className="row cf-wrap">
        <button className="btn" disabled={busy}>Проверить запись</button>
        <button type="button" className="btn" disabled={busy} onClick={()=>setOpen(false)}>Свернуть</button>
      </div>
    </form>
    {preview&&draft&&<div className="stack">
      <ul>{draft.records.map(row=><li key={row.idempotency_key}>{labels[row.type]} — {heading(row)} · {stampLabel(row.recorded_at,profile.timezone)}</li>)}</ul>
      <button type="button" className="btn primary align-start" disabled={busy} onClick={()=>void save()}>{busy?'Сохраняется…':'Сохранить записи'}</button>
    </div>}
    {error&&<p role="alert" className="cf-alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
  </section>;
}

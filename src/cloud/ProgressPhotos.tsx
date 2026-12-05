import { useEffect, useState, type FormEvent } from 'react';
import { ImagePlus, LockKeyhole, Trash2 } from 'lucide-react';
import { dayIn } from '../../supabase/functions/health/analytics';
import { errorText, storageRequest, type CloudProfile } from './client';

const bucket='makak-progress-private';
const filename=/^\d{4}-\d{2}-\d{2}_[a-f0-9-]{36}\.webp$/;
const maxInput=16*1024*1024;
type Entry = {name:string};

async function sanitize(file: File) {
  if(file.size>maxInput||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Выберите JPEG, PNG или WebP до 16 МБ.');
  const bitmap=await createImageBitmap(file);
  try {
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d',{alpha:false});
    if(!context)throw new Error('Браузер не смог обработать фотографию.');
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>{
      if(blob?.type==='image/webp')resolve(blob);else reject(new Error('Браузер не смог сохранить фотографию в WebP.'));
    },'image/webp',0.88));
  } finally {bitmap.close();}
}

function Photo({profile,name}:{profile:string;name:string}) {
  const [image,setImage]=useState<{name:string;url:string}>();
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!name)return;
    const controller=new AbortController();
    let url:string|undefined;
    setError('');
    storageRequest('object/authenticated/'+bucket+'/'+profile+'/'+name,{signal:controller.signal})
      .then(result=>result.blob()).then(blob=>{
        if(controller.signal.aborted)return;
        url=URL.createObjectURL(blob);
        setImage({name,url});
      }).catch(problem=>{if(!controller.signal.aborted)setError(errorText(problem));});
    return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
  },[name,profile]);
  if(!name)return <p className="cf-empty">Выберите фотографию.</p>;
  return error?<p className="cf-alert">{error}</p>:image?.name===name?<img src={image.url} alt={'Фото прогресса от '+name.slice(0,10)}/>:<p className="cf-skeleton" aria-label="Загрузка фотографии"/>;
}

export function ProgressPhotos({profile}:{profile:CloudProfile}) {
  const [open,setOpen]=useState(false);
  const [entries,setEntries]=useState<Entry[]>([]);
  const [limit,setLimit]=useState(40);
  const [first,setFirst]=useState('');
  const [second,setSecond]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [rev,setRev]=useState(0);
  const [confirmation,setConfirmation]=useState(false);
  const [file,setFile]=useState<File|null>(null);
  const [date,setDate]=useState(()=>dayIn(new Date(),profile.timezone));
  const [pending,setPending]=useState<{file:File;name:string}>();
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    setError('');
    storageRequest('object/list/'+bucket,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({prefix:profile.id+'/',limit,offset:0,sortBy:{column:'name',order:'desc'}}),signal:controller.signal})
      .then(response=>response.json() as Promise<Entry[]>).then(rows=>{
        if(!controller.signal.aborted)setEntries(rows.filter(row=>filename.test(row.name)));
      }).catch(problem=>{if(!controller.signal.aborted)setError(errorText(problem));});
    return ()=>controller.abort();
  },[open,profile.id,rev,limit]);

  async function upload(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!file||busy)return;
    const form=event.currentTarget;
    const name=pending?.file===file&&pending.name.startsWith(date+'_')?pending.name:date+'_'+crypto.randomUUID()+'.webp';
    if(!filename.test(name))return;
    setPending({file,name});setBusy(true);setError('');
    try {
      const photo=await sanitize(file);
      const opts={method:'POST',body:photo,headers:{'Content-Type':'image/webp','Cache-Control':'private, no-store','x-upsert':'false'}};
      const path='object/'+bucket+'/'+profile.id+'/'+name;
      try { await storageRequest(path,opts); }
      catch(problem) {
        try { await storageRequest('object/authenticated/'+bucket+'/'+profile.id+'/'+name,{method:'HEAD'}); }
        catch { throw problem; }
      }
      form.reset();setFile(null);setPending(undefined);setFirst(name);setRev(value=>value+1);
    } catch (problem) {setError(problem instanceof Error?problem.message:errorText(problem));}
    finally {setBusy(false);}
  }
  async function remove() {
    if(!first||busy||!confirmation)return;
    setBusy(true);setError('');
    try {
      await storageRequest('object/'+bucket,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:[profile.id+'/'+first]})});
      if(second===first)setSecond('');
      setFirst('');setConfirmation(false);setRev(value=>value+1);
    } catch (problem) {setError(errorText(problem));}
    finally {setBusy(false);}
  }
  const options=entries.map(photo=><option key={photo.name} value={photo.name}>{photo.name.slice(0,10)} · {photo.name.slice(11,17)}</option>);
  return <section className="panel stack">
    <div className="row between cf-wrap"><h2><LockKeyhole size={18}/> Фото прогресса</h2><button type="button" className="btn" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Скрыть':'Открыть'}</button></div>
    {open&&<>
      {error&&<p role="alert" className="cf-alert">{error}</p>}
      <form className="cf-controls" onSubmit={upload}>
        <label className="field">Дата фотографии<input required type="date" value={date} onChange={event=>setDate(event.target.value)}/></label>
        <label className="field">Фотография<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>setFile(event.target.files?.[0]??null)}/></label>
        <button type="submit" className="btn align-start" disabled={busy||!file}><ImagePlus size={16}/> Загрузить</button>
      </form>
      <div className="cf-two cf-photo-pair">
        <div className="stack"><label className="field">Первое фото<select value={first} onChange={event=>{setFirst(event.target.value);setConfirmation(false);}}><option value="">Выбрать дату</option>{options}</select></label><Photo key={first} profile={profile.id} name={first}/></div>
        <div className="stack"><label className="field">Второе фото<select value={second} onChange={event=>setSecond(event.target.value)}><option value="">Выбрать дату</option>{options}</select></label><Photo key={second} profile={profile.id} name={second}/></div>
      </div>
      {entries.length===limit&&<button type="button" className="btn align-start" onClick={()=>setLimit(value=>value+40)}>Показать ещё даты</button>}
      {first&&!confirmation&&<button type="button" className="btn align-start" onClick={()=>setConfirmation(true)}><Trash2 size={16}/> Удалить первое фото</button>}
      {confirmation&&<div className="row cf-wrap"><span>Удалить фото от {first.slice(0,10)}?</span><button type="button" className="btn" disabled={busy} onClick={()=>void remove()}>Удалить</button><button type="button" className="btn" onClick={()=>setConfirmation(false)}>Отмена</button></div>}
    </>}
  </section>;
}

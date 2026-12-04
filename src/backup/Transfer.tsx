import { useEffect,useMemo,useRef,useState } from 'react';
import { exportRecords,importRecords,today,type Dataset } from '../store';
import { createBackup,readBackup,BackupPasswordRequired,type BackupPreview } from './format';
import { offerDownload,shareDownload,type DownloadItem } from './download';
import { MAX_ZIP_BYTES } from './zip';
import { portableCollections,portableLabels,portableSnapshot,reviewTransfer,transferWrites } from './transferReview';

export function Transfer() {
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState<string[]>(portableCollections.filter(name=>!['cycle','healthRecords','bodyMeasurements','wellbeing'].includes(name)));
  const [photos,setPhotos]=useState(false);
  const [password,setPassword]=useState('');
  const [repeat,setRepeat]=useState('');
  const [file,setFile]=useState<File|null>(null);
  const [key,setKey]=useState('');
  const [preview,setPreview]=useState<BackupPreview|null>(null);
  const [snapshot,setSnapshot]=useState<Dataset|null>(null);
  const [chosen,setChosen]=useState<string[]>([]);
  const [overwrite,setOverwrite]=useState<string[]>([]);
  const [samePerson,setSamePerson]=useState(false);
  const [safety,setSafety]=useState<DownloadItem|null>(null);
  const [safetySaved,setSafetySaved]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [last,setLast]=useState(()=>localStorage.getItem('makak-last-transfer')??'');
  const op=useRef(false);
  const review=useMemo(()=>preview&&snapshot?reviewTransfer(snapshot,preview.data):[],[preview,snapshot]);
  const writes=useMemo(()=>transferWrites(review,chosen,overwrite),[review,chosen,overwrite]);
  const changes=Object.values(writes).reduce((n,rows)=>n+rows.length,0);
  const replacing=review.filter(s=>chosen.includes(s.name)&&overwrite.includes(s.name)).reduce((n,s)=>n+s.conflicts.length,0);
  useEffect(()=>()=>{if(safety?.kind==='web')URL.revokeObjectURL(safety.href)},[safety]);
  function reset(){
    setPreview(null);setSnapshot(null);setChosen([]);setOverwrite([]);setSamePerson(false);setSafety(null);setSafetySaved(false);
  }
  async function run(action:()=>Promise<void>){
    if(op.current)return;
    op.current=true;setBusy(true);setNotice('');
    try{await action()}catch(error){setNotice(error instanceof Error?error.message:'Операция не выполнена.')}
    finally{op.current=false;setBusy(false)}
  }
  async function send(){
    if(password.length<12||password!==repeat||!selected.length)throw new Error('Выберите разделы и введите одинаковый пароль от 12 символов.');
    const data=portableSnapshot(await exportRecords(),selected);
    const bytes=await createBackup(data,{password,photos,cycle:selected.includes('cycle'),health:selected.includes('healthRecords')});
    const result=await offerDownload(bytes,'MAKAK_FIT_Transfer_'+today()+'.zip');
    if(result.kind==='web')setTimeout(()=>URL.revokeObjectURL(result.href),60000);
    setPassword('');setRepeat('');
    const stamp=new Date().toISOString();localStorage.setItem('makak-last-transfer',stamp);setLast(stamp);
    setNotice('Зашифрованный файл подготовлен. Проверьте, что он сохранён, и перенесите его на второе устройство.');
  }
  async function inspect(){
    reset();
    if(!file||file.size>MAX_ZIP_BYTES)throw new Error('Выберите ZIP до 64 МБ.');
    if(!key)throw new Error('Введите пароль зашифрованного файла.');
    let parsed:BackupPreview;
    try{parsed=await readBackup(new Uint8Array(await file.arrayBuffer()),key)}catch(e){if(e instanceof BackupPasswordRequired)throw new Error('Введите пароль архива.');throw e}
    if(!parsed.info.encrypted)throw new Error('Для переноса нужен зашифрованный архив. Обычный ZIP можно восстановить ниже.');
    const current=await exportRecords();
    setSnapshot(current);setPreview(parsed);setChosen(reviewTransfer(current,parsed.data).map(s=>s.name));setKey('');
  }
  async function safetyCopy(){
    if(!snapshot||key.length<12)throw new Error('Введите новый пароль страховочной копии (от 12 символов).');
    const data=await exportRecords();
    if(JSON.stringify(data)!==JSON.stringify(snapshot))throw new Error('Локальные данные изменились. Проверьте архив заново.');
    const bytes=await createBackup(data,{password:key,photos:true,cycle:true,health:true});
    setSafety(await offerDownload(bytes,'MAKAK_FIT_Transfer_Safety_'+today()+'.zip'));setKey('');setSafetySaved(false);
    setNotice('Проверьте сохранение страховочной копии.');
  }
  async function apply(){
    if(!snapshot||!samePerson||!changes||replacing>0&&!safetySaved)throw new Error('Подтвердите владельца данных и сохранение страховочной копии при замене.');
    await importRecords(writes,'update',snapshot);
    reset();setFile(null);
    const stamp=new Date().toISOString();localStorage.setItem('makak-last-transfer',stamp);setLast(stamp);
    setNotice('Перенесено записей: '+changes+'. Локальные настройки, профиль и активная тренировка не изменены.');
  }
  const name=(data:Dataset|null)=>String((data?.profile?.[0] as {name?:string}|undefined)?.name??'не указан');
  return <section className="panel stack">
    <div className="row between"><h2>Личный перенос между устройствами</h2><button className="btn" type="button" disabled={busy} aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Свернуть':'Открыть'}</button></div>
    <p className="muted">Ручной обмен зашифрованными файлами: телефон, планшет или компьютер. Без аккаунта и сервера MAKAK FIT. Это не автоматическая облачная синхронизация.</p>
    {last&&<small className="muted">Последняя операция переноса: {new Date(last).toLocaleString('ru')}</small>}
    {open&&<>
      <div className="backup-preview stack">
        <h3>1 · Подготовить файл</h3>
        <p>Выберите разделы. Фото, цикл и показатели устройств включаются отдельно. Профиль входит в архив для распознавания владельца; рабочая тренировка и настройки устройства исключены.</p>
        <fieldset className="backup-options" disabled={busy}><legend>Разделы</legend>{portableCollections.map(name=><label key={name}><input type="checkbox" checked={selected.includes(name)} onChange={e=>setSelected(old=>e.target.checked?[...old,name]:old.filter(x=>x!==name))}/>{portableLabels[name]}</label>)}
          <label><input type="checkbox" checked={photos} onChange={e=>setPhotos(e.target.checked)}/> Включить фотографии</label>
        </fieldset>
        <label className="field">Пароль переноса (12–200 символов)<input type="password" autoComplete="new-password" maxLength={200} disabled={busy} value={password} onChange={e=>setPassword(e.target.value)}/></label>
        <label className="field">Повторите пароль переноса<input type="password" autoComplete="new-password" maxLength={200} disabled={busy} value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>
        <button className="btn primary align-start" type="button" disabled={busy||!selected.length} onClick={()=>void run(send)}>Сохранить защищённый файл</button>
        <p className="muted">Перенесите файл через выбранное вами хранилище или системное меню. Пароль передайте отдельно. Не используйте общий файл для разных людей.</p>
      </div>
      <div className="backup-preview stack">
        <h3>2 · Принять и сравнить</h3>
        <label className="field">Зашифрованный файл ZIP<input type="file" accept=".zip,application/zip" disabled={busy} onChange={e=>{reset();setFile(e.target.files?.[0]??null);setKey('')}}/></label>
        {!preview&&<><label className="field">Пароль полученного файла<input type="password" autoComplete="off" maxLength={200} value={key} disabled={busy} onChange={e=>setKey(e.target.value)}/></label><button className="btn align-start" disabled={busy||!file} onClick={()=>void run(inspect)}>Проверить и сравнить</button></>}
        {preview&&<>
          <p>Профиль на устройстве: <strong>{name(snapshot)}</strong> · в файле: <strong>{name(preview.data)}</strong>.</p>
          <label className="backup-check"><input type="checkbox" disabled={busy} checked={samePerson} onChange={e=>setSamePerson(e.target.checked)}/> Подтверждаю, что записи относятся к одному человеку.</label>
          {!review.length&&<p>В файле нет переносимых разделов.</p>}
          {review.map(section=><div className="transfer-row stack" key={section.name}>
            <label className="backup-check"><input type="checkbox" disabled={busy} checked={chosen.includes(section.name)} onChange={e=>setChosen(old=>e.target.checked?[...old,section.name]:old.filter(n=>n!==section.name))}/><strong>{portableLabels[section.name]}</strong></label>
            <p className="muted">Новые: {section.added.length} · совпадают: {section.identical} · изменены: {section.conflicts.length}</p>
            {section.conflicts.length>0&&<><label className="field">При совпадении ID<select disabled={busy||!chosen.includes(section.name)} value={overwrite.includes(section.name)?'incoming':'local'} onChange={e=>{setOverwrite(old=>e.target.value==='incoming'?[...old,section.name]:old.filter(n=>n!==section.name));setSafetySaved(false)}}><option value="local">Оставить локальные</option><option value="incoming">Заменить версиями из файла</option></select></label>
            <details><summary>Посмотреть идентификаторы изменённых записей</summary><ul>{section.conflicts.slice(0,30).map(c=><li key={c.local.id}>{c.local.id}</li>)}</ul>{section.conflicts.length>30&&<small>Показаны первые 30.</small>}</details></>}
          </div>)}
          {replacing>0&&<div className="stack"><p>Будет заменено {replacing} записей. Сначала сохраните полную защищённую страховочную копию. Если фото или другие поля отсутствуют во входящей версии, замена может удалить их.</p>
            {!safety?<><label className="field">Пароль страховочной копии<input type="password" autoComplete="new-password" maxLength={200} disabled={busy} value={key} onChange={e=>setKey(e.target.value)}/></label><button className="btn" disabled={busy} onClick={()=>void run(safetyCopy)}>Сохранить страховочную копию</button></>:<>{safety.kind==='web'?<a className="btn align-start" href={safety.href} download={safety.name}>Скачать страховочную копию ещё раз</a>:<button className="btn align-start" disabled={busy} onClick={()=>void run(()=>shareDownload(safety))}>Сохранить страховочную копию ещё раз</button>}<label className="backup-check"><input type="checkbox" checked={safetySaved} disabled={busy} onChange={e=>setSafetySaved(e.target.checked)}/> Файл страховочной копии сохранён, пароль известен.</label></>}
          </div>}
          <button className="btn primary align-start" disabled={busy||!samePerson||!changes||(replacing>0&&!safetySaved)} onClick={()=>void run(apply)}>Применить {changes} записей</button>
          <button className="btn align-start" disabled={busy} onClick={()=>{reset();setKey('');setNotice('Введите пароль файла для новой проверки.')}}>Сравнить заново</button>
          <p className="muted">Отсутствующие во входящем файле записи не удаляются. Удаления, сделанные на другом устройстве, автоматически не переносятся.</p>
        </>}
      </div>
    </>}
    {notice&&<p role="status">{notice}</p>}
  </section>;
}

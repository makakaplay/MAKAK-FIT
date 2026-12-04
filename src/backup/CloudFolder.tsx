import {useEffect,useRef,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {exportRecords,importRecords,type Dataset} from '../store';
import {offerDownload} from './download';
import {portableCollections,portableLabels} from './transferReview';
import {archiveName,encryptedSnapshot,folderHistory,folderPicker,inspectSnapshot,safeFolderMerge,snapshotDigest,writeSnapshot,type SyncFolder} from './folderSync';

const defaults=portableCollections.filter(n=>!['cycle','healthRecords','bodyMeasurements','wellbeing','recommendations'].includes(n));
const profileName=(data:Dataset)=>String((data.profile?.[0] as {name?:string}|undefined)?.name??'не указан');
type Review={incoming:Dataset;local:Dataset;name:string};
export function CloudFolder(){
  const [open,setOpen]=useState(false);
  const [folder,setFolder]=useState<SyncFolder>();
  const [history,setHistory]=useState<string[]>([]);
  const [selected,setSelected]=useState<string[]>([...defaults]);
  const [photos,setPhotos]=useState(false);
  const [password,setPassword]=useState('');
  const [repeat,setRepeat]=useState('');
  const [readPassword,setReadPassword]=useState('');
  const [chosen,setChosen]=useState('');
  const [review,setReview]=useState<Review>();
  const [owner,setOwner]=useState(false);
  const [automatic,setAutomatic]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const guard=useRef(false);
  const alive=useRef(true);
  const lastDigest=useRef('');
  const session=useRef(0);
  const picker=!Capacitor.isNativePlatform()?folderPicker():undefined;
  useEffect(()=>{
    alive.current=true;
    const stop=()=>{if(document.hidden){session.current++;setAutomatic(false);setPassword('');setRepeat('');setReadPassword('');setReview(undefined);setOwner(false)}};
    document.addEventListener('visibilitychange',stop);
    return()=>{alive.current=false;session.current++;document.removeEventListener('visibilitychange',stop)};
  },[]);
  async function run(action:()=>Promise<void>){
    if(guard.current)return;
    guard.current=true;setBusy(true);setNotice('');
    try{await action()}catch(error){if(alive.current){setNotice(error instanceof Error?error.message:'Операция не выполнена.');stop()}}
    finally{guard.current=false;if(alive.current)setBusy(false)}
  }
  function stop(){
    session.current++;setAutomatic(false);setPassword('');setRepeat('');setReadPassword('');setReview(undefined);setOwner(false);lastDigest.current='';
  }
  async function save(auto=false){
    if(password!==repeat||password.length<12)throw Error('Введите одинаковый пароль от 12 символов.');
    if(auto&&!folder)return;
    const generation=session.current;
    const data=await exportRecords();
    const digest=await snapshotDigest(data,selected,photos);
    if(auto&&digest===lastDigest.current)return;
    const bytes=await encryptedSnapshot(data,selected,password,photos);
    if(!alive.current||generation!==session.current||document.hidden)return;
    if(folder){
      const name=await writeSnapshot(folder,bytes);
      lastDigest.current=digest;
      if(alive.current){setHistory(await folderHistory(folder));setNotice('Зашифрованный снимок записан: '+name+'. Провайдер папки отвечает за дальнейшую синхронизацию.')}
    }else{
      const item=await offerDownload(bytes,archiveName());
      if(item.kind==='web')window.setTimeout(()=>URL.revokeObjectURL(item.href),60000);
      setNotice('Зашифрованный снимок подготовлен. Выберите облачное хранилище в системном меню или перенесите ZIP вручную.');
    }
    if(!auto&&!automatic){setPassword('');setRepeat('')}
  }
  useEffect(()=>{
    if(!automatic||!open||!folder||password.length<12||password!==repeat)return;
    const id=window.setInterval(()=>{
      if(!document.hidden&&!guard.current)void run(()=>save(true));
    },30*60*1000);
    return()=>window.clearInterval(id);
    // Session configuration is intentionally captured only for this interval.
  },[automatic,open,folder,password,repeat,selected,photos]);
  const result=review?safeFolderMerge(review.local,review.incoming):undefined;
  const count=result?Object.values(result.writes).reduce((n,r)=>n+r.length,0):0;
  return <section className="panel stack">
    <div className="row between"><h2>Защищённые снимки и общая папка</h2><button className="btn" type="button" disabled={busy} aria-expanded={open} onClick={()=>{if(open)stop();setOpen(!open)}}>{open?'Свернуть':'Настроить снимки'}</button></div>
    <p className="muted">Без сервера MAKAK FIT. Общая папка может находиться в вашем облачном диске, если он доступен через файловую систему. Шифрование выполняется до записи. Провайдер видит имена и размеры файлов, не содержимое без пароля.</p>
    {open&&<>
      {picker?<><button className="btn align-start" type="button" disabled={busy} onClick={()=>void run(async()=>{
        const chosenFolder=await picker();const entries=await folderHistory(chosenFolder);
        stop();setFolder(chosenFolder);setHistory(entries);setChosen('');
      })}>Выбрать общую папку</button>
      {folder&&<div className="row between"><strong>Папка: {folder.name}</strong><button className="btn" type="button" disabled={busy} onClick={()=>{stop();setFolder(undefined);setHistory([]);setChosen('')}}>Отключить папку</button></div>}</>:<p className="muted">Прямой доступ к папке недоступен на этой платформе. Сохраните зашифрованный ZIP через системное меню; примите его в разделе личного переноса.</p>}
      <fieldset className="backup-options" disabled={busy||automatic}><legend>Разделы снимка</legend>{portableCollections.map(name=><label key={name}><input type="checkbox" checked={selected.includes(name)} onChange={e=>{setSelected(old=>e.target.checked?[...old,name]:old.filter(x=>x!==name));lastDigest.current=''}}/>{portableLabels[name]}</label>)}<label><input type="checkbox" checked={photos} onChange={e=>{setPhotos(e.target.checked);lastDigest.current=''}}/>Включить фотографии</label></fieldset>
      <p className="muted">Профиль включается для проверки владельца. Текущая тренировка и настройки устройства исключены. Это снимок для обмена, не полная копия.</p>
      <label className="field">Пароль снимков (12–200 символов)<input type="password" autoComplete="new-password" maxLength={200} disabled={busy||automatic} value={password} onChange={e=>{setPassword(e.target.value);lastDigest.current=''}}/></label>
      <label className="field">Повторите пароль снимков<input type="password" autoComplete="new-password" maxLength={200} disabled={busy||automatic} value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>
      {folder&&<label className="backup-check"><input type="checkbox" checked={automatic} disabled={busy||!selected.length||password.length<12||password!==repeat} onChange={e=>{if(e.target.checked)setAutomatic(true);else stop()}}/>Создавать новый снимок при изменениях каждые 30 минут, пока этот экран открыт</label>}
      {automatic&&<p className="muted">Пароль находится только в памяти этой сессии. При уходе в фон, закрытии раздела или ошибке автосохранение отключается. Старые файлы не удаляются.</p>}
      <button className="btn primary align-start" type="button" disabled={busy||!selected.length||password.length<12||password!==repeat} onClick={()=>void run(()=>save())}>{folder?'Записать новый снимок':'Сохранить зашифрованный снимок'}</button>
      {folder&&<div className="backup-preview stack"><h3>История снимков</h3>
        <button className="btn align-start" type="button" disabled={busy} onClick={()=>void run(async()=>{setHistory(await folderHistory(folder));setReview(undefined);setOwner(false)})}>Обновить список снимков</button>
        <label className="field">Снимок в папке<select value={chosen} disabled={busy} onChange={e=>{setChosen(e.target.value);setReview(undefined);setOwner(false)}}><option value="">Выберите файл</option>{history.map(name=><option key={name} value={name}>{name}</option>)}</select></label>
        <small className="muted">До 30 последних файлов по имени. Обновите список после синхронизации облачного диска. Папка не запоминается после закрытия приложения.</small>
        <label className="field">Пароль выбранного снимка<input type="password" autoComplete="off" maxLength={200} disabled={busy} value={readPassword} onChange={e=>setReadPassword(e.target.value)}/></label>
        <button className="btn align-start" type="button" disabled={busy||!chosen||readPassword.length<12} onClick={()=>void run(async()=>{
          setReview(undefined);setOwner(false);
          const generation=session.current;
          const preview=await inspectSnapshot(folder,chosen,readPassword);
          const local=await exportRecords();
          if(!alive.current||document.hidden||generation!==session.current)return;
          setReview({incoming:preview.data,local,name:chosen});setReadPassword('');
        })}>Проверить снимок</button>
        {review&&result&&<>
          <p>Профиль устройства: {profileName(review.local)} · снимок: {profileName(review.incoming)}.</p>
          {result.review.map(s=><div className="transfer-row" key={s.name}><strong>{portableLabels[s.name]}</strong><p>Новые: {s.added.length} · совпадают: {s.identical} · конфликтуют: {s.conflicts.length}</p></div>)}
          <p className="muted">Добавляются только новые идентификаторы. Конфликты остаются локальными; удаления не распространяются. Для ручной замены используйте личный перенос со страховочной копией.</p>
          <label className="backup-check"><input type="checkbox" checked={owner} disabled={busy} onChange={e=>setOwner(e.target.checked)}/> Это данные одного человека</label>
          <button className="btn primary align-start" type="button" disabled={busy||!owner||!count} onClick={()=>void run(async()=>{
            await importRecords(result.writes,'update',review.local);
            setReview(undefined);setOwner(false);setNotice('Добавлено записей: '+count+'. Существующие записи сохранены.');
          })}>Добавить новые записи · {count}</button>
        </>}
      </div>}
      <p className="muted">Удаление данных приложения не удаляет файлы в выбранном хранилище. Удаляйте их отдельно. Утерянный пароль восстановить нельзя.</p>
    </>}
    {notice&&<p role="status" className="sync-notice">{notice}</p>}
  </section>;
}

import { useEffect,useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { collectionNames,exportRecords } from './store';
import { APP_VERSION } from './version';

export function Diagnostics() {
  const [report,setReport]=useState<{records:number;collections:number;usage?:number;quota?:number;persistent?:boolean}|null>(null);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [online,setOnline]=useState(navigator.onLine);
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    window.addEventListener('online',update);window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  async function check(requestPersistence=false){
    if(busy)return;
    setBusy(true);setStatus('');
    try {
      if(requestPersistence&&navigator.storage?.persist) await navigator.storage.persist();
      const data=await exportRecords();
      const estimate=await navigator.storage?.estimate?.().catch(()=>undefined);
      const persistent=await navigator.storage?.persisted?.().catch(()=>undefined);
      const count=collectionNames.filter(name=>data[name]?.length).length;
      setReport({records:Object.values(data).reduce((n,rows)=>n+rows.length,0),collections:count,usage:estimate?.usage,quota:estimate?.quota,persistent});
      setStatus(requestPersistence?'Проверено. Решение о постоянном хранении принимает браузер.':'Чтение локальной базы завершено.');
    }catch{setStatus('Не удалось прочитать локальное хранилище. Проверьте доступ и свободное место.')}
    finally{setBusy(false)}
  }
  return <section className="panel stack">
    <h2>О приложении · {APP_VERSION}</h2>
    <p>MAKAK FIT Signature Edition · {Capacitor.getPlatform()} · {online?'сеть доступна':'офлайн'}</p>
    <p className="muted">Проверка локального хранения не отправляет данные в сеть и не изменяет записи.</p>
    {report&&<div className="stack"><div className="row between"><span>Записей в базе</span><strong>{report.records.toLocaleString('ru')}</strong></div><div className="row between"><span>Непустых разделов</span><strong>{report.collections}</strong></div>
      <div className="row between"><span>Хранилище браузера (оценка)</span><strong>{report.usage===undefined?'—':(report.usage/1048576).toFixed(1)+' МБ'}{report.quota===undefined?'':' / '+Math.round(report.quota/1048576)+' МБ'}</strong></div>
      <div className="row between"><span>Постоянное хранение</span><strong>{report.persistent===undefined?'Нет данных':report.persistent?'Разрешено':'Не подтверждено'}</strong></div></div>}
    <div className="row"><button className="btn" type="button" disabled={busy} onClick={()=>void check()}>Проверить хранилище</button>{!Capacitor.isNativePlatform()&&typeof navigator.storage?.persist==='function'&&<button className="btn" type="button" disabled={busy} onClick={()=>void check(true)}>Запросить постоянное хранение</button>}</div>
    {status&&<p role="status">{status}</p>}
    <p className="muted">Очистка данных браузера, удаление приложения или несовместимая подпись APK могут уничтожить локальные записи. Постоянное хранение не заменяет резервные копии.</p>
  </section>;
}

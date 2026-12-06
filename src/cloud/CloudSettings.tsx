import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Download, KeyRound, Link2, Upload } from 'lucide-react';
import { type Settings } from '../profile';
import { customPalette } from '../design';
import { apiUrl, call, download, errorText, type CloudProfile } from './client';
import { browserRecords, fromFile, upload } from './import';
import { labels } from './presentation';
import type { Input } from '../../supabase/functions/health/schema';

type Type = Input['type'];
type Grant = {type:Type;read:boolean;write:boolean};
type Pair = {pair_id:string;recipient:string|null;partner_name:string;issuer:boolean;confirmed:boolean;permissions:Grant[]};
type Token = {id:string;label:string;can_write:boolean;expires_at:string};

const themes = [
  ['Neon','MAKAK Violet','#8B5CF6'],['Ocean','Cyan','#2DD4BF'],['Rose','Rose','#F472B6'],
  ['AMOLED','AMOLED','#A78BFA'],['Arctic','Light','#204ACA'],['Forest','Emerald','#69E49B'],['Custom','Custom','#C4B5FD'],
] as const;

export function CloudSettings({profile,managedProfile,settings,changeTheme,refresh,exit}:{profile:CloudProfile;managedProfile?:CloudProfile;settings:Settings;changeTheme:(patch:Partial<Settings>)=>void;refresh:()=>void;exit:()=>void}) {
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [pair,setPair] = useState<Pair|null>(null);
  const [permissions,setPermissions] = useState<Grant[]>([]);
  const [invitation,setInvitation] = useState('');
  const [code,setCode] = useState('');
  const [tokens,setTokens] = useState<Token[]>([]);
  const [connections,setConnections] = useState<{id:string}[]>([]);
  const [secret,setSecret] = useState('');
  const [type,setType] = useState<Type|''>('');
  const [keyName,setKeyName] = useState('ChatGPT');
  const [write,setWrite] = useState(true);
  const [file,setFile] = useState<File|null>(null);
  const [pending,setPending] = useState<{records:Input[];skipped:number;label:string}|null>(null);
  const [progress,setProgress] = useState('');
  const [pairRead,setPairRead] = useState(0);
  const goalKey='makak-goal:'+profile.id;
  const [goal,setGoal]=useState(()=>{try{return localStorage.getItem(goalKey)??'';}catch{return '';}});
  useEffect(()=>{
    if (!profile.own) return;
    let live=true;
    Promise.all([call<Pair|null>('pair/status'),call<Token[]>('tokens'),call<{id:string}[]>('oauth/connections')]).then(([data,keys,connections])=>{
      if(!live)return; setPair(data);setPermissions(data?.permissions??[]);setTokens(keys);setConnections(connections);
    }).catch(problem=>{if(live)setError(errorText(problem));});
    return ()=>{live=false;};
  },[profile.id,profile.own,pairRead]);
  async function run(action:()=>Promise<void>, done = '') {
    setBusy(true);setError('');setMessage('');
    try { await action(); if(done)setMessage(done); }
    catch(problem){ setError(problem instanceof Error && !(problem instanceof TypeError) ? problem.message : errorText(problem)); }
    finally { setBusy(false); }
  }
  async function save(form: FormEvent<HTMLFormElement>) {
    form.preventDefault(); const data = new FormData(form.currentTarget);
    await run(async()=>{
      await call('profile/save',{name:data.get('name'),timezone:data.get('timezone'),birth_date:data.get('birth_date')||null});
      refresh();
    },'Профиль обновлён.');
  }
  async function exportData(format:'json'|'csv'|'zip') {
    await run(async()=>{
      const blob = await call<Blob>('export',{profile_id:profile.id,type:type||undefined,format},undefined,true);
      download(blob,'MAKAK-FIT-'+format.toUpperCase()+'.'+format);
    });
  }
  const updatePair = () => {setPairRead(value=>value+1);refresh();};
  function permission(type:Type, which:'read'|'write', checked:boolean) {
    setPermissions(items=>{
      const current = items.find(row=>row.type===type) ?? {type,read:false,write:false};
      const next = which==='read'?{...current,read:checked,write:checked&&current.write}:{...current,read:current.read||checked,write:checked};
      return [...items.filter(row=>row.type!==type),next];
    });
  }
  return <div className="cf-settings stack">
    {error&&<p className="panel cf-alert" role="alert">{error}</p>}
    {message&&<p className="panel cf-status" role="status"><Check size={18}/>{message}</p>}
    {profile.own&&<form className="panel stack" onSubmit={save}>
      <h2>Профиль</h2>
      <div className="cf-controls">
        <label className="field">Имя<input name="name" required maxLength={60} defaultValue={profile.name}/></label>
        <label className="field">Часовой пояс<input name="timezone" required list="fit-zones" defaultValue={profile.timezone}/></label>
        <label className="field">Дата рождения <small>Для ориентира по сну</small><input type="date" name="birth_date" max={new Date().toISOString().slice(0,10)} defaultValue={profile.birth_date??''}/></label>
      </div>
      <datalist id="fit-zones">{[...new Set(['Europe/Minsk',Intl.DateTimeFormat().resolvedOptions().timeZone,'Europe/Paris','Europe/Warsaw','UTC'])].map(zone=><option key={zone} value={zone}/>)}</datalist>
      <button className="btn primary align-start" disabled={busy}>Сохранить профиль</button>
    </form>}
    {profile.own&&<form key={managedProfile?managedProfile.id+':'+String(managedProfile.chat_allowed):'new'} className="panel stack" onSubmit={event=>{
      event.preventDefault();
      const fields=new FormData(event.currentTarget);
      void run(async()=>{
        await call('profile/managed/save',{name:String(fields.get('name')??''),timezone:profile.timezone,
          consent:fields.has('consent'),chat_allowed:fields.has('chat_allowed')});
        refresh();
      },'Второй дневник сохранён. Переключиться можно вверху страницы.');
    }}>
      <h2>Второй дневник без аккаунта</h2>
      <p className="muted">У него будут отдельные записи и графики. Дневник доступен только из этого аккаунта, без отдельной регистрации.</p>
      <label className="field">Имя второго профиля<input name="name" required maxLength={60} defaultValue={managedProfile?.name??''} placeholder="Имя"/></label>
      <label className="field cf-check"><input name="consent" type="checkbox" required/> Человек согласен на ведение этого дневника.</label>
      <label className="field cf-check"><input name="chat_allowed" type="checkbox" defaultChecked={managedProfile?.chat_allowed===true}/> Разрешить подключённому ChatGPT читать и записывать данные второго дневника.</label>
      <div className="row cf-wrap">
        <button className="btn primary align-start" disabled={busy}>{managedProfile?'Сохранить второй дневник':'Добавить второй дневник'}</button>
        {managedProfile?.chat_allowed&&<button type="button" className="btn" disabled={busy} onClick={()=>void run(async()=>{
          await call('profile/managed/revoke-chat');refresh();
        },'Доступ ChatGPT ко второму дневнику отключён.')}>Отключить доступ ChatGPT</button>}
      </div>
    </form>}
    {profile.own&&<section className="panel stack">
      <h2><Link2 size={20}/> Доступ между отдельными аккаунтами</h2>
      <p className="muted">{pair?.confirmed?'Вы связаны с профилем «'+pair.partner_name+'». Выберите, какие свои данные ему открыть.':'Свяжите два отдельных аккаунта приглашением. После подтверждения каждый владелец назначает права на свои категории.'}</p>
      {!pair?.confirmed&&<>
        <div className="row cf-wrap">
          <button type="button" className="btn" disabled={busy} onClick={()=>void run(async()=>{setInvitation((await call<{token:string}>('pair/invite')).token);updatePair();})}>Создать приглашение</button>
          <button type="button" className="btn" disabled={busy} onClick={updatePair}>Обновить статус</button>
        </div>
        {invitation&&<label className="field">Код приглашения на 30 минут<input readOnly value={invitation} onFocus={event=>event.currentTarget.select()}/></label>}
        {pair?.issuer&&pair.recipient&&<button type="button" className="btn primary align-start" disabled={busy} onClick={()=>void run(async()=>{await call('pair/confirm',{pair:pair.pair_id,expected_recipient:pair.recipient});setInvitation('');updatePair();},'Профили связаны.')}>Подтвердить связь с {pair.partner_name}</button>}
        <form className="row cf-wrap" onSubmit={event=>{event.preventDefault();void run(async()=>{await call('pair/claim',{token:code.trim()});setCode('');updatePair();},'Приглашение принято. Владелец приглашения должен подтвердить связь.');}}>
          <label className="field">Код другого профиля<input required pattern="[a-f0-9]{64}" value={code} onChange={event=>setCode(event.target.value)} autoComplete="off"/></label>
          <button className="btn" disabled={busy}>Принять</button>
        </form>
      </>}
      {pair?.confirmed&&<>
        <table className="cf-permissions"><thead><tr><th>Категория</th><th>Чтение</th><th>Редактирование</th></tr></thead><tbody>
          {(Object.keys(labels) as Type[]).map(type=>{
            const grant=permissions.find(row=>row.type===type);
            return <tr key={type}><th scope="row">{labels[type]}</th><td><input type="checkbox" aria-label={labels[type]+', чтение'} checked={!!grant?.read} onChange={event=>permission(type,'read',event.target.checked)}/></td><td><input type="checkbox" aria-label={labels[type]+', редактирование'} checked={!!grant?.write} onChange={event=>permission(type,'write',event.target.checked)}/></td></tr>;
          })}
        </tbody></table>
        <small>Удаление и восстановление доступны владельцу записи.</small>
        <button type="button" className="btn primary align-start" disabled={busy} onClick={()=>void run(async()=>{await call('pair/grants',{permissions});updatePair();},'Права обновлены.')}>Сохранить права</button>
      </>}
      {pair&&<button type="button" className="btn align-start" disabled={busy} onClick={()=>{if(window.confirm('Отозвать взаимный доступ к профилям?'))void run(async()=>{await call('pair/end',{pair:pair.pair_id});setInvitation('');updatePair();},'Доступ отозван.');}}>Разорвать связь</button>}
    </section>}
    {profile.own&&<section className="panel stack">
      <h2><KeyRound size={20}/> Подключение ChatGPT</h2>
      <p className="muted">{connections.length ? 'Подключение ChatGPT активно.' : 'ChatGPT запрашивает доступ при первом вызове плагина.'}</p>
      {connections.length>0&&<button type="button" className="btn align-start" disabled={busy} onClick={()=>void run(async()=>{await call('oauth/disconnect');setConnections([]);},'Доступ ChatGPT отозван.')}>Отключить ChatGPT</button>}
      <p className="muted">Ключ для MCP-клиентов действует 30 дней. Права ключа ограничены доступом вашего аккаунта. Скопируйте его при создании.</p>
      <form className="cf-controls" onSubmit={event=>{event.preventDefault();void run(async()=>{setSecret((await call<{token:string}>('tokens/create',{label:keyName,can_write:write})).token);setPairRead(value=>value+1);},'Ключ создан.');}}>
        <label className="field">Название ключа<input required maxLength={60} value={keyName} onChange={event=>setKeyName(event.target.value)}/></label>
        <label className="field cf-check"><input type="checkbox" checked={write} onChange={event=>setWrite(event.target.checked)}/> Разрешить запись</label>
        <button className="btn" disabled={busy}>Создать ключ</button>
      </form>
      {secret&&<div className="row cf-wrap"><label className="field cf-secret">Новый ключ<input readOnly value={secret} onFocus={event=>event.currentTarget.select()}/></label><button className="btn" onClick={()=>void run(async()=>{await navigator.clipboard.writeText(secret);},'Ключ скопирован.')}><Copy size={16}/>Копировать</button><button className="btn" onClick={()=>setSecret('')}>Скрыть</button></div>}
      {tokens.map(token=><div className="row between cf-wrap" key={token.id}><span>{token.label} · {token.can_write?'чтение и запись':'чтение'} · до {new Date(token.expires_at).toLocaleDateString('ru')}</span>
        <button className="btn" disabled={busy} onClick={()=>void run(async()=>{await call('tokens/revoke',{token_id:token.id});setSecret('');setPairRead(value=>value+1);},'Ключ отозван.')}>Отозвать</button></div>)}
      <div className="row cf-wrap"><a className="btn" href={apiUrl+'/openapi.json'} target="_blank" rel="noreferrer">OpenAPI</a><a className="btn" href="https://github.com/makakaplay/MAKAK-FIT/blob/main/docs/HEALTH_INTEGRATION.md" target="_blank" rel="noreferrer">Инструкция</a></div>
    </section>}
    <section className="panel stack">
      <h2><Download size={20}/> Экспорт и импорт</h2>
      <div className="row cf-wrap">
        <label className="field">Категория<select value={type} onChange={event=>setType(event.target.value as Type|'')}><option value="">Все доступные записи</option>{Object.entries(labels).filter(([key])=>profile.read.includes(key)).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        {(['json','csv','zip'] as const).map(format=><button key={format} type="button" className="btn" disabled={busy} onClick={()=>void exportData(format)}>{format.toUpperCase()}</button>)}
      </div>
      {profile.own&&<>
        <label className="field">Файл записей<input type="file" accept=".json,.zip,application/json,application/zip" onChange={event=>{setFile(event.target.files?.[0]??null);setPending(null);}}/></label>
        <div className="row cf-wrap">
          <button className="btn" disabled={!file||busy} onClick={()=>void run(async()=>{setProgress('');setPending({records:await fromFile(file!,profile.id),skipped:0,label:file!.name});})}>Проверить файл</button>
          <button className="btn" disabled={busy} onClick={()=>void run(async()=>{setProgress('');setPending({...await browserRecords(profile.id),label:'История в этом браузере'});})}>Найти старые записи в браузере</button>
        </div>
        {pending&&<div className="panel stack"><p>{pending.label} · записей к проверке {pending.records.length}{pending.skipped?' · пропущено при преобразовании '+pending.skipped:''}</p>
          <p>Профиль назначения — <strong>{profile.name}</strong>. При повторном импорте точные совпадения сохраняются в одном экземпляре.</p>
          <button className="btn primary align-start" disabled={busy||!pending.records.length} onClick={()=>void run(async()=>{
            await upload(pending.records,(done,total)=>setProgress(done+' / '+total));setPending(null);refresh();
          },'Импорт завершён.')}><Upload size={15}/>Импортировать</button>
        </div>}
        {progress&&<p role="status">Обработано {progress}</p>}
      </>}
    </section>
    {profile.own&&<form className="panel stack" onSubmit={event=>{event.preventDefault();void run(async()=>{localStorage.setItem(goalKey,goal.trim());},'Цель сохранена на этом устройстве.');}}>
      <h2>Личная цель</h2><label className="field">Моя цель<textarea value={goal} onChange={event=>setGoal(event.target.value)} maxLength={240} rows={2}/></label>
      <button type="submit" className="btn align-start" disabled={busy}>Сохранить цель</button>
    </form>}
    <section className="panel stack"><h2>Оформление</h2>
      <div className="theme-grid">{themes.map(([id,label,color])=><button type="button" className={'theme-option'+(settings.theme===id?' selected':'')} aria-pressed={settings.theme===id} key={id} onClick={()=>changeTheme({theme:id,autoTheme:false})}>
        <span className="theme-swatch" style={{background:id==='Arctic'?'#EEF5FF':id==='AMOLED'?'#000':'#141821'}}><i style={{background:id==='Custom'?customPalette(settings.customAccent??color).accent:color}}/></span>
        <span>{label}</span>
      </button>)}</div>
      <label className="field cf-labeled-control">Пользовательский акцент<input aria-label="Пользовательский акцент" type="color" value={settings.customAccent??'#C4B5FD'} onChange={event=>changeTheme({theme:'Custom',customAccent:event.target.value,autoTheme:false})}/></label>
      <label className="field cf-check"><input type="checkbox" checked={settings.animation!==false} onChange={event=>changeTheme({animation:event.target.checked})}/> Анимации</label>
    </section>
    {profile.own&&<a href="?local=1#home" className="btn align-start">Локальный дневник</a>}
    <button className="btn align-start" onClick={exit}>Выйти из аккаунта</button>
  </div>;
}

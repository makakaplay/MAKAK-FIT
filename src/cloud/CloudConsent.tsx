import { useEffect, useState } from 'react';
import { Brand } from '../profile';
import { call, errorText } from './client';

export function CloudConsent({id,account,exit}:{id:string;account:string;exit:()=>void}) {
  const [rights,setRights]=useState<{can_write:boolean}|null>();
  const [allowEdits,setAllowEdits]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    void call<{can_write:boolean}|null>('oauth/request',{request_id:id},controller.signal).then(result=>{
      if(!controller.signal.aborted)setRights(result);
    }).catch(problem=>{if(!controller.signal.aborted)setError(errorText(problem));});
    return ()=>controller.abort();
  },[id]);
  async function answer(approve:boolean) {
    setBusy(true);setError('');
    try {
      const result=await call<{redirect_to:string}|null>('oauth/decision',{request_id:id,approve,allow_edits:approve&&allowEdits});
      if(!result) {setRights(null);return;}
      const callback=new URL(result.redirect_to);
      const allowedPaths=new Set(['/connector_platform_oauth_redirect','/connector/oauth/ATVI7KWovzws']);
      if(callback.origin!=='https://chatgpt.com'||!allowedPaths.has(callback.pathname)||callback.username||callback.password)
        throw Error('Invalid callback');
      location.assign(callback.href);
    } catch(problem) {setError(errorText(problem));}
    finally {setBusy(false);}
  }
  return <main className="cf-login">
    <article className="panel cf-login-card stack">
      <Brand/>
      <h1>Подключение ChatGPT</h1>
      {error&&<p role="alert" className="cf-alert">{error}</p>}
      {rights===undefined&&!error&&<p role="status">Проверяем запрос подключения…</p>}
      {rights===null&&<p>Запрос истёк или уже использован. Запустите подключение в ChatGPT заново.</p>}
      {rights&&<>
        <p>ChatGPT запрашивает доступ к записям профиля <strong>{account}</strong>{rights.can_write?' для чтения и добавления записей.':' для чтения.'}</p>
        {rights.can_write&&<label className="field cf-check"><input type="checkbox" checked={allowEdits} disabled={busy}
          onChange={event=>setAllowEdits(event.target.checked)}/> Разрешить редактирование и перенос записей в корзину после подтверждения</label>}
        <p>Отключить ChatGPT можно в настройках MAKAK FIT.</p>
        <button className="btn primary" disabled={busy} onClick={()=>void answer(true)}>Разрешить доступ</button>
        <button className="btn" disabled={busy} onClick={()=>void answer(false)}>Отклонить</button>
      </>}
      <button className="btn" disabled={busy} onClick={exit}>Выйти из аккаунта</button>
      <a href="./#profile">В профиль</a>
    </article>
  </main>;
}

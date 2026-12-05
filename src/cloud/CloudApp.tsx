import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { BarChart3, Dumbbell, HeartPulse, History, House, RefreshCw, ShieldCheck, UserRound } from 'lucide-react';
import { art, Brand, useSettings, useTheme } from '../profile';
import { RouteBoundary } from '../RouteBoundary';
import type { Saved } from '../../supabase/functions/health/schema';
import { APP_VERSION } from '../version';
import { ApiError, call, errorText, isSignedIn, recoverEmailSession, signIn, signOut, type CloudProfile } from './client';
import { Records, Empty } from './CloudRecords';
import { General, Health, Overview, Training, type Report } from './CloudAnalytics';
import { formatRange, getRange, labels, periods, stampLabel, type Period, type Range } from './presentation';
import { QuickEntry } from './QuickEntry';
import { CloudConsent } from './CloudConsent';
import './cloud.css';

const CloudSettings = lazy(()=>import('./CloudSettings').then(module=>({default:module.CloudSettings})));
const tabs = [
  {id:'home',label:'Обзор',icon:House}, {id:'workouts',label:'Тренировки',icon:Dumbbell},
  {id:'health',label:'Здоровье',icon:HeartPulse}, {id:'analytics',label:'Аналитика',icon:BarChart3},
  {id:'profile',label:'Профиль',icon:UserRound},
] as const;
const health = [
  ['nutrition','Питание'],['body','Параметры тела'],['sleep','Сон'],['water','Вода'],['recovery','Восстановление'],
] as const;
type Page = typeof tabs[number]['id'] | typeof health[number][0] | 'history';
const pageIds = new Set<string>([...tabs.map(row=>row.id),...health.map(row=>row[0]),'history']);
const route = (): Page => {
  const page=location.hash.slice(1).split('?')[0];
  return pageIds.has(page)?page as Page:'home';
};
const categories: Partial<Record<Page,Saved['type'][]>> = {workouts:['workout'],nutrition:['meal'],body:['body_weight','measurement'],sleep:['sleep'],water:['water'],recovery:['recovery','activity']};
type HistoryResult = {records:Saved[];next:{before:string;before_id:string}|null};

function Auth({signed}:{signed:()=>void}) {
  const [signup,setSignup]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data=new FormData(event.currentTarget);
    setBusy(true);setError('');setMessage('');
    try {
      if(await signIn(String(data.get('email')),String(data.get('password')),signup))signed();
      else setMessage('Проверьте письмо для подтверждения адреса, затем войдите.');
    } catch(problem) {setError(errorText(problem));}
    finally{setBusy(false);}
  }
  return <main className="cf-login">
    <article className="panel cf-login-card stack">
      <Brand/>
      <header><h1>{signup?'Создать профиль':'Войти в MAKAK FIT'}</h1><p className="muted">Тренировки, сон и самочувствие в одном дневнике.</p></header>
      <form className="stack" onSubmit={submit}>
        <label className="field">Электронная почта<input type="email" name="email" autoComplete="email" inputMode="email" required/></label>
        <label className="field">Пароль<input type="password" name="password" autoComplete={signup?'new-password':'current-password'} required minLength={signup?10:1} maxLength={100}/></label>
        {message&&<p role="status">{message}</p>}
        {error&&<p role="alert" className="cf-alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy?'Подождите…':signup?'Зарегистрироваться':'Войти'}</button>
      </form>
      <button className="btn" type="button" disabled={busy} onClick={()=>{setSignup(!signup);setError('');setMessage('');}}>{signup?'Уже есть аккаунт':'Создать аккаунт'}</button>
      <p className="cf-private"><ShieldCheck size={16}/> Доступ к истории привязан к аккаунту.</p>
    </article>
    <img className="cf-login-art" src={art('emblem')} alt=""/>
  </main>;
}

function Navigation({items= tabs,active,label,className}:{items?:typeof tabs;active:string;label:string;className:string}) {
  return <nav className={className} aria-label={label}>{items.map(({id,label,icon:Icon})=><a key={id} href={'#'+id} className={'nav-link'+(id===active?' current':'')} aria-current={id===active?'page':undefined}><Icon size={20}/><span>{label}</span></a>)}</nav>;
}
function FitContent({page,profile,rev,refresh,exit,signedOut}:{page:Page;profile:CloudProfile;rev:number;refresh:()=>void;exit:()=>void;signedOut:()=>void}) {
  const settings=useSettings();
  const [period,setPeriod]=useState<Period>('week');
  const [custom,setCustom]=useState<Range>({});
  const [compare,setCompare]=useState(false);
  const [compareRange,setCompareRange]=useState<Range>({});
  const [category,setCategory]=useState<Saved['type']|''>('');
  const [query,setQuery]=useState('');
  const [search,setSearch]=useState('');
  const [deleted,setDeleted]=useState(false);
  const [report,setReport]=useState<{key:string;data:Report}>();
  const [comparison,setComparison]=useState<Report|null>(null);
  const [history,setHistory]=useState<{key:string;rows:Saved[];next:HistoryResult['next']}>();
  const [sync,setSync]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const req=useRef<AbortController|null>(null);
  const isHealth=page==='health'||health.some(([id])=>id===page);
  const section=page==='health'?'nutrition':page;
  const {from,to}=getRange(period,custom,profile.timezone);
  const key=[page,profile.id,from,to,category,search,deleted].join('|');
  const compareFrom=compareRange.from, compareTo=compareRange.to;
  const useReport=page!=='profile'&&page!=='history';
  const needHistory=page==='history'||!!categories[section];
  const types=page==='history'&&category?[category]:categories[section];
  const config=useRef({key,types});
  config.current={key,types};
  useEffect(()=>{
    if(page==='profile')return;
    if(from&&to&&from>to)return;
    const controller=new AbortController();
    req.current=controller;
    const oldKey=config.current.key;
    const filter={profile_id:profile.id,from,to};
    setError('');setBusy(true);
    async function read() {
      try {
        const [stats,data,related]=await Promise.all([
          useReport?call<Report>('analytics',filter,controller.signal):Promise.resolve(null),
          needHistory?Promise.all((config.current.types??[undefined]).map(type=>call<HistoryResult>('history',{...filter,type,q:search||undefined,deleted,limit:40},controller.signal))):Promise.resolve([]),
          page==='analytics'&&compare&&compareFrom&&compareTo&&compareFrom<=compareTo?call<Report>('analytics',{profile_id:profile.id,from:compareFrom,to:compareTo},controller.signal):Promise.resolve(null),
        ]);
        if(controller.signal.aborted)return;
        if(stats)setReport({key:oldKey,data:stats});
        if(needHistory)setHistory({key:oldKey,rows:data.flatMap(row=>row.records).sort((a,b)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at)),next:data.length===1?data[0]?.next??null:null});
        setComparison(related);setSync(stats?.synced_at??new Date().toISOString());
      } catch(problem){
        if(controller.signal.aborted)return;
        if(problem instanceof ApiError&&problem.status===401&&!isSignedIn())signedOut();
        else setError(errorText(problem));
      } finally {if(!controller.signal.aborted)setBusy(false);}
    }
    void read();
    return ()=>controller.abort();
  },[page,profile.id,from,to,category,search,deleted,compare,compareFrom,compareTo,useReport,needHistory,rev,signedOut]);
  async function more() {
    const current=history;
    if(!current?.next||busy)return;
    const controller=req.current;
    setBusy(true);setError('');
    try {
      const result=await call<HistoryResult>('history',{profile_id:profile.id,from,to,type:config.current.types?.[0],q:search||undefined,deleted,...current.next,limit:40},controller?.signal);
      if(controller?.signal.aborted||current.key!==config.current.key)return;
      setHistory({key:current.key,rows:[...new Map([...current.rows,...result.records].map(row=>[row.id,row])).values()],next:result.next});
    } catch(problem){if(!controller?.signal.aborted)setError(errorText(problem));}
    finally{if(!controller?.signal.aborted)setBusy(false);}
  }
  const visibleReport=report?.key===key?report.data:null;
  const visibleHistory=history?.key===key?history:null;
  const periodLabel=formatRange({from,to});
  const listSection=visibleHistory&&<section className="panel stack">
    <h2>{page==='workouts'?'Записанные тренировки':page==='history'&&deleted?'Корзина':'Записи'}</h2>
    <Records key={page+':'+deleted} profile={profile} rows={visibleHistory.rows} changed={refresh} onMore={visibleHistory.next&&!busy?()=>void more():undefined} editable/>
  </section>;
  const title=page==='home'?'Обзор здоровья':page==='workouts'?'Тренировки':page==='analytics'?'Общая аналитика':page==='history'?'История записей':page==='profile'?'Профиль и настройки':health.find(([id])=>id===section)?.[1];
  return <main id="fit-panel" tabIndex={-1} className="app-content cf-content">
    <header className="cf-heading">
      <div><h1>{title}</h1><p>{profile.name} <span>·</span> {profile.own?'Мой профиль':'Доступ по приглашению'}</p></div>
      {page!=='profile'&&<div className="row cf-wrap">
        {sync&&<span className="cf-sync"><span className="signal"/> {stampLabel(sync,profile.timezone)}</span>}
        <button className="btn cf-sync-btn" aria-label="Обновить записи" disabled={busy} onClick={refresh}><RefreshCw size={17}/></button>
      </div>}
    </header>
    {(page==='home'||page==='history'&&!deleted)&&<QuickEntry key={profile.id} profile={profile} refresh={refresh}/>}
    {page==='profile'?<Suspense fallback={<div className="panel" role="status">Загрузка настроек…</div>}><CloudSettings key={profile.id} profile={profile} settings={settings} refresh={refresh} exit={exit}/></Suspense>:<>
      {isHealth&&<nav aria-label="Разделы здоровья" className="cf-sections">{health.map(([id,label])=><a key={id} href={'#'+id} aria-current={section===id?'page':undefined}>{label}</a>)}</nav>}
      <div className="panel cf-period">
        <label className="field">Период<select aria-describedby="fit-period-dates" value={period} onChange={event=>setPeriod(event.target.value as Period)}>{periods.map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>
        <small id="fit-period-dates" className="cf-period-dates">{periodLabel}</small>
        {period==='today'&&<button type="button" className="btn" onClick={()=>setPeriod('week')}>Последние 7 дней</button>}
        {period==='custom'&&<><label className="field">С даты<input type="date" value={custom.from??''} onChange={event=>setCustom({...custom,from:event.target.value||undefined})}/></label>
          <label className="field">По дату<input type="date" value={custom.to??''} onChange={event=>setCustom({...custom,to:event.target.value||undefined})}/></label></>}
        {page==='analytics'&&<label className="field cf-check"><input type="checkbox" checked={compare} onChange={event=>setCompare(event.target.checked)}/> Сравнить периоды</label>}
        {compare&&page==='analytics'&&<>
          <label className="field">Сравнить с<input type="date" value={compareFrom??''} onChange={event=>setCompareRange({...compareRange,from:event.target.value||undefined})}/></label>
          <label className="field">По дату<input type="date" value={compareTo??''} onChange={event=>setCompareRange({...compareRange,to:event.target.value||undefined})}/></label>
        </>}
      </div>
      {from&&to&&from>to&&<p className="cf-alert" role="alert">Начальная дата позже конечной.</p>}
      {compare&&compareFrom&&compareTo&&compareFrom>compareTo&&page==='analytics'&&<p className="cf-alert" role="alert">Проверьте даты сравнения.</p>}
      {page==='history'&&<form className="panel cf-period" onSubmit={event=>{event.preventDefault();setSearch(query.trim());}}>
        <label className="field">Категория<select value={category} onChange={event=>setCategory(event.target.value as Saved['type']|'')}><option value="">Все</option>{Object.entries(labels).filter(([type])=>profile.read.includes(type)).map(([type,label])=><option key={type} value={type}>{label}</option>)}</select></label>
        <label className="field">Поиск<input type="search" value={query} maxLength={200} onChange={event=>{setQuery(event.target.value);if(!event.target.value)setSearch('');}}/></label><button className="btn">Найти</button>
        {profile.own&&<label className="field cf-check"><input type="checkbox" checked={deleted} onChange={event=>setDeleted(event.target.checked)}/> Корзина</label>}
      </form>}
      {error&&<div className="panel row between cf-wrap" role="alert"><span>{error}</span><button className="btn" onClick={refresh}>Повторить</button></div>}
      {busy&&!visibleReport&&!visibleHistory&&<p className="panel cf-status" role="status">Загрузка записей…</p>}
      {page==='workouts'&&listSection}
      {visibleReport&&(
        page==='home'?<Overview report={visibleReport} profile={profile} changed={refresh} periodLabel={periodLabel}/>:
        page==='workouts'?<Training report={visibleReport}/>:
        page==='analytics'?<General report={visibleReport} comparison={compare?comparison:null}/>:
        isHealth?<Health report={visibleReport} section={section}/>:null)}
      {page!=='workouts'&&listSection}
    </>}
  </main>;
}
export function CloudApp({applyUpdate}:{applyUpdate:(()=>void)|null}) {
  const [signed,setSigned]=useState(isSignedIn);
  const [page,setPage]=useState(route);
  const [profiles,setProfiles]=useState<CloudProfile[]>([]);
  const [active,setActive]=useState('');
  const [rev,setRev]=useState(0);
  const [error,setError]=useState('');
  const [online,setOnline]=useState(navigator.onLine);
  const settings=useSettings();
  useTheme(settings);
  const refresh=useCallback(()=>setRev(value=>value+1),[]);
  const expired=useCallback(()=>{setSigned(false);setProfiles([]);setActive('');},[]);
  const exit=useCallback(()=>{void signOut();expired();},[expired]);
  useEffect(()=>{
    recoverEmailSession();
    const changed=()=>{setPage(route());window.scrollTo(0,0);};
    const network=()=>{setOnline(navigator.onLine);if(navigator.onLine)refresh();};
    const visible=()=>{if(document.visibilityState==='visible'&&navigator.onLine)refresh();};
    window.addEventListener('hashchange',changed);
    window.addEventListener('online',network);window.addEventListener('offline',network);
    document.addEventListener('visibilitychange',visible);
    const timer=window.setInterval(visible,60_000);
    return ()=>{window.removeEventListener('hashchange',changed);window.removeEventListener('online',network);window.removeEventListener('offline',network);document.removeEventListener('visibilitychange',visible);window.clearInterval(timer);};
  },[refresh]);
  useEffect(()=>{
    if(!signed)return;
    const ctrl=new AbortController();
    call<CloudProfile[]>('profiles/list',{},ctrl.signal).then(result=>{
      if(ctrl.signal.aborted)return;setProfiles(result);setError('');
    }).catch(problem=>{
      if(ctrl.signal.aborted)return;
      if(problem instanceof ApiError&&problem.status===401&&!isSignedIn())expired();
      else {setError(errorText(problem));if(problem instanceof ApiError&&(problem.status===403||problem.status===401))setProfiles([]);}
    });
    return ()=>ctrl.abort();
  },[signed,rev,expired]);
  if(!signed)return <Auth signed={()=>{setSigned(true);refresh();}}/>;
  const mine=profiles.find(row=>row.own);
  const authorization=new URLSearchParams(location.search).get('authorize');
  if(authorization&&mine)return <CloudConsent id={authorization} account={mine.name} exit={exit}/>;
  const profile=profiles.find(row=>row.id===active)??mine;
  const activeTab=health.some(([id])=>id===page)?'health':page;
  return <div className="app-shell cf-app">
    <aside className="sidebar cf-sidebar"><a href="#home" aria-label="MAKAK FIT"><Brand/></a>
      <Navigation active={activeTab} className="side-nav" label="Разделы"/>
      <a className={'nav-link'+(page==='history'?' current':'')} href="#history" aria-current={page==='history'?'page':undefined}><History size={19}/> История записей</a>
      <div className="side-footer"><span className="signal"/> MAKAK FIT {APP_VERSION}</div>
    </aside>
    <div className="workspace">
      <header className="topbar cf-topbar">
        <a href="#home" className="cf-mobile-brand"><Brand/></a>
        <a href="#history" className="cf-history-top btn"><History size={17}/><span>История</span></a>
        <div className="row cf-wrap cf-profile-control">
          {profile&&<label className="field"><span className="cf-sr">Активный профиль</span><select aria-label="Активный профиль" value={profile.id} onChange={event=>setActive(event.target.value)}>{profiles.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
          <a className="top-avatar" href="#profile" aria-label="Настройки профиля"><img alt="" src={art('emblem')}/></a>
        </div>
      </header>
      {(!online||error||applyUpdate)&&<div className="cf-banner row cf-wrap" role="status">
        {!online&&<span>Соединение потеряно. При подключении записи обновятся.</span>}
        {error&&<><span>{error}</span><button className="btn" onClick={refresh}>Повторить</button></>}
        {applyUpdate&&<button className="btn" onClick={()=>{if(!document.querySelector('.cf-editor')||window.confirm('Перезагрузить приложение? Несохранённые поля будут закрыты.'))applyUpdate();}}>Обновить приложение</button>}
      </div>}
      {profile?<RouteBoundary resetKey={profile.id+page} home={()=>{location.hash='home';}}><FitContent page={page} profile={profile} key={profile.id+':'+(page==='history'?'history':'overview')} rev={rev} refresh={refresh} exit={exit} signedOut={expired}/></RouteBoundary>
      :<div className="app-content">{error?<><Empty>Профили недоступны.</Empty><button className="btn" onClick={exit}>Выйти</button></>:<p role="status">Загрузка профилей…</p>}</div>}
    </div>
    <Navigation active={activeTab} className="bottom-nav cf-bottom" label="Быстрая навигация"/>
  </div>;
}

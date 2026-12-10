import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { BarChart3, CalendarDays, Droplet, Dumbbell, HeartPulse, History, House, Moon, Plus, RefreshCw, Scale, Settings, ShieldCheck, UserRound, Utensils } from 'lucide-react';
import { art, Brand, defaultSettings, useTheme, type Settings as ProfileSettings } from '../profile';
import { RouteBoundary } from '../RouteBoundary';
import type { Saved } from '../../supabase/functions/health/schema';
import { dayIn, shiftDay } from '../../supabase/functions/health/analytics';
import { APP_VERSION } from '../version';
import { ApiError, call, errorText, isSignedIn, recoverEmailSession, signIn, signOut, type CloudProfile } from './client';
import { Records, Empty } from './CloudRecords';
import type { Report } from './CloudAnalytics';
import type { Cursor, HistoryResult } from './CloudCalendar';
import { formatRange, getRange, labels, periods, stampLabel, type Period, type Range } from './presentation';
import { ProfileRail } from './ProfileRail';
import { CloudConsent } from './CloudConsent';
import { profilePreferences, savePreferences } from './preferences';
import './cloud.css';

const DuoRoute = lazy(()=>import('./DuoRoute'));
const CloudSettings = lazy(()=>import('./CloudSettings').then(module=>({default:module.CloudSettings})));
const Overview = lazy(()=>import('./CloudAnalytics').then(module=>({default:module.Overview})));
const Health = lazy(()=>import('./CloudAnalytics').then(module=>({default:module.Health})));
const General = lazy(()=>import('./CloudAnalytics').then(module=>({default:module.General})));
const Training = lazy(()=>import('./CloudTraining').then(module=>({default:module.Training})));
const WorkoutDetail = lazy(()=>import('./CloudTraining').then(module=>({default:module.WorkoutDetail})));
const CloudCalendar = lazy(()=>import('./CloudCalendar').then(module=>({default:module.CloudCalendar})));
const QuickEntry = lazy(()=>import('./QuickEntry').then(module=>({default:module.QuickEntry})));
const ProgressPhotos = lazy(()=>import('./ProgressPhotos').then(module=>({default:module.ProgressPhotos})));

const mobile = [
  {id:'home',label:'Главная',icon:House}, {id:'workouts',label:'Тренировки',icon:Dumbbell},
  {id:'nutrition',label:'Питание',icon:Utensils}, {id:'analytics',label:'Аналитика',icon:BarChart3},
  {id:'profile',label:'Профиль',icon:UserRound},
] as const;
const desktop = [
  ...mobile.slice(0,3),
  {id:'body',label:'Тело',icon:Scale}, {id:'recovery',label:'Восстановление',icon:HeartPulse},
  {id:'analytics',label:'Аналитика',icon:BarChart3}, {id:'calendar',label:'Календарь',icon:CalendarDays},
  {id:'history',label:'История записей',icon:History}, {id:'profile',label:'Настройки',icon:Settings},
] as const;
const health = [
  ['nutrition','Питание',Utensils],['body','Тело',Scale],['recovery','Восстановление',HeartPulse],['sleep','Сон',Moon],['water','Вода',Droplet],
] as const;
type Page = typeof desktop[number]['id'] | typeof health[number][0] | 'workout' | 'exercise' | 'compare';
const pageIds = new Set<string>([...desktop.map(row=>row.id),...health.map(row=>row[0]),'workout','exercise','health','settings','compare']);
const titles:Record<Page,string> = {compare:'Сравнение профилей',home:'Главная',workouts:'Тренировочный центр',exercise:'Аналитика упражнения',workout:'Тренировка',nutrition:'Питание',body:'Параметры тела',
  recovery:'Восстановление',sleep:'Сон',water:'Вода',analytics:'Расширенная аналитика',calendar:'Календарь',history:'История записей',profile:'Профиль и настройки'};
function route(hash: string): Page {
  const value=hash.slice(1).split('?')[0];
  return value==='health'?'recovery':value==='settings'?'profile':pageIds.has(value)?value as Page:'home';
}
const categories:Partial<Record<Page,Saved['type'][]>>={workouts:['workout'],nutrition:['meal'],body:['body_weight','measurement'],sleep:['sleep'],water:['water'],recovery:['recovery','activity']};
const descending=(a:Saved,b:Saved)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at)||b.id.localeCompare(a.id);
type HistoryPage = HistoryResult & { type?: Saved['type'] };

function Skeleton({label='Загрузка данных'}:{label?:string}) {
  return <div className="cf-skeleton-grid" role="status"><span className="cf-sr">{label}</span><div className="cf-skeleton"/><div className="cf-skeleton"/><div className="cf-skeleton"/></div>;
}

function Auth({signed}:{signed:()=>void}) {
  const [signup,setSignup]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    const data=new FormData(event.currentTarget);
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
      <header><h1>{signup?'Создать профиль':'Войти в MAKAK FIT'}</h1><p className="muted">Персональная аналитика тренировок, питания и восстановления.</p></header>
      <form className="stack" onSubmit={submit}>
        <label className="field">Электронная почта<input type="email" name="email" autoComplete="email" inputMode="email" required/></label>
        <label className="field">Пароль<input type="password" name="password" autoComplete={signup?'new-password':'current-password'} required minLength={signup?10:1} maxLength={100}/></label>
        {message&&<p role="status">{message}</p>}
        {error&&<p role="alert" className="cf-alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy?'Подождите…':signup?'Зарегистрироваться':'Войти'}</button>
      </form>
      <button className="btn" type="button" disabled={busy} onClick={()=>{setSignup(!signup);setError('');setMessage('');}}>{signup?'Уже есть аккаунт':'Создать аккаунт'}</button>
      <p className="cf-private"><ShieldCheck size={16}/> Доступ к истории привязан к аккаунту.</p>
      {!new URLSearchParams(location.search).has('authorize')&&<a href="?local=1#home">Открыть локальный дневник</a>}
    </article>
    <img className="cf-login-art" src={art('emblem')} alt=""/>
  </main>;
}

function Navigation({items,active,label,className}:{items:readonly {id:string;label:string;icon:typeof House}[];active:string;label:string;className:string}) {
  return <nav className={className} aria-label={label}>{items.map(({id,label,icon:Icon})=><a key={id} href={'#'+id} className={'nav-link'+(id===active?' current':'')} aria-current={id===active?'page':undefined}><Icon size={20}/><span>{label}</span></a>)}</nav>;
}

function FitContent({page,params,profile,managedProfile,direction,rev,refresh,exit,signedOut,settings,onPreferences}:{page:Page;params:URLSearchParams;profile:CloudProfile;managedProfile?:CloudProfile;direction:number;rev:number;
  refresh:()=>void;exit:()=>void;signedOut:()=>void;settings:ProfileSettings;onPreferences:(patch:Partial<ProfileSettings>)=>void}) {
  const calendar=page==='calendar';
  const direct=page==='workout';
  const profilePage=page==='profile';
  const isHealth=health.some(([id])=>id===page);
  const supportsReport=!profilePage&&!calendar&&!direct&&page!=='history';
  const today=dayIn(new Date(),profile.timezone);
  const [period,setPeriod]=useState<Period>('week');
  const [custom,setCustom]=useState<Range>({});
  const [compare,setCompare]=useState(false);
  const [compareRange,setCompareRange]=useState<Range>({});
  const [day,setDay]=useState(today);
  const [quick,setQuick]=useState(false);
  const [category,setCategory]=useState<Saved['type']|''>('');
  const [query,setQuery]=useState('');
  const [search,setSearch]=useState('');
  const [deleted,setDeleted]=useState(false);
  const [report,setReport]=useState<{key:string;data:Report}>();
  const [comparison,setComparison]=useState<{key:string;data:Report}>();
  const [detail,setDetail]=useState<{key:string;data:Saved}>();
  const [history,setHistory]=useState<{key:string;pages:HistoryPage[]}>();
  const [daily,setDaily]=useState<{key:string;data:Report;rows:Saved[]}>();
  const [next,setNext]=useState<{key:string;data:Saved|null}>();
  const [weekCount,setWeekCount]=useState<{key:string;count:number}>();
  const [sync,setSync]=useState('');
  const [loading,setLoading]=useState(false);
  const [loadingMore,setLoadingMore]=useState(false);
  const [error,setError]=useState('');
  const [dailyError,setDailyError]=useState('');
  const req=useRef<AbortController|null>(null);
  const {from,to}=getRange(period,custom,profile.timezone);
  const {from:compareFrom,to:compareTo}=compareRange;
  const valid=!from||!to||from<=to;
  const recordId=params.get('id')??'';
  const typed=categories[page]?.filter(type=>profile.read.includes(type)).join(',')??'';
  const key=[page,profile.id,from,to,category,search,deleted,typed,recordId].join('|');
  const dayKey=profile.id+'|'+(page==='home'?today:day)+'|'+page;
  const weekStart=shiftDay(today,-6);
  const needsWeek=page==='home'&&!!((from&&from>weekStart)||(to&&to<today));
  const compDays=from&&to?Math.round((Date.parse(to)-Date.parse(from))/86400000)+1:0;
  const reporting=(page==='home'||page==='workouts'||page==='analytics')&&compDays>0&&compDays<=31;
  const manualCompare=(page==='analytics'||page==='body')&&compare;
  const baselineFrom=manualCompare?compareFrom:reporting&&from?shiftDay(from,-compDays):undefined;
  const baselineTo=manualCompare?compareTo:reporting&&from?shiftDay(from,-1):undefined;
  const compareKey=key+'|'+baselineFrom+'|'+baselineTo;

  useEffect(()=>{
    if(profilePage||calendar||!valid)return;
    const controller=new AbortController();
    req.current=controller;
    setError('');setLoading(true);setLoadingMore(false);
    const filter={profile_id:profile.id,from,to};
    async function read() {
      const tasks:Promise<unknown>[]=[];
      if(supportsReport)tasks.push(call<Report>('analytics',filter,controller.signal).then(data=>{
        if(!controller.signal.aborted){setReport({key,data});setSync(data.synced_at);}
      }));
      if(direct&&recordId)tasks.push(call<Saved>('records/get',{profile_id:profile.id,record_id:recordId},controller.signal).then(data=>{
        if(!controller.signal.aborted)setDetail({key,data});
      }));
      const types = page==='history' ? [category||undefined] : typed ? typed.split(',') as Saved['type'][] : [];
      if(types.length)tasks.push(Promise.all(types.map(type=>call<HistoryResult>('history',{...filter,type,q:page==='history'?search||undefined:undefined,
        deleted:page==='history'&&deleted,limit:40},controller.signal).then(data=>({...data,type})))).then(pages=>{
        if(!controller.signal.aborted){setHistory({key,pages});if(!supportsReport)setSync(new Date().toISOString());}
      }));
      const results=await Promise.allSettled(tasks);
      if(controller.signal.aborted)return;
      const failure=results.find(result=>result.status==='rejected');
      if(failure?.status==='rejected'){
        const problem=failure.reason;
        if(problem instanceof ApiError&&problem.status===401&&!isSignedIn())signedOut();
        else {
          if(problem instanceof ApiError&&problem.status===403){setReport(undefined);setHistory(undefined);setDetail(undefined);}
          setError(errorText(problem));
        }
      }
      setLoading(false);
    }
    void read();
    return ()=>controller.abort();
  },[page,profile.id,key,from,to,category,search,deleted,typed,recordId,supportsReport,profilePage,calendar,direct,valid,rev,signedOut]);

  useEffect(()=>{
    if(!valid||!baselineFrom||!baselineTo||baselineFrom>baselineTo)return;
    const controller=new AbortController();
    call<Report>('analytics',{profile_id:profile.id,from:baselineFrom,to:baselineTo},controller.signal).then(data=>{
      if(!controller.signal.aborted)setComparison({key:compareKey,data});
    }).catch(()=>{if(!controller.signal.aborted)setComparison(undefined);});
    return ()=>controller.abort();
  },[profile.id,rev,valid,baselineFrom,baselineTo,compareKey]);

  useEffect(()=>{
    if(page!=='home'&&page!=='nutrition')return;
    const controller=new AbortController();
    const date=page==='home'?today:day;
    setDailyError('');
    const filter={profile_id:profile.id,from:date,to:date};
    const dayHistory=page==='nutrition'&&profile.read.includes('meal')
      ?call<HistoryResult>('history',{...filter,type:'meal',limit:100},controller.signal):Promise.resolve({records:[]});
    Promise.all([call<Report>('daily',{profile_id:profile.id,date},controller.signal),dayHistory]).then(([data,list])=>{
      if(!controller.signal.aborted)setDaily({key:dayKey,data,rows:list.records});
    }).catch(problem=>{if(!controller.signal.aborted)setDailyError(errorText(problem));});
    return ()=>controller.abort();
  },[page,profile.id,profile.read,dayKey,rev,today,day]);

  useEffect(()=>{
    if(page!=='home'||!profile.read.includes('workout'))return;
    const controller=new AbortController();
    call<HistoryResult>('history',{profile_id:profile.id,type:'workout',from:today,to:shiftDay(today,90),limit:100},controller.signal).then(data=>{
      if(controller.signal.aborted)return;
      const next=data.records.filter(row=>row.type==='workout'&&row.data.status==='open'&&Date.parse(row.recorded_at)>Date.now()).sort((a,b)=>descending(b,a))[0]??null;
      setNext({key:profile.id,data:next});
    }).catch(()=>{if(!controller.signal.aborted)setNext(undefined);});
    return ()=>controller.abort();
  },[page,profile.id,profile.read,today,rev]);

  useEffect(()=>{
    if(!needsWeek)return;
    const controller=new AbortController();
    call<Report>('analytics',{profile_id:profile.id,from:weekStart,to:today},controller.signal).then(result=>{
      if(!controller.signal.aborted)setWeekCount({key:today,count:result.totals.sessions});
    }).catch(()=>{if(!controller.signal.aborted)setWeekCount(undefined);});
    return ()=>controller.abort();
  },[needsWeek,profile.id,rev,today,weekStart]);

  const visibleReport=valid&&report?.key===key?report.data:null;
  const visibleHistory=valid&&history?.key===key?history:null;
  const matchingDay=daily?.key===dayKey?daily:null;
  const visibleDetail=detail?.key===key?detail.data:null;
  const related=comparison?.key===compareKey?comparison.data:null;
  const cursors=visibleHistory?.pages.filter((entry):entry is HistoryPage&{next:Cursor}=>entry.next!==null)??[];
  async function more() {
    if(!visibleHistory||!cursors.length||loadingMore)return;
    const controller=req.current;
    setLoadingMore(true);
    try {
      const pages=await Promise.all(cursors.map(({type,next})=>call<HistoryResult>('history',{profile_id:profile.id,from,to,type,q:page==='history'?search||undefined:undefined,
        deleted:page==='history'&&deleted,limit:40,...next},controller?.signal).then(data=>({...data,type}))));
      if(controller?.signal.aborted)return;
      setHistory(current=>current?.key===key?{key,pages:current.pages.map(entry=>{
        const update=pages.find(candidate=>candidate.type===entry.type);
        return update?{...update,records:[...new Map([...entry.records,...update.records].map(row=>[row.id,row])).values()]}:entry;
      })}:current);
    } catch(problem){if(!controller?.signal.aborted)setError(errorText(problem));}
    finally{if(!controller?.signal.aborted)setLoadingMore(false);}
  }

  return <main id="fit-panel" tabIndex={-1} className={"app-content cf-content"+(page==='home'?' cf-content-home':'')}>
    <header className="cf-heading">
      <div><h1>{titles[page]}</h1>{page!=='home'&&<p>{profile.name} <span>·</span> {profile.own?'Мой профиль':profile.managed?'Отдельный дневник':'Доступ по приглашению'}</p>}</div>
      {!profilePage&&<div className="row cf-wrap">
        {sync&&!calendar&&<span className="cf-sync" title="Последняя успешная синхронизация"><span className="signal"/> {stampLabel(sync,profile.timezone)}</span>}
        <button className="btn cf-sync-btn" aria-label="Обновить записи" disabled={loading} onClick={refresh}><RefreshCw size={17}/></button>
        {(page==='home'||page==='history')&&!deleted&&profile.write.length>0&&<button type="button" className="btn primary" aria-expanded={quick} onClick={()=>setQuick(!quick)}><Plus size={17}/> {page==='home'?'Вручную':'Запись'}</button>}
      </div>}
    </header>
    {profilePage&&<nav aria-label="Разделы здоровья" className="cf-sections">{health.map(([id,label,Icon])=><a key={id} href={'#'+id}><Icon size={16}/>{label}</a>)}</nav>}
    {quick&&(page==='home'||page==='history')&&!deleted&&<QuickEntry key={profile.id} profile={profile} refresh={refresh}/>}
    {profilePage?<CloudSettings key={profile.id} profile={profile} managedProfile={managedProfile} settings={settings} changeTheme={onPreferences} refresh={refresh} exit={exit}/>:
    calendar?<CloudCalendar profile={profile} requested={params.get('date')} rev={rev} refresh={refresh}/>:
    direct?<>{error&&<p className="cf-alert" role="alert">{error}</p>}{visibleDetail?<WorkoutDetail row={visibleDetail} profile={profile} changed={refresh}/>:loading?<Skeleton/>:!recordId?<Empty>Тренировка недоступна.</Empty>:null}</>:<>
      {isHealth&&<nav aria-label="Разделы здоровья" className="cf-sections">{health.map(([id,label,Icon])=><a key={id} href={'#'+id} aria-current={page===id?'page':undefined}><Icon size={16}/>{label}</a>)}</nav>}
      <div className="panel cf-period">
        <label className="field">Период<select aria-describedby="fit-period-dates" value={period} onChange={event=>setPeriod(event.target.value as Period)}>{periods.map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>
        <small id="fit-period-dates" className="cf-period-dates">{formatRange({from,to})}</small>
        {period==='custom'&&<><label className="field">С даты<input type="date" value={custom.from??''} onChange={event=>setCustom({...custom,from:event.target.value||undefined})}/></label>
          <label className="field">По дату<input type="date" value={custom.to??''} onChange={event=>setCustom({...custom,to:event.target.value||undefined})}/></label></>}
        {(page==='analytics'||page==='body')&&<label className="field cf-check"><input type="checkbox" checked={compare} onChange={event=>setCompare(event.target.checked)}/> Сравнить свои даты</label>}
        {manualCompare&&<>
          <label className="field">Сравнить с<input type="date" value={compareFrom??''} onChange={event=>setCompareRange({...compareRange,from:event.target.value||undefined})}/></label>
          <label className="field">По дату сравнения<input type="date" value={compareTo??''} onChange={event=>setCompareRange({...compareRange,to:event.target.value||undefined})}/></label>
        </>}
      </div>
      {!valid&&<p className="cf-alert" role="alert">Начальная дата позже конечной.</p>}
      {manualCompare&&compareFrom&&compareTo&&compareFrom>compareTo&&<p className="cf-alert" role="alert">Проверьте даты сравнения.</p>}
      {page==='analytics'&&<div className="row cf-wrap"><a className="btn cf-duo-link" href="#compare"><BarChart3 size={17}/> Сравнить профили</a></div>}
      {page==='history'&&<form className="panel cf-period" onSubmit={event=>{event.preventDefault();setSearch(query.trim());}}>
        <label className="field">Категория<select value={category} onChange={event=>setCategory(event.target.value as Saved['type']|'')}><option value="">Все</option>{Object.entries(labels).filter(([type])=>profile.read.includes(type)).map(([type,label])=><option key={type} value={type}>{label}</option>)}</select></label>
        <label className="field">Поиск<input type="search" value={query} maxLength={200} onChange={event=>{setQuery(event.target.value);if(!event.target.value)setSearch('');}}/></label><button className="btn">Найти</button>
        {profile.own&&<label className="field cf-check"><input type="checkbox" checked={deleted} onChange={event=>setDeleted(event.target.checked)}/> Корзина</label>}
      </form>}
      {(error||dailyError)&&<div className="panel row between cf-wrap" role="alert"><span>{error||dailyError}</span><button className="btn" onClick={refresh}>Повторить</button></div>}
      {loading&&!visibleReport&&!visibleHistory&&<Skeleton/>}
      {visibleReport&&(
        page==='home'?<div className="cf-profile-arrival" style={{'--diary-direction':direction} as CSSProperties}><Overview report={visibleReport} profile={profile} changed={refresh} periodLabel={formatRange({from,to})}
          today={matchingDay?.data??null} next={next?.key===profile.id?next.data:null} previous={related} weekStart={weekStart}
          weekCount={needsWeek&&weekCount?.key===today?weekCount.count:null}/></div>:
        page==='workouts'||page==='exercise'?<Training report={visibleReport} profile={profile} previous={related} exercise={page==='exercise'?params.get('key')??undefined:undefined}/>:
        page==='analytics'?<General report={visibleReport} comparison={related} profile={profile}/>:
        isHealth?<Health report={visibleReport} comparison={related} section={page} dayReport={matchingDay?.data??null} dayRows={matchingDay?.rows??[]} day={day} setDay={setDay} profile={profile} changed={refresh}/>:null)}
      {page==='body'&&profile.own&&<ProgressPhotos profile={profile}/>}
      {visibleHistory&&<section className="panel stack">
        <div className="row between cf-wrap"><h2>{page==='workouts'?'История тренировок':page==='history'&&deleted?'Корзина':'Записи за период'}</h2>
          {page==='workouts'&&profile.own&&<a className="btn" href="?local=1#live">Локальный LIVE</a>}</div>
        <Records key={page+':'+deleted} profile={profile} rows={visibleHistory.pages.flatMap(entry=>entry.records).sort(descending)} changed={refresh}
          onMore={cursors.length&&!loadingMore?()=>void more():undefined} editable create={!deleted}
          allowed={page==='history'?undefined:categories[page]}/>
      </section>}
    </>}
  </main>;
}

export function CloudApp({applyUpdate}:{applyUpdate:(()=>void)|null}) {
  const [signed,setSigned]=useState(isSignedIn);
  const [url,setUrl]=useState(()=>location.hash);
  const page=route(url);
  const params=new URLSearchParams(url.split('?')[1]);
  const [profiles,setProfiles]=useState<CloudProfile[]>([]);
  const [profilesLoaded,setProfilesLoaded]=useState(false);
  const [active,setActive]=useState('');
  const [direction,setDirection]=useState(1);
  const [profileNotice,setProfileNotice]=useState('');
  const [rev,setRev]=useState(0);
  const [error,setError]=useState('');
  const [online,setOnline]=useState(navigator.onLine);
  const [updateNotice,setUpdateNotice]=useState('');
  const [preferences,setPreferences]=useState<{profile:string;settings:ProfileSettings}>();
  const mine=profiles.find(row=>row.own);
  const profile=(online?profiles.find(row=>row.id===active):undefined)??mine;
  const orderedProfiles=[...(mine?[mine]:[]),...profiles.filter(item=>!item.own).sort((a,b)=>Number(!!b.managed)-Number(!!a.managed)||a.id.localeCompare(b.id))];
  const comparisonOther=orderedProfiles.find(item=>!item.own);
  function selectProfile(id:string) {
    if(id===profile?.id||!orderedProfiles.some(p=>p.id===id))return;
    if(document.querySelector('.cf-editor')) {
      setProfileNotice('Сначала сохрани или закрой запись, затем переключи дневник.');
      return;
    }
    setProfileNotice('');
    setDirection(orderedProfiles.findIndex(p=>p.id===id)>=orderedProfiles.findIndex(p=>p.id===profile?.id)?1:-1);
    setActive(id);
  }
  const settings=profile?(preferences?.profile===profile.id?preferences.settings:profilePreferences(profile.id)):defaultSettings;
  useTheme(settings);
  const refresh=useCallback(()=>setRev(value=>value+1),[]);
  const expired=useCallback(()=>{setSigned(false);setProfiles([]);setProfilesLoaded(false);setActive('');setPreferences(undefined);setError('');},[]);
  const exit=useCallback(()=>{void signOut();expired();},[expired]);
  useEffect(()=>{
    recoverEmailSession();
    const changed=()=>{setUrl(location.hash);setProfileNotice('');window.scrollTo(0,0);};
    const network=()=>{setOnline(navigator.onLine);if(navigator.onLine)refresh();else setProfiles(rows=>rows.filter(row=>row.own));};
    const visible=()=>{if(document.visibilityState==='visible'&&navigator.onLine)refresh();};
    window.addEventListener('hashchange',changed);window.addEventListener('focus',visible);
    window.addEventListener('online',network);window.addEventListener('offline',network);
    document.addEventListener('visibilitychange',visible);
    const timer=signed?window.setInterval(visible,30_000):undefined;
    return ()=>{window.removeEventListener('hashchange',changed);window.removeEventListener('focus',visible);window.removeEventListener('online',network);window.removeEventListener('offline',network);document.removeEventListener('visibilitychange',visible);window.clearInterval(timer);};
  },[refresh,signed]);
  useEffect(()=>{
    if(!signed||!online)return;
    const controller=new AbortController();
    call<CloudProfile[]>('profiles/list',{},controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      setProfiles(current=>JSON.stringify(current)===JSON.stringify(result)?current:result);
      setProfilesLoaded(true);
      setError('');
    }).catch(problem=>{
      if(controller.signal.aborted)return;
      if(problem instanceof ApiError&&problem.status===401&&!isSignedIn())expired();
      else {
        setError(errorText(problem));
        setProfiles(rows=>problem instanceof ApiError&&(problem.status===403||problem.status===401)?[]:rows.filter(row=>row.own));
      }
    });
    return ()=>controller.abort();
  },[signed,online,rev,expired]);
  if(!signed)return <Auth signed={()=>{setSigned(true);refresh();}}/>;
  const authorization=new URLSearchParams(location.search).get('authorize');
  if(authorization&&mine)return <CloudConsent id={authorization} account={mine.name} exit={exit}/>;
  const desktopTab=page==='compare'?'analytics':page==='exercise'||page==='workout'?'workouts':page==='water'||page==='sleep'?'recovery':page;
  const mobileTab=desktopTab==='body'||desktopTab==='recovery'?'profile':desktopTab;
  function changeTheme(patch:Partial<ProfileSettings>) {
    if(!profile)return;
    const next={...settings,...patch};
    savePreferences(profile.id,next);
    setPreferences({profile:profile.id,settings:next});
  }
  return <div className="app-shell cf-app">
    <a className="skip-link" href="#fit-panel" onClick={event=>{event.preventDefault();document.getElementById('fit-panel')?.focus();}}>К содержанию</a>
    <aside className="sidebar cf-sidebar"><a href="#home" aria-label="MAKAK FIT"><Brand/></a>
      <Navigation items={desktop} active={desktopTab} className="side-nav" label="Разделы"/>
      <div className="side-footer"><span className="signal"/> MAKAK FIT {APP_VERSION}</div>
    </aside>
    <div className="workspace">
      <header className="topbar cf-topbar">
        <a href="#home" className="cf-mobile-brand"><Brand/></a>
        <div className="row cf-top-links"><a href="#calendar" className="btn" aria-label="Календарь"><CalendarDays size={18}/></a>
          <a href="#history" className="btn" aria-label="История записей"><History size={18}/></a></div>
        <div className="row cf-profile-control">
          {profile&&<label className="field"><span className="cf-sr">Активный профиль</span><select aria-label="Активный профиль" value={profile.id} onChange={event=>selectProfile(event.target.value)}>{orderedProfiles.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
          <a className="top-avatar" href="#profile" aria-label="Настройки профиля"><img alt="" src={art('emblem')}/></a>
        </div>
      </header>
      {(!online||error||applyUpdate||profileNotice)&&<div className="cf-banner row cf-wrap" role="status">
        {profileNotice&&<span>{profileNotice}</span>}
        {!online&&<span>Соединение потеряно. При подключении записи обновятся.</span>}
        {error&&<><span>{error}</span>{profile&&online&&<button className="btn" onClick={refresh}>Повторить</button>}</>}
        {applyUpdate&&<button className="btn" onClick={()=>{
          if(document.querySelector('.cf-editor')){setUpdateNotice('Сохраните или закройте открытую форму перед обновлением.');return;}
          setUpdateNotice('');applyUpdate();
        }}>Обновить приложение</button>}
        {applyUpdate&&updateNotice&&<span>{updateNotice}</span>}
      </div>}
      {profile&&page==='home'&&<div className="cf-home-rail-wrap">
        <ProfileRail profiles={orderedProfiles} active={profile.id} select={selectProfile}/>
      </div>}
      {profile?<RouteBoundary resetKey={profile.id+url} home={()=>{location.hash='home';}}>
        <Suspense fallback={<div className="app-content"><Skeleton label="Загрузка раздела"/></div>}>{page==='compare'&&mine
          ?<DuoRoute owner={mine} other={comparisonOther} rev={rev} refresh={refresh}/>
          :<FitContent page={page} params={params} profile={profile} managedProfile={profiles.find(row=>row.managed)} direction={direction}
          key={JSON.stringify([profile.id,profile.own,profile.managed,profile.read,profile.write])} rev={rev} refresh={refresh} exit={exit} signedOut={expired} settings={settings} onPreferences={changeTheme}/>}</Suspense>
      </RouteBoundary>:<div className="app-content">{!online||error||profilesLoaded
        ?<section className="panel stack" aria-labelledby="cf-start-state-title">
          <h1 id="cf-start-state-title">{!online?'Облако недоступно без интернета':error?'Профили недоступны':'Профили не найдены'}</h1>
          <p className="muted">{!online?'Когда появится интернет, приложение попробует загрузить профили снова. Локальный дневник хранится отдельно от облачных записей.':error?'Повторите загрузку или войдите заново.':'В ответе сервера нет доступных профилей. Попробуйте загрузить их снова.'}</p>
          <div className="row cf-wrap">
            {!online&&!authorization&&<a className="btn primary" href="?local=1#home">Открыть локальный дневник</a>}
            {online&&<button className="btn" onClick={refresh}>Повторить</button>}
            <button className="btn" onClick={exit}>Выйти</button>
          </div>
        </section>:<Skeleton label="Загрузка профилей"/>}</div>}
    </div>
    <Navigation items={mobile} active={mobileTab} className="bottom-nav cf-bottom" label="Быстрая навигация"/>
  </div>;
}

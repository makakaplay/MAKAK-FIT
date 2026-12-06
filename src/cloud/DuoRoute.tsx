import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, CalendarRange, LockKeyhole, Plus, RefreshCw } from 'lucide-react';
import type { Report } from './CloudAnalytics';
import { call, errorText, type CloudProfile } from './client';
import { formatRange, getRange } from './presentation';
import DuoComparison from './DuoComparison';

type Span = 'week'|'month'|'quarter'|'custom';
const spans = [['week','7 дней'],['month','30 дней'],['quarter','90 дней'],['custom','Свои даты']] as const;
type Profiles = readonly [CloudProfile,CloudProfile];
type Result = { key:string; reports:readonly [Report,Report] };
type Failure = { key:string; message:string };

function ErrorOrLoading({message,refresh}:{message?:string;refresh:()=>void}) {
  return message ? <div className="panel cf-duo-error" role="alert"><p>{message}</p><button className="btn" onClick={refresh}>Повторить</button></div>
    : <div className="cf-skeleton-grid" role="status"><span className="cf-sr">Загрузка сравнения</span><div className="cf-skeleton"/><div className="cf-skeleton"/><div className="cf-skeleton"/></div>;
}

export default function DuoRoute({owner,other,rev,refresh}:{owner:CloudProfile;other?:CloudProfile;rev:number;refresh:()=>void}) {
  const [period,setPeriod]=useState<Span>('week');
  const initial=getRange('week',{},owner.timezone);
  const [custom,setCustom]=useState({from:initial.from??'',to:initial.to??''});
  const validCustom=!!custom.from&&!!custom.to&&custom.from<=custom.to&&Date.parse(custom.to)-Date.parse(custom.from)<=365*86_400_000;
  const {from,to}=getRange(period,custom,owner.timezone);
  const valid=period!=='custom'||validCustom;
  const [result,setResult]=useState<Result>();
  const [failure,setFailure]=useState<Failure>();
  const first=owner.id, second=other?.id;
  const accessKey=[owner.read.slice().sort(),other?.read.slice().sort()];
  const comparisonKey=JSON.stringify([first,second,from,to,accessKey]);
  const common=['meal','sleep','workout'].some(scope=>owner.read.includes(scope)&&other?.read.includes(scope));
  useEffect(()=>{
    if(!second||!valid||!from||!to||!common)return;
    const c=new AbortController();
    const fetchFor=(profile_id:string)=>call<Report>('analytics',{profile_id,from,to},c.signal);
    Promise.all([fetchFor(first),fetchFor(second)]).then(reports=>{
      if(!c.signal.aborted){setResult({key:comparisonKey,reports});setFailure(undefined);}
    }).catch(problem=>{
      if(!c.signal.aborted){setResult(undefined);setFailure({key:comparisonKey,message:errorText(problem)});}
    });
    return ()=>c.abort();
  },[first,second,from,to,rev,valid,common,comparisonKey]);
  const data=result?.key===comparisonKey?result.reports:null;
  const failureText=failure?.key===comparisonKey?failure.message:undefined;
  const pair:Profiles|null=other?[owner,other]:null;
  return <main id="fit-panel" tabIndex={-1} className="app-content cf-content cf-duo-route">
    <a className="cf-duo-back" href="#home"><ArrowLeft size={17} aria-hidden="true"/> Главная</a>
    <header className="cf-duo-intro">
      <div><p className="cf-diary-kicker"><ArrowLeftRight size={17} aria-hidden="true"/> ДВА ДНЕВНИКА</p><h1>Сравнение профилей</h1>
        <p>Питание, тренировки и сон за одни и те же даты.</p></div>
      {pair&&<button type="button" className="btn" aria-label="Обновить сравнение" onClick={refresh}><RefreshCw size={17}/></button>}
    </header>
    {!pair?<section className="panel cf-duo-empty">
      <LockKeyhole size={24} aria-hidden="true"/><h2>Пока доступен один дневник</h2>
      <p>Добавь второй дневник в настройках. Отдельная регистрация не нужна.</p>
      <a className="btn primary" href="#profile"><Plus size={17}/> Настроить второй дневник</a>
    </section>:<>
      <section className="panel cf-duo-period" aria-label="Период сравнения">
        <div className="cf-duo-period-meta"><CalendarRange size={19} aria-hidden="true"/><div><h2>Период</h2><p>{valid?formatRange({from,to}):'Даты не выбраны'}</p></div></div>
        <div className="cf-tabs" role="group" aria-label="Период для двух дневников">{spans.map(([id,n])=><button className="btn" type="button" key={id} aria-pressed={id===period} onClick={()=>setPeriod(id)}>{n}</button>)}</div>
        {period==='custom'&&<div className="cf-duo-calendar"><label className="field">С даты<input type="date" value={custom.from} onChange={event=>setCustom({...custom,from:event.target.value})}/></label>
          <label className="field">По дату<input type="date" value={custom.to} onChange={event=>setCustom({...custom,to:event.target.value})}/></label></div>}
      </section>
      {!valid?<p className="cf-alert" role="alert">Выбери обе даты в правильном порядке. Максимум 366 дней.</p>:
        !common?<section className="panel cf-duo-empty"><LockKeyhole size={24}/><h2>Нет общих доступных показателей</h2><p>Для сравнения нужна хотя бы одна доступная обоим категория: питание, тренировки или сон.</p></section>:
        !data?<ErrorOrLoading message={failureText} refresh={refresh}/>:
        <DuoComparison profiles={pair} reports={data} from={from} to={to}/>}
    </>}
  </main>;
}

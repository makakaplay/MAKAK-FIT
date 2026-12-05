import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Droplet, Dumbbell, HeartPulse, Moon, Scale, Trophy, Utensils } from 'lucide-react';
import { dayIn, shiftDay } from '../../supabase/functions/health/analytics';
import type { Saved } from '../../supabase/functions/health/schema';
import { call, errorText, type CloudProfile } from './client';
import { Records } from './CloudRecords';
import type { Report } from './CloudAnalytics';
import { calendarDays } from './performance';

export type Cursor = { before: string; before_id: string };
export type HistoryResult = { records: Saved[]; next: Cursor | null };
const kinds = [
  { id:'workout', text:'Тренировка', Icon:Dumbbell }, { id:'meal', text:'Питание', Icon:Utensils },
  { id:'sleep', text:'Сон', Icon:Moon }, { id:'water', text:'Вода', Icon:Droplet },
  { id:'body_weight', text:'Вес', Icon:Scale }, { id:'recovery', text:'Самочувствие', Icon:HeartPulse },
  { id:'record', text:'Личный рекорд', Icon:Trophy },
] as const;
const week = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const parseDate = (date: string | null, fallback: string) => {
  if(!date||!(/^\d{4}-\d{2}-\d{2}$/).test(date))return fallback;
  const parsed = new Date(date+'T12:00:00Z');
  return Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date ? fallback : date;
};
function monthStep(date:string,step:number) {
  const value = new Date(date.slice(0,7)+'-01T12:00:00Z');
  value.setUTCMonth(value.getUTCMonth()+step);
  return value.toISOString().slice(0,10);
}

export function CloudCalendar({profile,requested,rev,refresh}:{profile:CloudProfile;requested:string|null;rev:number;refresh:()=>void}) {
  const today=dayIn(new Date(),profile.timezone);
  const selected=parseDate(requested,today);
  const [mode,setMode]=useState<'month'|'week'>('month');
  const dates=useMemo(()=>calendarDays(selected,mode),[selected,mode]);
  const from=dates[0], to=dates.at(-1)!;
  const [summary,setSummary]=useState<{key:string;data:Report}>();
  const [history,setHistory]=useState<{key:string;data:HistoryResult}>();
  const [rangeError,setRangeError]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const dayKey=profile.id+'|'+selected, rangeKey=profile.id+'|'+from+'|'+to;
  useEffect(()=>{
    const controller=new AbortController();
    setRangeError('');
    call<Report>('analytics',{profile_id:profile.id,from,to},controller.signal).then(data=>{
      if(!controller.signal.aborted)setSummary({key:rangeKey,data});
    }).catch(problem=>{if(!controller.signal.aborted)setRangeError(errorText(problem));});
    return ()=>controller.abort();
  },[profile.id,rangeKey,from,to,rev]);
  useEffect(()=>{
    const controller=new AbortController();
    setError('');setBusy(true);
    call<HistoryResult>('history',{profile_id:profile.id,from:selected,to:selected,limit:40},controller.signal).then(data=>{
      if(!controller.signal.aborted)setHistory({key:dayKey,data});
    }).catch(problem=>{if(!controller.signal.aborted)setError(errorText(problem));})
      .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
    return ()=>controller.abort();
  },[profile.id,dayKey,selected,rev]);
  const visible=history?.key===dayKey?history.data:null;
  async function more() {
    if(!visible?.next||busy)return;
    const cursor=visible.next;
    setBusy(true);setError('');
    try {
      const data=await call<HistoryResult>('history',{profile_id:profile.id,from:selected,to:selected,limit:40,...cursor});
      setHistory(current=>current?.key===dayKey&&current.data.next?.before_id===cursor.before_id
        ?{key:dayKey,data:{records:[...current.data.records,...data.records],next:data.next}}:current);
    } catch (problem) {setError(errorText(problem));}
    finally {setBusy(false);}
  }
  const analysis=summary?.key===rangeKey?summary.data:null;
  const byDay=new Map(analysis?.series.map(row=>[row.date,row.types]));
  const best=new Set(analysis?.personal_records?.map(row=>row.date));
  const title=new Intl.DateTimeFormat('ru',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(selected+'T12:00:00Z'));
  const step=(direction:number)=>mode==='week'?shiftDay(selected,7*direction):monthStep(selected,direction);
  return <div className="cf-calendar-layout">
    <section className="panel cf-calendar stack">
      <div className="row between cf-wrap"><h2>{title}</h2><div className="cf-tabs"><button type="button" className="btn" aria-pressed={mode==='week'} onClick={()=>setMode('week')}>Неделя</button><button type="button" className="btn" aria-pressed={mode==='month'} onClick={()=>setMode('month')}>Месяц</button></div></div>
      <div className="row between cf-wrap">
        <a href={'#calendar?date='+step(-1)} className="btn" aria-label="Предыдущий период"><ArrowLeft size={17}/></a>
        <a href={'#calendar?date='+today} className="btn">Сегодня</a>
        <a href={'#calendar?date='+step(1)} className="btn" aria-label="Следующий период"><ArrowRight size={17}/></a>
      </div>
      {rangeError&&<p role="alert" className="cf-alert">{rangeError}</p>}
      <div className="cf-calendar-grid">
        {week.map(label=><span className="cf-calendar-weekday" key={label}>{label}</span>)}
        {dates.map(date=>{
          const types=byDay.get(date)??[];
          const entries=kinds.filter(item=>item.id==='record'?best.has(date):types.includes(item.id));
          return <a key={date} href={'#calendar?date='+date} className={date.slice(0,7)!==selected.slice(0,7)?'outside':undefined} aria-current={date===selected?'date':undefined}
            aria-label={date+(entries.length?' · '+entries.map(item=>item.text).join(', '):'')}>
            <strong>{Number(date.slice(8))}</strong><span>{entries.map(({id,Icon})=><Icon key={id} size={13} aria-hidden="true" data-kind={id}/>)}</span>
          </a>;
        })}
      </div>
      <div className="cf-calendar-key">{kinds.map(({id,text,Icon})=><span key={id}><Icon size={15} data-kind={id}/>{text}</span>)}</div>
    </section>
    <section className="panel stack cf-calendar-detail"><h2>{new Intl.DateTimeFormat('ru',{dateStyle:'long',timeZone:'UTC'}).format(new Date(selected+'T12:00:00Z'))}</h2>
      {error&&<p role="alert" className="cf-alert">{error}</p>}
      {busy&&!visible?<p className="cf-skeleton" role="status"><span className="cf-sr">Загрузка дня</span></p>:visible
        ?<Records key={dayKey} profile={profile} rows={visible.records} changed={refresh} editable initialDate={selected} onMore={visible.next&&!busy?()=>void more():undefined}/>
        :null}
    </section>
  </div>;
}

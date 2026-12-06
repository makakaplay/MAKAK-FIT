import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type TouchEvent } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { CloudProfile } from './client';

type Props = { profiles: CloudProfile[]; active: string; select: (id:string)=>void };
const label=(p:CloudProfile)=>p.own?'Мой дневник':p.managed?'Отдельный дневник':'Дневник с доступом';

export function ProfileRail({profiles,active,select}:Props) {
  const hint=useId();
  const index=Math.max(0,profiles.findIndex(p=>p.id===active));
  const buttons=useRef<Array<HTMLButtonElement|null>>([]);
  const swipe=useRef<{x:number;y:number;id:number}|null>(null);
  const suppressClick=useRef(0);
  const [offset,setOffset]=useState(0);
  function go(i:number,focus=false) {
    const next=Math.max(0,Math.min(profiles.length-1,i));
    const profile=profiles[next];
    if(profile&&profile.id!==active)select(profile.id);
    if(focus)buttons.current[next]?.focus();
  }
  function key(event:KeyboardEvent<HTMLDivElement>) {
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    if(!(event.target as HTMLElement).closest('.cf-diary-chip'))return;
    event.preventDefault();
    go(event.key==='Home'?0:event.key==='End'?profiles.length-1:index+(event.key==='ArrowRight'?1:-1),true);
  }
  function start(event:TouchEvent<HTMLDivElement>) {
    if(event.touches.length!==1){swipe.current=null;setOffset(0);return;}
    const t=event.touches[0];swipe.current={x:t.clientX,y:t.clientY,id:t.identifier};setOffset(0);
  }
  function move(event:TouchEvent<HTMLDivElement>) {
    const start=swipe.current,t=event.touches[0];
    if(!start||event.touches.length!==1||t.identifier!==start.id)return;
    const dx=t.clientX-start.x,dy=t.clientY-start.y;
    if(Math.abs(dy)>18&&Math.abs(dy)>Math.abs(dx)){swipe.current=null;setOffset(0);return;}
    if(Math.abs(dx)>9&&Math.abs(dx)>Math.abs(dy)*1.25)setOffset(Math.max(-22,Math.min(22,dx*.14)));
  }
  function end(event:TouchEvent<HTMLDivElement>) {
    const start=swipe.current;swipe.current=null;setOffset(0);
    const t=start&&Array.from(event.changedTouches).find(x=>x.identifier===start.id);
    if(!start||!t)return;
    const dx=t.clientX-start.x,dy=t.clientY-start.y;
    if(Math.abs(dx)<43||Math.abs(dx)<Math.abs(dy)*1.5)return;
    suppressClick.current=Date.now()+450;
    go(index+(dx<0?1:-1));
  }
  return <section className="cf-diary-rail" aria-label="Дневники">
    <div className="cf-diary-rail-head">
      <div><p className="cf-diary-kicker">ЛИЧНОЕ ПРОСТРАНСТВО</p><p id={hint} className="cf-diary-hint">{profiles.length>1?'Свайпни в сторону или выбери дневник':'Записи и графики этого профиля'}</p></div>
      {profiles.length>1?<a className="btn cf-duo-link" href="#compare"><ArrowLeftRight size={17} aria-hidden="true"/> Сравнить</a>:<a className="btn cf-duo-link" href="#profile"><Plus size={16} aria-hidden="true"/> Второй дневник</a>}
    </div>
    <div className="cf-diary-rail-controls">
      {profiles.length>1&&<button type="button" className="btn cf-diary-arrow" aria-label="Предыдущий дневник" disabled={!index} onClick={()=>go(index-1,true)}><ChevronLeft size={17}/></button>}
      <div role="group" aria-label="Переключение дневников" aria-describedby={hint} className="cf-diary-track"
        onKeyDown={key} onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={()=>{swipe.current=null;setOffset(0);}}
        onClickCapture={event=>{if(event.detail>0&&Date.now()<suppressClick.current){event.stopPropagation();event.preventDefault();}}}
        style={{'--diary-index':index,'--diary-size':profiles.length,'--diary-offset':offset+'px'} as CSSProperties}>
        {profiles.map((p,i)=><button type="button" className="cf-diary-chip" key={p.id} ref={node=>{buttons.current[i]=node;}}
          aria-pressed={p.id===active} onClick={()=>go(i)}>
          <span className="cf-diary-mark" aria-hidden="true">{Array.from(p.name.trim())[0]?.toLocaleUpperCase('ru')??'•'}</span>
          <span className="cf-diary-names"><strong>{p.name}</strong><small>{label(p)}</small></span>
        </button>)}
      </div>
      {profiles.length>1&&<button type="button" className="btn cf-diary-arrow" aria-label="Следующий дневник" disabled={index>=profiles.length-1} onClick={()=>go(index+1,true)}><ChevronRight size={17}/></button>}
    </div>
  </section>;
}

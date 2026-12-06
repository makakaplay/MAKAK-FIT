import { useId, useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Dumbbell, Flame, Moon, RefreshCw } from 'lucide-react';
import type { Report } from './CloudAnalytics';
import type { CloudProfile } from './client';
import { compareDays, duoMetrics, type DuoMetric, type DuoPoint } from './duo-comparison';
import { formatRange, num, time } from './presentation';
import './duo-comparison.css';

type Props = {
  profiles: readonly [CloudProfile,CloudProfile];
  reports: readonly [Report|null,Report|null];
  from?: string;
  to?: string;
  loading?: boolean;
  error?: string;
  refresh?: () => void;
};

const kinds = {
  kcal: { tab:'Калории', icon:Flame, scope:'meal', shared:'Средние калории за общие даты', individual:'Средние калории по своим записям' },
  sessions: { tab:'Тренировки', icon:Dumbbell, scope:'workout', shared:'Завершённые тренировки за период', individual:'Завершённые тренировки за период' },
  sleep: { tab:'Сон', icon:Moon, scope:'sleep', shared:'Средний сон за общие даты', individual:'Средний сон по своим записям' },
} as const;
const valueLabel = (metric: DuoMetric, value: number | null) => value === null ? '—' : metric === 'sleep' ? time(value) : num(Math.round(value),metric === 'kcal' ? 'ккал' : '');
const shortDate = (date: string) => date.slice(8,10)+'.'+date.slice(5,7);
const compact = new Intl.NumberFormat('ru', { notation:'compact', maximumFractionDigits:1 });
const colors = ['first','second'] as const;
const group = (point: DuoPoint) => point.values.some(value=>value!==null);
const fullDay = new Intl.DateTimeFormat('ru', {day:'numeric', month:'long', timeZone:'UTC'});

function PairChart({metric,points,names}:{metric:DuoMetric;points:DuoPoint[];names:[string,string]}) {
  const [picked,setPicked] = useState('');
  const observed = points.filter(group);
  const selected = points.find(point=>point.date===picked) ?? observed.at(-1) ?? points.at(-1);
  if (!observed.length || !selected) return <p className="cf-duo-empty">На показанных датах нет записей.</p>;
  const max = Math.max(1,...points.flatMap(point=>point.values.map(v=>v??0)));
  const step = metric==='kcal'?Math.max(1,Math.ceil(max/3/250))*250:metric==='sleep'?Math.max(1,Math.ceil(max/3/60))*60:Math.ceil(max/3);
  const top = step*3;
  const perc = (value:number) => (100*value/top)+'%';
  const ticks = Array.from({length:4},(_,i)=>(3-i)*step);
  const tickLabel = (value:number) => metric==='sleep'?num(value/60,'ч'):compact.format(value);
  return <div className="cf-duo-chart">
    <div className="cf-duo-graph">
      <div className="cf-duo-axis" aria-hidden="true">{ticks.map(tick=><span key={tick}>{tickLabel(tick)}</span>)}</div>
      <div className="cf-duo-plot" role="group" aria-label={'График по датам: '+kinds[metric].tab} style={{'--duo-days':points.length} as React.CSSProperties}>
        {points.map((point,index)=><button type="button" className="cf-duo-day" key={point.date} aria-pressed={selected.date===point.date}
          onClick={()=>setPicked(point.date)} onPointerEnter={event=>{if(event.pointerType==='mouse')setPicked(point.date);}}
          aria-label={fullDay.format(new Date(point.date))+': '+names.map((name,i)=>name+' '+(point.values[i]===null?'нет записи':valueLabel(metric,point.values[i]))).join(', ')}>
          <span className="cf-duo-columns" aria-hidden="true">{point.values.map((value,i)=>value===null
            ?<span className="cf-duo-column-gap" key={colors[i]}/>
            :<span key={colors[i]} data-series={colors[i]} className="cf-duo-column" style={{height:perc(value)}}/>)}</span>
          <small aria-hidden="true" className={index===points.length-1||index===0||(index%3===0&&index<points.length-2)?'cf-duo-axis-date':'cf-duo-axis-date cf-duo-quiet-date'}>{shortDate(point.date)}</small>
        </button>)}
      </div>
    </div>
    <div className="cf-duo-inspect">
      <label className="field"><span>Дата</span><select value={selected.date} onChange={event=>setPicked(event.target.value)} aria-label="Дата на графике сравнения">
        {points.map(point=><option key={point.date} value={point.date}>{fullDay.format(new Date(point.date))}</option>)}
      </select></label>
      {selected.values.map((value,i)=><div className="cf-duo-inspect-value" key={colors[i]}>
        <span><i data-series={colors[i]}/>{names[i]}</span><strong>{value === null?'Нет записи':valueLabel(metric,value)}</strong>
      </div>)}
    </div>
  </div>;
}

export default function DuoComparison({profiles,reports,from,to,loading,error,refresh}:Props) {
  const heading = useId();
  const [choice,setChoice] = useState<DuoMetric>('kcal');
  const [older,setOlder] = useState<{range:string; offset:number}>({range:'',offset:0});
  const range = (from??'')+'|'+(to??'');
  const window = older.range===range?older.offset:0;
  const metrics = duoMetrics.filter(metric=>profiles.every(profile=>profile.read.includes(kinds[metric].scope)));
  const current = metrics.includes(choice)?choice:metrics[0];
  const ready = Boolean(reports[0]&&reports[1]);
  const summaries = useMemo(()=>Object.fromEntries(duoMetrics.map(metric=>[metric,compareDays(reports[0]?.series??[],reports[1]?.series??[],metric,from,to,window)])) as Record<DuoMetric,ReturnType<typeof compareDays>>, [reports,from,to,window]);
  const summary = current ? summaries[current] : null;
  const names: [string,string] = [profiles[0].name,profiles[1].name];
  return <section className="panel cf-duo" aria-labelledby={heading} aria-busy={loading&&!ready}>
    <header className="cf-duo-head">
      <div className="cf-duo-title"><span className="cf-duo-emblem"><ArrowLeftRight size={20}/></span><div><h2 id={heading}>Динамика по дням</h2><p>{formatRange({from,to})}</p></div></div>
      <div className="cf-duo-legend">{names.map((name,i)=><span key={profiles[i].id}><i data-series={colors[i]}/><b>{name}</b></span>)}</div>
    </header>
    {!metrics.length?<p className="cf-duo-empty">Для сравнения нужны разрешённые записи одной категории в обоих профилях.</p>:
      error?<div className="cf-duo-error" role="alert"><p>{error}</p>{refresh&&<button type="button" className="btn" onClick={refresh}><RefreshCw size={17}/> Повторить</button>}</div>:
      !ready?<p className="cf-duo-empty" role="status">{loading?'Загружаем данные двух профилей…':'Нет данных для сравнения.'}</p>:
      summary&&<>
        <div className="cf-duo-metrics" role="group" aria-label="Показатель для сравнения">{metrics.map(metric=>{
          const {icon:Icon,tab}=kinds[metric];const item=summaries[metric];
          return <button type="button" key={metric} onClick={()=>setChoice(metric)} aria-pressed={current===metric}>
            <span className="cf-duo-metric-label"><Icon size={17}/>{tab}</span>
            <span className="cf-duo-preview" aria-hidden="true">{item.displayed.map((value,i)=><span data-series={colors[i]} key={colors[i]}>{valueLabel(metric,value)}</span>)}</span>
          </button>;
        })}</div>
        <div className="cf-duo-detail">
          <div className="cf-duo-detail-head">
            <h3>{summary.paired||current==='sessions'?kinds[current].shared:kinds[current].individual}</h3>
            {summary.samples!==null&&summary.samples>14&&<div className="cf-duo-pages" role="group" aria-label="Даты графика">
              <button type="button" className="btn" onClick={()=>setOlder({range,offset:summary.offset+1})} aria-label="Предыдущие даты графика" disabled={!((summary.offset+1)*14<summary.samples)}><ChevronLeft size={17}/></button>
              <small>{summary.points[0]?shortDate(summary.points[0].date)+' – '+shortDate(summary.points.at(-1)!.date):'—'}</small>
              <button type="button" className="btn" onClick={()=>setOlder({range,offset:summary.offset-1})} aria-label="Следующие даты графика" disabled={summary.offset===0}><ChevronRight size={17}/></button>
            </div>}
          </div>
          <div className="cf-duo-values">{(summary.paired||current==='sessions'?summary.displayed:summary.individually).map((value,i)=><article key={profiles[i].id}>
            <span><i data-series={colors[i]}/>{names[i]}</span>
            <strong>{value===null&&current==='sessions'?'Нет записей':valueLabel(current,value)}</strong>
            <small>{current==='sessions'?'Дней с завершёнными тренировками: ': 'Дней с записями: '}{summary.observed[i]}</small>
          </article>)}</div>
          {current!=='sessions'&&<small className="cf-duo-note">{summary.paired
            ?'Общих дат: '+summary.paired+'. В среднее включены только даты, где записи есть у обоих.'
            :'Общих дат нет. Показаны средние по своим записям, сравнивать их напрямую нельзя.'}</small>}
          {current==='sessions'&&<small className="cf-duo-note">Считаем только записанные завершённые тренировки. Пустая дата не означает день отдыха.</small>}
          <PairChart key={current} metric={current} points={summary.points} names={names}/>
        </div>
        {profiles[0].timezone!==profiles[1].timezone&&<small className="cf-duo-note">Даты рассчитаны в часовом поясе каждого профиля.</small>}
      </>}
  </section>;
}

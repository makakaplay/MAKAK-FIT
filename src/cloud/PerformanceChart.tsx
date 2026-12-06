import { useId, useState } from 'react';
import { Activity, ArrowUpRight } from 'lucide-react';
import { num } from './presentation';

export type Point = { date: string; value: number | null; href?: string };
export type ChartMode = 'line' | 'bars' | 'combined' | 'scatter' | 'heat' | 'horizontal' | 'ring';
type Secondary = { title: string; unit: string; points: Point[] };
type Props = { title: string; points: Point[]; unit?: string; second?: Secondary; mode?: ChartMode;
  method?: 'sum' | 'mean' | 'last'; dayLinks?: boolean; tone?: 'violet'|'cyan'|'green'|'gold' };
type Mark = { id: string; point: Point; extra?: Point; x: number; y: number | null; y2: number | null };
const W = 680, H = 205, L = 55, R = 20, T = 15, B = 27;
const graphWidth = W - L - R, graphHeight = H - T - B;
const formatDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(8) + '.' + date.slice(5,7) : date;
const numeric = new Intl.NumberFormat('ru', { maximumFractionDigits: 1, notation: 'compact' });

function compact(points: Point[], method: NonNullable<Props['method']>): Point[] {
  if (points.length <= 90) return points;
  const stride = Math.ceil(points.length / 80);
  return Array.from({ length: Math.ceil(points.length / stride) }, (_, index) => {
    const batch = points.slice(index*stride, (index+1)*stride);
    const values = batch.flatMap(point => point.value === null ? [] : [point.value]);
    return { date: batch[0].date + ' – ' + batch.at(-1)!.date, value: !values.length ? null : method === 'last'
      ? values.at(-1)! : values.reduce((a,b) => a+b, 0) / (method === 'mean' ? values.length : 1) };
  });
}

function scale(values: (number | null | undefined)[], zero: boolean) {
  const data = values.filter((value): value is number => value != null && Number.isFinite(value));
  const min = data.length ? Math.min(...data) : 0;
  const max = data.length ? Math.max(...data) : 1;
  const base = zero ? Math.min(0,min) : min - (max-min || Math.max(1,Math.abs(min)*0.04))*0.14;
  const top = max === base ? base + 1 : max + (max-base)*0.12;
  return { min: base, max: top, fraction: (value: number) => (value-base)/(top-base),
    y: (value: number | null | undefined) => value == null ? null : T + graphHeight*(1-(value-base)/(top-base)) };
}

function line(marks: Mark[], key: 'y' | 'y2') {
  let started = false;
  return marks.map(mark => {
    const y = mark[key];
    if (y === null) { started = false; return ''; }
    const command = started ? 'L' : 'M';
    started = true;
    return command + mark.x.toFixed(2) + ' ' + y.toFixed(2);
  }).join(' ');
}

export function Chart({title,points,unit='',second,method='mean',mode='line',dayLinks=false,tone}:Props) {
  const heading = useId();
  const [picked,setPicked] = useState('');
  const [zoom,setZoom] = useState(false);
  const visible = zoom ? points.slice(-30) : points;
  const values = mode === 'scatter' ? visible : compact(visible,method);
  const extraByDate = new Map((second ? mode === 'scatter' ? second.points : compact(zoom ? second.points.slice(-30) : second.points, 'mean') : []).map(point=>[point.date,point]));
  const scaleY = scale(values.map(point=>point.value), ['bars','combined','heat','horizontal','ring'].includes(mode));
  const scaleExtra = scale(values.map(point=>extraByDate.get(point.date)?.value), false);
  const days = values.map(point=>/^\d{4}-\d{2}-\d{2}$/.test(point.date) ? Date.parse(point.date) : NaN);
  const byTime = days.length>1 && days.every(Number.isFinite) && new Set(days).size===days.length;
  const slot = graphWidth / Math.max(1,values.length);
  const marks:Mark[] = values.map((point,index)=>{
    const extra = extraByDate.get(point.date);
    const fraction = byTime && days[0] !== days.at(-1) ? (days[index]-days[0])/(days.at(-1)!-days[0]) : index/Math.max(1,values.length-1);
    return {id:point.href?point.date+'|'+point.href+'|'+index:point.date,point,extra,x:mode==='scatter'&&extra?.value!=null?L+graphWidth*scaleExtra.fraction(extra.value):
      mode==='bars'||mode==='combined'?L+slot*(index+.5):values.length===1?L+graphWidth/2:L+graphWidth*fraction,
      y:scaleY.y(point.value), y2:scaleExtra.y(extra?.value)};
  });
  const observed = marks.filter(mark=>mode==='scatter'?mark.y!==null&&mark.y2!==null:mark.y!==null||mark.y2!==null);
  const selection = observed.find(mark=>mark.id===picked) ?? observed.at(-1);
  const total = observed.reduce((sum,mark)=>sum+Math.max(0,mark.point.value??0),0);
  const colors = ['var(--accent)','var(--cyan)','var(--green)','var(--warning)'];
  let angle = 0;
  const stops = mode==='ring'&&total>0 ? observed.map((mark,index)=>{
    const from = angle;
    angle += Math.max(0,mark.point.value??0)/total*100;
    return `${colors[index%colors.length]} ${from}% ${angle}%`;
  }) : [];
  const href = selection?.point.href ?? (dayLinks && selection && /^\d{4}-\d{2}-\d{2}$/.test(selection.point.date) ? '#calendar?date='+selection.point.date : undefined);
  return <section className="panel cf-chart" data-chart-tone={tone} aria-labelledby={heading}>
    <div className="row between cf-wrap"><h3 id={heading}>{title}</h3>{unit&&<span className="cf-chart-unit">{unit}</span>}</div>
    {!observed.length ? <div className="cf-chart-empty"><Activity size={21}/><span>Нет данных</span></div> : <>
      {mode==='heat'||mode==='horizontal' ? <div className={mode==='heat'?'cf-heat':'cf-horizontal'}>
        {observed.map(({point,id})=><button type="button" key={id} title={point.date+' · '+num(point.value,unit)}
          aria-label={point.date+' · '+num(point.value,unit)} aria-pressed={id===selection?.id}
          style={{'--value':Math.max(0,scaleY.fraction(point.value??0))} as React.CSSProperties} onClick={()=>setPicked(id)}>
          <span>{formatDate(point.date)}</span>{mode==='horizontal'&&<strong>{num(point.value,unit)}</strong>}
        </button>)}
      </div> : mode==='ring' ? total>0 ? <div className="cf-mini-ring" style={{background:'conic-gradient('+stops.join(',')+')'}}>
        <div><strong>{num(total)}</strong><small>{unit}</small></div>
      </div> : <div className="cf-chart-empty">Нет положительных значений</div> : <svg viewBox={`0 0 ${W} ${H}`} className="cf-plot" role="img" aria-label={title}>
        {[0,1,2,3].map(index=>{
          const ratio=index/3, y=T+graphHeight*ratio;
          return <g key={ratio}><line className="cf-gridline" x1={L} x2={W-R} y1={y} y2={y}/>
            <text className="cf-axis" x={L-8} y={y+4} textAnchor="end">{numeric.format(scaleY.max-(scaleY.max-scaleY.min)*ratio)}</text></g>;
        })}
        {mode!=='scatter'&&selection&&<line className="cf-guide" x1={selection.x} x2={selection.x} y1={T} y2={H-B}/>}
        {mode==='line'&&<path className="cf-line" d={line(marks,'y')}/>}
        {second&&mode!=='scatter'&&<path className="cf-line cf-line-alt" d={line(marks,'y2')}/>}
        {observed.map(mark=>{
          const {x,y,y2,point,extra}=mark;
          const label=point.date+' · '+num(point.value,unit)+(second?' · '+num(extra?.value,second.unit):'');
          const chosen=mark.id===selection?.id;
          const width=Math.min(34,Math.max(2,slot*.63));
          return <g key={mark.id} onClick={()=>setPicked(mark.id)} onPointerEnter={event=>{if(event.pointerType==='mouse')setPicked(mark.id);}}>
            <title>{label}</title>
            {mode==='bars'||mode==='combined' ? y!==null&&<rect className={'cf-svg-bar'+(chosen?' picked':'')} x={x-width/2} y={Math.min(scaleY.y(0)!,y)} width={width} height={Math.max(1,Math.abs(scaleY.y(0)!-y))} rx="3"/>
              : y!==null&&<circle className={'cf-dot'+(chosen?' picked':'')} cx={x} cy={y} r={chosen?6:3.8}/>}
            {second&&mode!=='scatter'&&y2!==null&&<circle className="cf-dot cf-dot-alt" cx={x} cy={y2} r={chosen?5:3}/>}
            {(mode==='bars'||mode==='combined')&&<rect fill="transparent" x={x-slot/2} y={T} width={slot} height={graphHeight}/>}
          </g>;
        })}
        <text className="cf-axis" x={L} y={H-4}>{mode==='scatter'?num(scaleExtra.min,second?.unit):formatDate(values[0].date)}</text>
        <text className="cf-axis" x={W-R} y={H-4} textAnchor="end">{mode==='scatter'?num(scaleExtra.max,second?.unit):formatDate(values.at(-1)!.date)}</text>
      </svg>}
      {selection&&<div className="cf-chart-footer">
        <label className="field cf-chart-point"><span className="cf-sr">Точка графика «{title}»</span><select value={selection.id} onChange={event=>setPicked(event.target.value)}>{observed.map(({point,id})=><option key={id} value={id}>{point.date} · {num(point.value,unit)}</option>)}</select></label>
        <div className="cf-point-value"><strong>{num(selection.point.value,unit)}</strong>{second&&<small>{second.title} · {num(selection.extra?.value,second.unit)}</small>}</div>
        {href&&<a href={href} className="cf-chart-link" aria-label="Записи для выбранной точки"><ArrowUpRight size={17}/></a>}
      </div>}
      {points.length>35&&<button type="button" className="btn cf-zoom" aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?'Весь график':'Последние 30 наблюдений'}</button>}
      {visible.length>90&&mode!=='scatter'&&<small className="muted">Соседние наблюдения объединены. Показано {method==='sum'?'суммарное':method==='last'?'последнее':'среднее'} значение группы.</small>}
    </>}
  </section>;
}

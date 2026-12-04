import {useState} from 'react';
import {chartCoordinates} from './progressPro';
import {formatDate} from './model';
import {Empty,num,type Point} from './common';
export function ProgressLine({points,unit}:{points:Point[];unit:string}){
  const [picked,setPicked]=useState('');
  const data=chartCoordinates(points.slice(-120));
  if(!data.length)return <Empty>За период нет измерений.</Empty>;
  const selected=data.find(p=>p.date===picked)??data.at(-1)!;
  return <div className="progress-line stack">
    <div className="row between"><span className="muted">{formatDate(selected.date)} {selected.date.slice(0,4)}</span><strong>{num.format(selected.value)} {unit}</strong></div>
    <svg viewBox="0 0 320 170" role="img" aria-label="График записанных измерений, расстояние пропорционально датам">
      {[20,85,150].map(y=><line key={y} x1="18" x2="302" y1={y} y2={y} stroke="var(--line)"/>)}
      <polyline points={data.map(p=>p.x+','+p.y).join(' ')} stroke="var(--accent)" strokeWidth="2.5" fill="none" strokeLinejoin="round"/>
      <line x1={selected.x} x2={selected.x} y1="12" y2="158" stroke="var(--muted)" strokeDasharray="3 4"/>
      {data.map(p=><circle key={p.date} cx={p.x} cy={p.y} r={p.date===selected.date?5:3} fill={p.date===selected.date?'var(--text)':'var(--accent)'}><title>{p.date}: {num.format(p.value)} {unit}</title></circle>)}
    </svg>
    <div className="row between"><small className="muted">{data[0].date}</small><small className="muted">{data.at(-1)!.date}</small></div>
    <label className="field">Дата измерения<select value={selected.date} onChange={e=>setPicked(e.target.value)}>{data.map(p=><option key={p.date} value={p.date}>{p.date} · {num.format(p.value)} {unit}</option>)}</select></label>
    <small className="muted">До 120 последних записанных дат. Линия соединяет измерения, но не оценивает значения между ними. Масштаб подстраивается под данные.</small>
  </div>;
}

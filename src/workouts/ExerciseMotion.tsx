import { useEffect,useId,useRef,useState } from 'react';
import { getDemo,samplePose,type Demo,type Point,type Pose } from './motion';
import { useProfile,useSettings } from '../profile';
import { useMotionAllowed } from '../uiMotion';

const plus=(p:Point,x:number,y:number):Point=>[p[0]+x,p[1]+y];
const mid=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const path=(a:Point,b:Point)=>'M'+a.join(' ')+' L'+b.join(' ');
const reflected=(p:Point):Point=>[320-p[0],p[1]];
const regions={chest:'Грудь',back:'Спина',shoulder:'Плечи',biceps:'Бицепс',triceps:'Трицепс',core:'Кор',glutes:'Ягодицы',quad:'Квадрицепсы',hamstrings:'Задняя поверхность бедра',calf:'Икры'};
function Segment({a,b,width,color,outline=false}:{a:Point;b:Point;width:number;color:string;outline?:boolean}){
  return <g>{outline&&<path d={path(a,b)} stroke="var(--line)" strokeWidth={width+2} strokeLinecap="round" fill="none"/>}<path d={path(a,b)} stroke={color} strokeWidth={width} strokeLinecap="round" fill="none"/></g>;
}
function Weight({point,vertical=false}:{point:Point;vertical?:boolean}){
  return <g transform={'translate('+point.join(' ')+') rotate('+(vertical?90:0)+')'}><rect x="-15" y="-3" width="30" height="6" rx="3" fill="var(--muted)"/><rect x="-16" y="-10" width="9" height="20" rx="3" fill="var(--raised)" stroke="var(--muted)"/><rect x="7" y="-10" width="9" height="20" rx="3" fill="var(--raised)" stroke="var(--muted)"/></g>;
}
function Scene({demo,p,showMuscles,showPath,female}:{demo:Demo;p:Pose;showMuscles:boolean;showPath:boolean;female:boolean}){
  const arrowId=useId();
  const front=demo.view==='front', {shoulder:s,hip:h,elbow:e,hand:w,knee:k,ankle:a}=p;
  const root=front?[160,s[1]] as Point:s;
  const dx=root[0]-h[0],dy=root[1]-h[1],length=Math.hypot(dx,dy)||1;
  const head=plus(root,dx/length*24,dy/length*24);
  const primary=(region:keyof typeof regions)=>showMuscles&&demo.region===region;
  const secondary=(region:keyof typeof regions)=>showMuscles&&demo.secondary.includes(region);
  const color=(...keys:(keyof typeof regions)[])=>keys.some(primary)?'var(--accent)':keys.some(secondary)?'var(--cyan)':'var(--muted)';
  const point=demo.moving;
  const showArrow=showPath&&!demo.hold;
  const from=demo.start[point];
  const motionPath=Array.from({length:25},(_,i)=>(i?'L':'M')+samplePose(demo,i/24)[point].join(' ')).join(' ');
  const arm=(s0:Point,e0:Point,w0:Point,key:string)=><g key={key}>
    <Segment a={s0} b={e0} width={16} color={color('biceps','triceps','shoulder')} outline/>
    <Segment a={e0} b={w0} width={12} color="var(--muted)" outline/>
    <circle cx={e0[0]} cy={e0[1]} r="3" fill="var(--surface)"/>
    <circle cx={w0[0]} cy={w0[1]} r="6" fill="var(--muted)" stroke="var(--line)"/>
  </g>;
  const leg=(h0:Point,k0:Point,a0:Point,key:string)=><g key={key}>
    <Segment a={h0} b={k0} width={21} color={color('quad','hamstrings','glutes')} outline/>
    <Segment a={k0} b={a0} width={14} color={color('calf')} outline/>
    <circle cx={k0[0]} cy={k0[1]} r="3" fill="var(--surface)"/>
    <path d={path(a0,demo.id==='standing-calf'?[174,226]:plus(a0,front?0:demo.id==='push-up'||demo.hold?-9:16,front?3:demo.id==='push-up'||demo.hold?11:3))} stroke="var(--muted)" strokeWidth="10" strokeLinecap="round"/>
  </g>;
  const hipLeft=front?plus(h,-13,0):h, hipRight=front?plus(h,13,0):plus(h,-7,3);
  return <svg viewBox="0 0 320 252" role="img" aria-label="Схематичная демонстрация движения макаки" className="motion-scene">
    <defs><marker id={arrowId} markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto" markerUnits="strokeWidth"><path d="M0 0 L6 3 L0 6Z" fill="var(--accent)"/></marker></defs>
    <g stroke="var(--line)" opacity=".55">{[40,80,120,160,200,240,280].map(x=><line key={'x'+x} x1={x} y1="12" x2={x} y2="240"/>)}{[40,80,120,160,200,240].map(y=><line key={'y'+y} x1="20" y1={y} x2="300" y2={y}/>)}</g>
    {demo.gear!=='pullup'&&<line x1="24" y1="228" x2="296" y2="228" stroke="var(--line)" strokeWidth="2"/>}
    {(demo.gear==='bench'||demo.gear==='db-bench')&&<g fill="var(--raised)" stroke="var(--muted)" strokeWidth="2"><rect x="114" y="163" width="135" height="10" rx="3"/><path d="M130 173 V227 M231 173 V227 M120 227 H143 M220 227 H244"/></g>}
    {(demo.gear==='rope-press'||demo.gear==='cable-high')&&<g stroke="var(--muted)" strokeLinecap="round" fill="none">
      <path d="M259 222 V38 H211" strokeWidth="5"/><path d={'M '+(demo.gear==='cable-high'?'244 69':'211 38')+' L '+w.join(' ')} strokeWidth="2"/>
      <circle cx={demo.gear==='cable-high'?244:211} cy={demo.gear==='cable-high'?69:38} r="5" strokeWidth="3"/>
    </g>}
    {demo.gear==='pullup'&&<g stroke="var(--muted)" strokeWidth="5" strokeLinecap="round"><path d="M65 242 V38 H255 V242" fill="none"/></g>}
    {showArrow&&<path d={motionPath} stroke="var(--accent)" strokeWidth="2" opacity=".8" fill="none" strokeDasharray="4 5" markerEnd={'url(#'+arrowId+')'}/>}
    {showArrow&&<circle cx={from[0]} cy={from[1]} r="4" fill="none" stroke="var(--accent)" strokeWidth="2"/>}
    {!front&&<g opacity=".48">{leg(hipRight,plus(k,-7,3),plus(a,-7,3),'farleg')}{arm(plus(s,-7,3),plus(e,-7,3),plus(w,-7,3),'fararm')}</g>}
    {leg(hipLeft,k,a,'nearleg')}
    {front&&leg(hipRight,reflected(k),reflected(a),'rightleg')}
    {!front&&<path d={'M'+h.join(' ')+' q-24 2 -32 -11 t-9 -23'} fill="none" stroke="var(--muted)" opacity=".6" strokeWidth="6" strokeLinecap="round"/>}
    <Segment a={h} b={root} width={female?34:38} color={color('chest','back','core')} outline/>
    <Segment a={mid(h,root,.02)} b={mid(h,root,.30)} width={female?38:34} color={color('glutes','core')} outline/>
    {front&&<Segment a={s} b={reflected(s)} width={18} color={color('shoulder','chest','back')} outline/>}
    {arm(s,e,w,'neararm')}
    {front&&arm(reflected(s),reflected(e),reflected(w),'rightarm')}
    <g transform={'translate('+head.join(' ')+')'}>
      <circle cx={front?-16:-13} cy="-1" r="7" fill="var(--raised)" stroke="var(--muted)"/>
      {front&&<circle cx="16" cy="-1" r="7" fill="var(--raised)" stroke="var(--muted)"/>}
      <ellipse cx="0" cy="0" rx="18" ry="19" fill="var(--raised)" stroke="var(--muted)" strokeWidth="2"/>
      <ellipse cx={front?0:7} cy="5" rx="11" ry="10" fill="var(--muted)"/>
      {front?<g fill="var(--surface)"><circle cx="-6" cy="-5" r="2"/><circle cx="6" cy="-5" r="2"/></g>:<circle cx="10" cy="-5" r="2.4" fill="var(--text)"/>}
      <ellipse cx={front?0:10} cy="6" rx="4" ry="2.5" fill="var(--surface)"/>
    </g>
    {demo.gear==='dumbbell'||demo.gear==='hammer'||demo.gear==='db-bench'?<><Weight point={w} vertical={demo.gear==='hammer'}/>{front&&<Weight point={reflected(w)} vertical={demo.gear==='hammer'}/>}</>:null}
    {demo.gear==='bar-curl'&&<g transform={'translate('+w.join(' ')+')'}><circle r="13" fill="var(--raised)" stroke="var(--muted)" strokeWidth="2"/><circle r="4" fill="var(--text)"/></g>}
    {demo.gear==='goblet'&&<g transform={'translate('+w.join(' ')+')'}><path d="M-8 -4 V-10 Q0 -17 8 -10 V-4" stroke="var(--text)" strokeWidth="4" fill="none"/><circle cy="3" r="11" fill="var(--raised)" stroke="var(--muted)" strokeWidth="2"/></g>}
    {['bench','bar-squat','bar-floor','bar-row'].includes(demo.gear)&&<g transform={'translate('+w.join(' ')+')'}><circle r={demo.gear==='bar-floor'?19:14} fill="var(--raised)" stroke="var(--muted)" strokeWidth="2"/><circle r="4" fill="var(--text)"/></g>}
  </svg>;
}
export function ExerciseMotion({exerciseId}:{exerciseId:string}){
  const demo=getDemo(exerciseId);
  const profile=useProfile();
  const settings=useSettings();
  const [playing,setPlaying]=useState(false);
  const [position,setPosition]=useState(0);
  const [speed,setSpeed]=useState(1);
  const [muscles,setMuscles]=useState(true);
  const [trajectory,setTrajectory]=useState(true);
  const [visible,setVisible]=useState(true);
  const clock=useRef(0);
  const host=useRef<HTMLDivElement>(null);
  const reduced=!useMotionAllowed(settings.animation!==false&&!settings.lowEffects);
  useEffect(()=>{
    const onVisibility=()=>{if(document.hidden)setPlaying(false);};
    document.addEventListener('visibilitychange',onVisibility);
    const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{
      const shown=entries[0]?.isIntersecting??true;setVisible(shown);
    },{threshold:.05}):undefined;
    if(host.current)observer?.observe(host.current);
    return()=>{document.removeEventListener('visibilitychange',onVisibility);observer?.disconnect();};
  },[]);
  useEffect(()=>{
    if(!playing||!visible||reduced||!demo||demo.hold)return;
    let id=0,last:number|undefined;
    const frame=(now:number)=>{
      if(last!==undefined)clock.current=(clock.current+Math.min(50,now-last)*speed/2200)%2;
      last=now;setPosition(clock.current<=1?clock.current:2-clock.current);id=requestAnimationFrame(frame);
    };
    id=requestAnimationFrame(frame);
    return()=>cancelAnimationFrame(id);
  },[playing,visible,reduced,demo,speed]);
  if(!demo)return null;
  const seek=(v:number)=>{setPlaying(false);clock.current=v;setPosition(v)};
  return <div ref={host} className="exercise-motion stack">
    <div className="row between"><div><p className="eyebrow">MAKAK MOTION · 2D</p><h3>Демонстрация техники</h3></div><span className="motion-tag">{demo.hold?'Статика':demo.view==='front'?'Спереди':'Сбоку'}</span></div>
    <Scene demo={demo} p={samplePose(demo,position)} showMuscles={muscles} showPath={trajectory} female={profile?.interface==='female'}/>
    {!demo.hold&&<>
      <div className="row workout-actions">
        <button type="button" className="btn primary" disabled={reduced} onClick={()=>setPlaying(v=>!v)}>{playing?'Пауза':'Воспроизвести'}</button>
        <button type="button" className="btn" onClick={()=>seek(0)}>Исходное</button><button type="button" className="btn" onClick={()=>seek(1)}>Конечное</button>
        <label className="field motion-speed">Скорость<select value={speed} onChange={e=>setSpeed(Number(e.target.value))}><option value={.5}>0,5×</option><option value={1}>1×</option><option value={1.5}>1,5×</option></select></label>
      </div>
      <label className="field">Положение движения<input type="range" min={0} max={100} step={1} value={Math.round(position*100)} onChange={e=>seek(Number(e.target.value)/100)}/></label>
      {reduced&&<small className="muted">Анимации отключены в приложении или системе. Можно изучать положения вручную.</small>}
    </>}
    <div className="motion-legend row">
      <label className="check"><input type="checkbox" checked={muscles} onChange={e=>setMuscles(e.target.checked)}/> Мышцы</label>
      {!demo.hold&&<label className="check"><input type="checkbox" checked={trajectory} onChange={e=>setTrajectory(e.target.checked)}/> Траектория</label>}
    </div>
    {muscles&&<div className="motion-legend"><span><i className="motion-dot primary"/>{regions[demo.region]}</span>{demo.secondary.length>0&&<span><i className="motion-dot secondary"/>{demo.secondary.map(r=>regions[r]).join(', ')}</span>}</div>}
    <div className="motion-cue"><strong>{demo.hold?'Удержание':position<.5?'Исходное положение':'Рабочее положение'}</strong><p>{demo.cue[demo.hold||position>=.5?1:0]}</p></div>
    <details><summary>Частая ошибка</summary><p>{demo.error}</p></details>
    <small className="muted">Схема иллюстрирует движение, не точную анатомию или обязательную амплитуду. При боли прекратите упражнение. При работе с весом уточните технику у тренера.</small>
  </div>;
}

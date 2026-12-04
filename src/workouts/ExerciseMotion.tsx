import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowUpToLine, Pause, Play, RotateCw, Scan } from 'lucide-react'
import { useProfile, useSettings } from '../profile'
import { useMotionAllowed } from '../uiMotion'
import type { Studio, StudioView } from './studio/scene'
import { routineFor } from './studio/routines'
import { previewStyle } from './studio/visuals'
import type { Exercise } from './catalog'

export function ExerciseMotion({ exercise }: { exercise: Exercise }) {
  const routine=routineFor(exercise.id)
  const persona=useProfile()?.interface
  const settings=useSettings()
  const enabled=useMotionAllowed(settings.animation!==false&&!settings.lowEffects)
  const [playing,setPlaying]=useState(false)
  const [progress,setProgress]=useState(0)
  const [speed,setSpeed]=useState(1)
  const [highlight,setHighlight]=useState(true)
  const [view,setView]=useState<StudioView>('angled')
  const [ready,setReady]=useState(false)
  const [unavailable,setUnavailable]=useState(false)
  const [visible,setVisible]=useState(true)
  const [requested,setRequested]=useState(false)
  const elapsed=useRef(0)
  const scrub=useRef(0)
  const host=useRef<HTMLDivElement>(null)
  const canvas=useRef<HTMLCanvasElement>(null)
  const saved=useRef<Studio | undefined>(undefined)

  useEffect(()=>{
    const onVisibility=()=>{if(document.hidden)setPlaying(false)}
    document.addEventListener('visibilitychange',onVisibility)
    const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{
      const showing=entries[0]?.isIntersecting??true
      setVisible(showing)
      if(showing)setRequested(true)
    },{threshold:.05}):undefined
    if(host.current)observer?.observe(host.current)
    if(!observer)setRequested(true)
    return()=>{document.removeEventListener('visibilitychange',onVisibility);observer?.disconnect()}
  },[])

  useEffect(()=>{
    if(!canvas.current||!host.current||!routine||!requested)return
    const node=canvas.current
    const viewport=host.current
    let disposed=false
    let owned:Studio | undefined
    let observer:ResizeObserver | undefined
    const lost=(event:Event)=>{
      event.preventDefault()
      if(disposed)return
      setPlaying(false);setReady(false);setUnavailable(true)
    }
    node.addEventListener('webglcontextlost',lost)
    void import('./studio/scene').then(({createStudio})=>{
      if(disposed)return
      const renderer=owned=createStudio(node)
      renderer.load(routine,persona==='female',exercise.muscle,true)
      const resize=()=>{
        renderer.resize(viewport.clientWidth,viewport.clientHeight,window.devicePixelRatio)
        renderer.draw(scrub.current)
      }
      observer=new ResizeObserver(resize)
      observer.observe(viewport)
      resize()
      saved.current=renderer
      setReady(true)
      setUnavailable(false)
    }).catch(()=>{
      if(!disposed){setUnavailable(true);setPlaying(false)}
    })
    return()=>{
      disposed=true
      observer?.disconnect()
      node.removeEventListener('webglcontextlost',lost)
      owned?.dispose()
      if(saved.current===owned)saved.current=undefined
    }
    // Suspend rendering when scrolled away; keep the initialized context.
    // The enabled animation state below uses visibility independently.
  },[routine,persona,exercise.muscle,requested])

  useEffect(()=>{
    if(!ready||!visible||!saved.current)return
    saved.current.selectView(view)
    saved.current.colorMuscles(highlight)
    saved.current.draw(scrub.current)
  },[ready,visible,view,highlight])

  useEffect(()=>{
    if((!ready&&!unavailable)||!enabled||!playing||!visible||!routine||routine.hold)return
    let frame=0,last:number|undefined, painted=0
    const cycle=routine.duration ?? 3.4
    const play=(now:number)=>{
      if(last!==undefined)elapsed.current=(elapsed.current+Math.min(60,now-last)*speed/(cycle*1000))%1
      last=now
      if(now-painted>=30){
        const pct=routine.movement==='gait' ? elapsed.current : 1-Math.abs(2*elapsed.current-1)
        scrub.current=pct
        saved.current?.draw(pct)
        setProgress(Math.round(pct*100))
        painted=now
      }
      frame=requestAnimationFrame(play)
    }
    frame=requestAnimationFrame(play)
    return()=>cancelAnimationFrame(frame)
  },[enabled,playing,visible,ready,routine,speed,unavailable])

  if(!routine)return null
  function go(percent:number) {
    setPlaying(false)
    scrub.current=percent/100
    elapsed.current=routine?.movement==='gait'?percent/100:percent/200
    setProgress(percent)
    saved.current?.draw(scrub.current)
  }

  return <section className="studio stack" aria-label="Демонстрация упражнения">
    <div className="row between studio-heading">
      <h2>Демонстрация техники</h2>
      <button className="btn studio-view" type="button" disabled={!ready||unavailable}
        onClick={()=>setView(value=>value==='angled'?'side':value==='side'?'front':'angled')}>
        <RotateCw aria-hidden size={16}/> {view==='front'?'Спереди':view==='side'?'Сбоку':'Под углом'}
      </button>
    </div>
    <div ref={host} className="studio-stage">
      {!ready&&<span className="studio-poster" aria-hidden style={previewStyle(exercise.id,unavailable||progress>0?progress:undefined)}/>}
      <canvas ref={canvas} className={ready?'studio-canvas ready':'studio-canvas'} role="img" aria-label={`3D-демонстрация. ${exercise.name}`}/>
      {!routine.hold&&(ready||unavailable)&&enabled&&!playing&&progress===0&&<button type="button" aria-label="Запустить демонстрацию" className="studio-overlay-play" onClick={()=>setPlaying(true)}><Play size={24} fill="currentColor" aria-hidden/></button>}
      {routine.hold&&<span className="studio-frame-label">Статическое положение</span>}
    </div>
    {!routine.hold&&<>
      <div className="studio-transport">
        <button type="button" className="btn primary" disabled={!enabled} onClick={()=>setPlaying(value=>!value)}>
          {playing&&enabled?<Pause size={17} aria-hidden/>:<Play size={17} aria-hidden/>}{playing&&enabled?'Пауза':'Воспроизвести'}
        </button>
        <button type="button" className="btn studio-endpoint" onClick={()=>go(0)}><ArrowUpToLine size={17} aria-hidden/>Исходное</button>
        <button type="button" className="btn studio-endpoint" onClick={()=>go(100)}><ArrowDownToLine size={17} aria-hidden/>Конечное</button>
        <label className="field studio-speed">Скорость<select value={speed} onChange={event=>setSpeed(Number(event.target.value))}>
          <option value={.5}>0,5×</option><option value={1}>1×</option><option value={1.5}>1,5×</option>
        </select></label>
      </div>
      <label className="field studio-scrub">Положение движения<input type="range" min={0} max={100} value={progress} onChange={event=>go(Number(event.target.value))}/></label>
    </>}
    <div className="row between studio-meta">
      <span><i aria-hidden/>{exercise.muscle}{exercise.secondary&&` · ${exercise.secondary}`}</span>
      <label className="check"><input type="checkbox" checked={highlight} onChange={event=>setHighlight(event.target.checked)}/> Мышцы</label>
    </div>
    {!enabled&&!routine.hold&&<small className="muted">Автовоспроизведение отключено. Кадры можно листать вручную.</small>}
    {unavailable&&<small className="muted"><Scan size={14} aria-hidden/> На этом устройстве показаны кадры демонстрации.</small>}
  </section>
}

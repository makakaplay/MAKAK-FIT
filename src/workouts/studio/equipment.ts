import { Group, type Vector3 } from 'three'
import { alignRod, block, material, oval, rod } from './mesh'
import { poseFor, sides, v, type RigPose } from './poses'
import type { Routine } from './routines'

type Contacts = { wrists: Vector3[]; ankles: Vector3[]; elbows: Vector3[]; knees: Vector3[] }
const zAxis = v(0,0,1)

export function makeEquipment(group: Group, routine: Routine) {
  const {movement:m, equipment:e, variant:k=''}=routine
  const pad=material(0x38485c,.78)
  const trim=material(0x627590,.56)
  const frame=material(0x70849b,.49,.30)
  const steel=material(0x99a9b5,.36,.32)
  const black=material(0x283345,.76)
  const weight=material(0x435569,.48)
  const grip=material(0x262b35,.57)
  const ring=material(0xe89977,.48,.12)
  const cable=material(0x677488,.66)
  const band=material(0xda7561,.66)
  const moving: ((p: RigPose, end: Contacts)=>void)[]=[]
  const start=poseFor(routine,0)
  const tube=(a:Vector3,b:Vector3,r=.033)=>rod(group,frame,a,b,r)
  const bar=(a:Vector3,b:Vector3,r=.024)=>rod(group,steel,a,b,r)
  function plank(a:Vector3,b:Vector3,width:number){
    const mid=a.clone().lerp(b,.50), direction=b.clone().sub(a)
    const panel=block(group,pad,v(width,.105,direction.length()),mid)
    panel.quaternion.setFromUnitVectors(zAxis,direction.normalize())
    block(group,black,v(.097,Math.max(.06,mid.y-.08),.09),v(mid.x,Math.max(.06,mid.y-.08)*.5,mid.z))
    block(group,frame,v(width+.08,.055,.12),v(mid.x,.04,mid.z))
    return panel
  }
  function platform(y:number,z:number,width=.80,length=.44){
    if(y<.09)return
    block(group,pad,v(width,.11,length),v(0,y-.06,z))
    for (const s of sides) {
      block(group,frame,v(.06,y-.08,.09),v(s*(width*.38),(y-.08)*.50,z))
      block(group,black,v(.16,.045,length),v(s*width*.38,.026,z))
    }
  }
  function benchFrom(p: RigPose, kind: 'back'|'chest') {
    const sign=kind==='chest'?1:-1
    const normal=p.lateral.clone().cross(p.spine).normalize()
    const base=p.hip.clone().addScaledVector(normal,.15*sign)
    const a=base.clone().addScaledVector(p.spine,-.13)
    const b=base.clone().addScaledVector(p.spine,.71)
    plank(a,b,.38)
  }
  if(m==='bench' && k!=='floor' || m==='pullover' || m==='fly' && k==='bench' || m==='extension'&&k==='bench') benchFrom(start,'back')
  if(m==='row'&&k==='chest'||m==='curl'&&k==='spider') benchFrom(start,'chest')
  if(m==='curl' && (k==='incline'||k==='concentration'||k==='preacher')) {
    platform(.52,-.08,.46,.39)
    if(k==='incline') benchFrom(start,'back')
    if(k==='preacher') plank(v(0,.92,.16),v(0,.79,.50),.50)
  }
  if(m==='row'&&k==='support' || m==='kickback') platform(.66,.32,.50,.92)
  if(m==='row'&&k==='seated'||m==='overheadPress'&&k==='seated'||m==='pulldown'&&k!=='kneel'||m==='chestPress'&&k==='seated'||m==='fly'&&k==='seated'||m==='rearFly'&&k==='seated'){
    platform(start.hip.y-.085,start.hip.z,.52,.49)
    if(m==='overheadPress'||m==='chestPress'||m==='fly') benchFrom(start,'back')
    if(m==='pulldown') bar(v(-.30,.72,.26),v(.30,.72,.26),.072)
  }
  if(m==='bridge'&&k==='thrust') platform(.54,-.54,.72,.40)
  if(m==='squat'&&k==='box') platform(.51,-.39,.65,.56)
  if(m==='squat'&&k==='heels'||m==='lunge'&&k==='heels'){
    const z=m==='squat'?0:.445
    block(group,trim,v(.70,.10,.27),v(0,.055,z),-.24)
  }
  if(m==='squat'&&k==='wall'||m==='wallSlide'||m==='calf'&&k==='wall') {
    const back=m==='squat'?-.52:.38
    const screen=material(0x7790a9)
    screen.transparent=true;screen.opacity=.22;screen.depthWrite=false
    block(group,screen,v(.86,2.24,.054),v(0,1.12,back)).renderOrder=1
    for(const s of sides)tube(v(s*.42,.03,back),v(s*.42,2.24,back),.015)
  }
  if(m==='pushup'){
    if(k==='incline'&&e!=='rings') platform(.50,.48,.94,.46)
    if(k==='decline') platform(.47,-.98,.70,.42)
    if(k==='deficit') for(const s of sides) {
      tube(v(s*.29,.16,.28),v(s*.29,.16,.67))
      tube(v(s*.29,.16,.30),v(s*.29,.04,.30))
      tube(v(s*.29,.16,.65),v(s*.29,.04,.65))
    }
  }
  if(m==='lunge'&&k==='bulgarian') platform(.45,-.66,.71,.45)
  if(m==='crunch'&&k==='decline') {
    plank(v(0,.16,-.65),v(0,.68,.53),.52)
    bar(v(-.25,.78,.62),v(.25,.78,.62),.062)
  }

  const assisted=k.startsWith('assisted')
  const rack=m==='pullup'||m==='hangRaise'&&k!=='captain'||m==='invertedRow'&&e!=='rings'||e==='rings'||e==='smith'||m==='bench'&&e==='bar'&&k!=='floor'
  if(rack){
    const low=m==='invertedRow'
    const bench=m==='bench'
    const height=low?1.03:bench&&e==='bar'?1.66:2.41
    const z=m==='invertedRow'?-.49:bench?-.62:-.017
    for(const s of sides){
      tube(v(s*.58,.06,z),v(s*.58,height+.02,z),.046)
      block(group,black,v(.14,.08,.72),v(s*.58,.04,z))
      if(e==='smith') bar(v(s*.50,.12,z+.14),v(s*.50,height,z+.14),.017)
      if(bench) tube(v(s*.58,1.20,z),v(s*.48,1.20,z+.22))
    }
    const neutral=k.includes('neutral')
    if(!bench&&e!=='smith'&&e!=='rings'&& !neutral) bar(v(-.58,height,z),v(.58,height,z),.025)
    if(neutral) {
      const spacing=routine.grip??.22
      for(const s of sides) bar(v(s*spacing,height,-.12),v(s*spacing,height,.28),.026)
      tube(v(-.58,height,-.12),v(.58,height,-.12))
    }
    if(assisted) {
      const cushion=block(group,pad,v(.53,.095,.35),v(0,.74,-.23))
      moving.push((_p,c)=>{cushion.position.y=(c.ankles[0].y+c.ankles[1].y)/2+.14})
    }
    if(k==='band') {
      const elastic=rod(group,band,v(),v(),.017)
      moving.push((p,c)=>alignRod(elastic,v(.14,height,z),c.ankles[0].clone().lerp(c.ankles[1],.5),.016))
    }
  }
  if(e==='rings'){
    const height=m==='pushup'?.50:m==='invertedRow'?1.03:1.02
    for(const s of sides){
      const offset=s*(routine.grip??.29)
      const z=m==='pushup'?.49:m==='invertedRow'?-.49:-.04
      const center=v(offset,height+.08,z)
      for(let j=0;j<20;j++){
        const point=(i:number)=>center.clone().add(v(.083*Math.cos(i/20*2*Math.PI),.085*Math.sin(i/20*2*Math.PI),0))
        rod(group,ring,point(j),point(j+1),.012)
      }
      tube(center.clone().add(v(0,.085,0)),v(offset,2.42,z),.010)
    }
  }
  if(m==='dip'&&e!=='rings'||m==='hangRaise'&&k==='captain') {
    const height=m==='hangRaise'?1.64:k==='bench'?.59:1.02
    if(k==='bench') platform(.58,-.12,.79,.43)
    else for(const s of sides){
      const x=s*.305
      tube(v(x,.05,-.46),v(x,height,-.46),.045)
      bar(v(x,height,-.49),v(x,height,.30),.031)
      block(group,frame,v(.125,.065,.69),v(x,.04,-.20))
      if(m==='hangRaise') block(group,pad,v(.15,.06,.37),v(x,height+.012,-.16))
    }
  }
  if(e==='machine' && (m==='legExtension'||m==='legCurl'||m==='abduction'||m==='calf'||m==='crunch')){
    if(m==='legCurl'&&k==='lying') platform(.53,.02,.57,1.27)
    else if(k!=='standing'&&!(m==='calf'&&k!=='seated')) {
      platform(.52,start.hip.z,.55,.50)
      const z=start.hip.z-.25
      block(group,pad,v(.41,.44,.085),v(0,.81,z),-.13)
      tube(v(0,.04,z),v(0,.97,z))
    }
    for(const s of sides){
      const x=s*.32
      tube(v(x,.08,-.43),v(x,.09,.74),.040)
      tube(v(x,.09,.15),v(x,.62,.15),.041)
    }
    const lever = rod(group,frame,v(),v(),.037)
    const roller = rod(group,pad,v(),v(),.064)
    moving.push((_p,c)=>{
      const a=c.ankles[0].clone(),b=c.ankles[1].clone()
      const z=(a.z+b.z)/2+(m==='legExtension'?.065:0)
      const y=(a.y+b.y)/2+(m==='legCurl'?.09:.055)
      alignRod(roller,v(-.33,y,z),v(.33,y,z),.063)
      alignRod(lever,v(.32,.54,.15),v(.32,y,z),.032)
    })
  }
  if(e==='sled'){
    const hack=k==='hack'
    const low=v(0,.46,-.30)
    const high=v(0,1.56,1.05)
    for (const s of sides){
      const shift=v(.57*s,0,0)
      tube(low.clone().add(shift),high.clone().add(shift),.043)
      tube(v(.57*s,.06,1.03),v(.57*s,1.56,1.03),.045)
      tube(v(.57*s,.06,-.57),v(.57*s,.06,1.13),.04)
    }
    if(hack) platform(.19,.28,.84,.57)
    else{
      platform(.36,-.56,.54,.47)
      benchFrom(start,'back')
    }
    const carriage=block(group,trim,v(.76,.11,.39),v(),-.72)
    const load=rod(group,weight,v(),v(),.103)
    moving.push((p,c)=>{
      const anchor=hack?p.hip.clone().add(v(0,.30,-.20)):c.ankles[0].clone().add(v(.19,.05,.12))
      carriage.position.copy(anchor)
      alignRod(load,anchor.clone().add(v(-.51,-.06,.02)),anchor.clone().add(v(.51,-.06,.02)),.093)
    })
  }
  if(m==='gait'&&k==='tread'){
    platform(.235,0,.90,1.64)
    block(group,grip,v(.63,.04,1.53),v(0,.232,0))
    for(const s of sides)tube(v(s*.42,.18,.58),v(s*.42,1.35,.67),.038)
    block(group,black,v(.71,.095,.21),v(0,1.35,.66),-.14)
  }

  const machineArms=e==='machine'&&['chestPress','fly','overheadPress','rearFly','row','curl'].includes(m)
  if(e==='cable'||e==='band'||machineArms){
    const behind = m==='fly'||m==='chestPress'||m==='extension'||k==='behind'||k==='through'
    const foot=m==='lateralRaise'||m==='frontRaise'||m==='hipKick'||m==='abduction'||m==='curl'
    const wide = m==='fly'||m==='lateralRaise'||m==='rearFly'
    const y = foot ? .18 : m==='pulldown'||m==='straightPull'||m==='pushdown'||m==='crunch' ? 2.19 : m==='row'&&k==='seated'?.56 : k==='high'?1.91:k==='low'?.28:1.46
    const z = behind ? -.70 : m==='pallof'? .12 : .80
    const anchors = sides.map(s=>v(m==='pallof'?.83:wide?s*.78:s*.16,y,z))
    const poles = m==='pallof'?[.83]:wide?[-.82,.82]:[0]
    for(const x of poles){
      if(e==='band'){
        if(!foot&&m!=='overheadPress')tube(v(x,.07,z),v(x,y+.12,z),.036)
        continue
      }
      tube(v(x,.05,z+.03),v(x,Math.max(1.95,y+.12),z+.03),.036)
      block(group,frame,v(.30,.075,.49),v(x,.055,z))
      for(let j=0;j<6;j++)block(group,black,v(.20,.045,.23),v(x,.18+j*.054,z+.025))
      oval(group,steel,v(.052,.052,.030),v(x,y,z))
    }
    const combinedBar=e==='cable'&&m==='pulldown'&&!routine.unilateral
    const cables=sides.map(()=>rod(group,e==='band'?band:cable,v(),v(),.008))
    const grips=sides.map(()=>rod(group,grip,v(),v(),.019))
    moving.push((_p,c)=>{
      const joints=m==='hipKick'||m==='abduction'?c.ankles:c.wrists
      if(combinedBar) {
        const center=joints[0].clone().lerp(joints[1],.5)
        const axis=joints[1].clone().sub(joints[0]).normalize()
        alignRod(grips[0],joints[0].clone().addScaledVector(axis,-.06),joints[1].clone().addScaledVector(axis,.06),.018)
        alignRod(cables[0],v(0,y,z),center,.006)
        cables[1].visible=false
        grips[1].visible=false
        return
      }
      for(let i=0;i<2;i++){
        cables[i].visible=!routine.unilateral||i===0
        grips[i].visible=cables[i].visible
        const local=e==='band'&&m==='overheadPress'?v(sides[i]*.21,.08,0)
          :e==='band'&&m==='rearFly'?joints[1-i]:anchors[i]
        alignRod(cables[i],local,joints[i],e==='band'?.013:.006)
        alignRod(grips[i],joints[i].clone().add(v(-.055,0,.02)),joints[i].clone().add(v(.055,0,.02)),.023)
      }
    })
  }

  if(e==='bar'||e==='smith'||e==='db'||e==='kb'||e==='landmine'){
    const barbell=(e==='bar'||e==='smith')&&k!=='plate'
    const amount=e==='db'||e==='kb'?2:1
    const items=Array.from({length:amount},()=>new Group())
    for(const item of items) group.add(item)
    items.forEach(item=>{
      if(k==='plate'){rod(item,weight,v(0,0,-.045),v(0,0,.045),.146);return}
      if(e==='kb'){
        oval(item,weight,v(.104,.095,.101),v(0,-.106,0))
        for(const s of sides)rod(item,grip,v(s*.064,-.074),v(s*.049,0),.017)
        rod(item,grip,v(-.053,0),v(.053,0),.017)
        return
      }
      if(e==='landmine'){
        rod(item,steel,v(0,0,0),v(0,-1.47,0),.022)
        rod(item,weight,v(0,-.23,0),v(0,-.11,0),.127)
        return
      }
      const span=barbell?.78:.16
      const radius=barbell?.128:.084
      rod(item,steel,v(-span,0,0),v(span,0,0),barbell?.016:.024)
      for(const s of sides){
        const edge=barbell?.60:.088
        rod(item,weight,v(s*edge,0,0),v(s*(span-.024),0,0),radius)
        rod(item,black,v(s*(span-.034),0,0),v(s*(span-.015),0,0),radius*.91)
        rod(item,trim,v(s*(span-.025),0,0),v(s*span,0,0),radius*.49)
      }
    })
    moving.push((p,c)=>{
      for(let i=0;i<items.length;i++){
        const item=items[i]
        const common=e==='kb'&&m!=='overheadPress'||e==='db'&&m==='pullover'||e==='landmine'&&!routine.unilateral||barbell||k==='plate'
        item.visible=i===0||!(common||routine.unilateral)
        if(!item.visible)continue
        item.position.copy(common?c.wrists[0].clone().lerp(c.wrists[1],.5):c.wrists[i])
        if(m==='bridge')item.position.set(0,p.hip.y+.135,p.hip.z+.05)
        if(k==='neutral'||k==='hammer'||k==='cross') item.rotation.y=Math.PI/2
        if(k==='arnold')item.rotation.y=(item.position.y-p.hip.y)*1.5
        if(e==='landmine') item.quaternion.setFromUnitVectors(v(0,-1,0),v(.14,.08,.98).sub(item.position).normalize())
        if(barbell && m!=='bridge')item.quaternion.setFromUnitVectors(v(1,0,0),c.wrists[1].clone().sub(c.wrists[0]).normalize())
      }
    })
  }
  if(k==='weighted'){
    const disc=rod(group,weight,v(),v(),.16)
    moving.push((p)=>{const a=p.hip.clone().add(v(0,m==='pullup'?-.30:.16,m==='pullup'?.12:0));alignRod(disc,a,a.clone().add(v(0,.06,0)),.15)})
  }
  if(k==='rope'&&e==='cable'){
    const ropes=sides.map(()=>rod(group,grip,v(),v(),.020))
    moving.push((_p,c)=>{const top=c.wrists[0].clone().lerp(c.wrists[1],.5).add(v(0,.20,.02)); ropes.forEach((rope,i)=>alignRod(rope,top,c.wrists[i],.016))})
  }
  if(m==='pallof' && e==='band') for(const s of sides)tube(v(.78+.02*s,.05,.06),v(.78+.02*s,1.70,.06),.022)
  return (pose: RigPose, contacts: Contacts)=>{ for(const update of moving)update(pose,contacts) }
}

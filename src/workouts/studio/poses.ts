import { Vector3 } from 'three'
import type { Routine } from './routines'

export const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
const pair = (width: number, y: number, z: number) => [v(-width, y, z), v(width, y, z)] as const
const radians = (degrees: number) => degrees * Math.PI / 180
const mix = (start: number, end: number, t: number) => start + (end - start) * t
type Side = -1 | 1
export const sides = [-1, 1] as const
type TargetPair = readonly [Vector3, Vector3]
export type RigPose = {
  hip: Vector3
  spine: Vector3
  lateral: Vector3
  shoulderLift: number
  hands: TargetPair
  feet: TargetPair
  elbow: TargetPair
  knee: TargetPair
}
const torso = (pitch: number) => v(0, Math.cos(radians(pitch)), Math.sin(radians(pitch)))
const restingHands = (hip: Vector3, width = .30) => pair(width, hip.y - .13, hip.z + .04)
const stance = (width = .20, z = 0, y = .095) => pair(width, y, z)
const elbowOut = [v(-.8, -.6, 0), v(.8, -.6, 0)] as const
const elbowsBack = [v(-.38, -.22, -1), v(.38, -.22, -1)] as const
const elbowsFront = [v(-.35, -.30, 1), v(.35, -.30, 1)] as const
const knees = [v(-.13, .08, 1), v(.13, .08, 1)] as const
function create(hip: Vector3, pitch: number, hands = restingHands(hip), feet = stance(), elbow = elbowsBack, knee = knees, shoulderLift = 0): RigPose {
  return { hip, spine: torso(pitch), lateral: v(1), hands, feet, elbow, knee, shoulderLift }
}
function one(hands: TargetPair, hip: Vector3, unilateral?: boolean): TargetPair {
  return unilateral ? [hands[0], restingHands(hip)[1]] : hands
}
function degreesArm(side: Side, shoulder: Vector3, angle: number, radius: number, plane: 'front' | 'side') {
  const phi = radians(angle)
  return shoulder.clone().add(plane === 'side'
    ? v(side * Math.sin(phi) * radius, -Math.cos(phi) * radius, .055)
    : v(side * .01, -Math.cos(phi) * radius, Math.sin(phi) * radius))
}
const deltoids = (hip: Vector3, pitch: number) => pair(.245, hip.y + torso(pitch).y * .54, hip.z + torso(pitch).z * .54)

export function startToEnd(progress: number, pause: boolean) {
  const raw = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0
  return pause && raw > .78 ? 1 : (1 - Math.cos(Math.PI * Math.min(1, raw / (pause ? .78 : 1)))) / 2
}

// Motion variants have explicit equipment/contact geometry. Their joint chains
// use fixed limb lengths, with two-bone solves for planted feet and hand grips.
export function poseFor(routine: Routine, progress: number): RigPose {
  const m = routine.movement
  const k = routine.variant ?? ''
  const t = routine.hold ? 1 : startToEnd(progress, Boolean(routine.pause))
  const width = routine.grip ?? .33
  const solo = routine.unilateral
  const hip = v(0, 1.04, 0)
  switch (m) {
    case 'bench': {
      const floor = k === 'floor'
      const pitch = -90 + (routine.incline ?? 0)
      hip.set(0, floor ? .16 : .60, .12)
      const [shoulder] = deltoids(hip, pitch)
      const handY = shoulder.y + mix(.63, .21, t)
      const handZ = shoulder.z + mix(.04, .20, t)
      const handWidth = (routine.equipment === 'db' ? mix(k === 'neutral' ? .26 : .30, .40, t) : width)
      const hands = pair(handWidth, handY, handZ)
      if (solo) hands[1].set(.30, hip.y + .085, hip.z + .035)
      return create(hip, pitch, hands, stance(.24, floor ? .64 : .55), elbowOut)
    }
    case 'chestPress': {
      const seated = k === 'seated'
      hip.set(0, seated ? .61 : 1.02, -.14)
      const reach = mix(.23, .62, t)
      return create(hip, seated ? -12 : 12, pair(mix(.37, .25, t), hip.y + .44, hip.z + reach), seated ? stance(.26, .38) : [v(-.23,.095,.35),v(.23,.095,-.37)], elbowOut)
    }
    case 'fly':
    case 'pullover': {
      const bench = k === 'bench' || m === 'pullover'
      const seated = k === 'seated'
      if (bench) {
        const pitch = -90 + (routine.incline ?? 0)
        hip.set(0,.60,.12)
        const [shoulder] = deltoids(hip, pitch)
        if (m === 'pullover') {
          const bend = radians(mix(4, 107, t))
          return create(hip,pitch,pair(.145,shoulder.y + .60*Math.cos(bend),shoulder.z - .59*Math.sin(bend)),stance(.24,.56),elbowsFront)
        }
        const spread = radians(mix(8, 83, t))
        return create(hip,pitch,pair(.18 + .52*Math.sin(spread),shoulder.y + .58*Math.cos(spread),shoulder.z + .10),stance(.24,.55),elbowOut)
      }
      hip.set(0,seated ? .57 : 1.00,-.05)
      const y = hip.y + (k === 'low' ? mix(.12,.6,t) : k === 'high' ? mix(.68,.27,t) : .48)
      return create(hip, seated ? 0 : 13,pair(mix(.75,.085,t),y,mix(.16,.59,t)),seated ? stance(.24,.35):[v(-.22,.095,.29),v(.22,.095,-.27)],elbowOut)
    }
    case 'pushup':
    case 'invertedRow': {
      if (m === 'invertedRow') {
        hip.set(0,mix(.36,.66,t),.18)
        return create(hip,-mix(56,63,t),pair(routine.grip??.29,1.03,-.49),stance(.22,.99),elbowsBack)
      }
      const incline = k === 'incline'
      const decline = k === 'decline'
      const feetY = decline ? .50 : .14
      const handsY = incline ? .50 : k === 'deficit' ? .21 : .08
      const hands = pair(routine.grip??.29,handsY,k==='pike'?.78:.49)
      if (k === 'pike') {
        hip.set(0,mix(.82,.77,t),-.15)
        return create(hip,mix(127,147,t),hands,stance(.22,-.65,feetY),elbowOut)
      }
      const ankleZ = -.98
      const height = incline ? mix(.72,.60,t) : decline ? mix(.62,.44,t)
        : k === 'scapula' ? mix(.49,.45,t) : mix(.49,.29,t)
      const rise = height-feetY
      const run = Math.sqrt(.99*.99-rise*rise)
      // Keep ankles, hips and shoulders aligned throughout regular push-ups.
      hip.set(0,height,ankleZ+run)
      const pitch = Math.atan2(run,rise)*180/Math.PI
      return create(hip,pitch,hands,stance(.22,ankleZ,feetY),elbowOut)
    }

    case 'dip': {
      const bench = k === 'bench'
      const lean = k === 'lean'
      const height = bench ? mix(.47,.31,t) : mix(1.13,.77,t)
      hip.set(0,height,bench ? .19 : -.22)
      return create(hip,lean ? mix(13,25,t) : 5,pair(.305,bench ? .62 : 1.02,bench ? -.05 : -.04),
        bench ? stance(.22,.82) : stance(.17,mix(-.43,-.51,t),height-.60),elbowsBack)
    }
    case 'pullup':
    case 'hangRaise': {
      const raising = m === 'hangRaise'
      const height = raising ? 1.25 : k === 'scapula' ? mix(1.26,1.34,t) : mix(1.27,1.71,t)
      const neutral = k.includes('neutral')
      const captain = k === 'captain'
      hip.set(0,captain ? 1.13 : height,raising ? .01 : -.09)
      const feet = raising
        ? stance(.15,mix(-.09,k === 'straight' ? .77 : .49,t),mix(hip.y-.88,k === 'straight' ? hip.y-.13 : hip.y-.37,t))
        : stance(.16,k.startsWith('assisted') || k === 'band' ? -.32 : -.10,height-.84)
      return create(hip,raising ? -5 : mix(-2,-13,t),pair(routine.grip ?? .38,captain ? 1.65 : 2.41,neutral||captain ? .16 : .02),feet,elbowOut)
    }
    case 'pulldown': {
      hip.set(0,k === 'kneel' ? .61 : .63,-.09)
      const hands = pair(routine.grip ?? .42,mix(1.78,1.185,t),mix(.21,.19,t))
      return create(hip,mix(-3,-13,t),one(hands,hip,solo),k === 'kneel' ? stance(.21,-.45,.14) : stance(.24,.45),elbowOut)
    }
    case 'straightPull': {
      const angle = radians(mix(132,12,t))
      const [sh] = deltoids(hip,20)
      return create(hip,20,pair(.27,sh.y-.64*Math.cos(angle),sh.z+.62*Math.sin(angle)),stance(.23),elbowsFront)
    }
    case 'row': {
      const seated = k === 'seated'
      const chest = k === 'chest'
      const high = k === 'high' || k === 'face'
      const supported = k === 'support'
      hip.set(0, seated ? .60 : chest ? (routine.incline === 90 ? .75 : .58) : high ? 1.02 : supported ? .93 : .98, k === 'side' ? -.21 : -.21)
      const pitch = seated ? mix(8,-5,t) : chest ? routine.incline ?? 48 : high ? 1 : routine.incline ?? 56
      const [sh] = deltoids(hip,pitch)
      const y = high ? mix(sh.y+.03,sh.y+(k==='face'?.065:-.05),t) : seated ? mix(.88,.96,t)
        : mix(k === 'floor' ? Math.max(.24,sh.y-.60) : sh.y-.62,sh.y-.18,t)
      const z = high ? mix(sh.z+.62,sh.z+.22,t) : seated ? mix(.52,.10,t) : mix(sh.z+.06,sh.z-.04,t)
      const hands = one(pair(routine.grip ?? .26,y,z),hip,solo)
      if (supported) hands[1].set(.32,.68,.49)
      return create(hip,pitch,hands,seated ? stance(.26,.64,.14) : chest ? stance(.27,-.42) : stance(.24,.03),k==='face' ? elbowOut : elbowsBack)
    }
    case 'overheadPress':
    case 'landminePress': {
      const seated = k === 'seated'
      const floor = k === 'floor'
      const kneel = k === 'kneel'
      const landmine = m === 'landminePress'
      const hipY = floor ? .19 : seated ? .61 : kneel ? .68 : 1.04
      const dip = k === 'dip' ? Math.sin(Math.PI * Math.min(1,t*3))*.11 : 0
      hip.set(0,hipY-dip,0)
      const hands = pair(landmine ? .14 : k === 'arnold' ? mix(.20,.33,t): width, hipY+(landmine?mix(.51,.91,t):mix(.52,1.15,t))-dip, landmine ? mix(.31,.56,t) : mix(.24,.10,t))
      const feet = floor ? stance(.21,.81,.12) : kneel ? [v(-.24,.095,.46),v(.22,.12,-.50)] as const : stance(.23,seated?.39:0)
      return create(hip,landmine ? 12 : -3,one(hands,hip,solo),feet,elbowOut)
    }
    case 'lateralRaise':
    case 'frontRaise': {
      if(k === 'seated') hip.y=.61
      const angle = mix(5,m==='lateralRaise'?89:94,t)
      const shoulders=deltoids(hip,0)
      const hands=sides.map((s,i)=>degreesArm(s,shoulders[i],angle,.61,m==='lateralRaise'?'side':'front')) as unknown as TargetPair
      if(k==='plate') { hands[0].x=-.18; hands[1].x=.18 }
      if(solo) hands[0].x=mix(.13,-.82,t)
      return create(hip,0,one(hands,hip,solo),stance(.23,k==='seated'?.34:0),elbowsFront)
    }
    case 'rearFly': {
      const prone = k.startsWith('prone')
      const centered = k === 'horizontal' || k === 'high' || k === 'seated'
      const pitch = prone ? 90 : centered ? 1 : 61
      hip.set(0,prone?.17:k==='seated'?.59:centered?1.04:.99,-.21)
      const [sh]=deltoids(hip,pitch)
      const hands=pair(mix(.20,k==='prone-y'?.61:.82,t),mix(sh.y-(centered||prone?0:.60),sh.y+(prone?.08:0),t),
        mix(sh.z+(centered?.53:prone?.35:0),sh.z+(k==='prone-y'?.50:k==='prone-t'?0:-.06),t))
      return create(hip,pitch,hands,stance(.21,prone?-.97:.1,prone?.12:.095),elbowOut)
    }
    case 'shrug': return create(hip,1,pair(routine.equipment==='bar'?.26:.32,mix(.89,.99,t),routine.equipment==='bar'?.19:.03),
      stance(.20),elbowsBack,knees,t*.095)
    case 'curl': {
      const seated = ['incline','concentration','preacher','spider'].includes(k)
      const pitch = k==='incline' ? -(routine.incline ?? 31) : k==='spider' ? 45 : k==='concentration'?27:k==='preacher'?14:0
      hip.set(0,seated?.60:1.04,-.05)
      const [shoulder] = deltoids(hip,pitch)
      const anchorY = shoulder.y-(k==='preacher'?.14:k==='concentration'?.36:.32)
      const anchorZ = shoulder.z+(k==='preacher'||k==='concentration'?.25:k==='behind'?-.15:.075)
      const angle = radians(mix(4,k==='reverse'?127:141,t))
      const hands = pair(k==='cross'?mix(.29,.012,t):k==='hammer'?.28:.30,anchorY-.32*Math.cos(angle),anchorZ+.31*Math.sin(angle))
      if (k==='concentration') hands[1].set(.32,.46,.39)
      return create(hip,pitch,solo && k!=='concentration' ? one(hands,hip,true) : hands,stance(seated?.29:.21,seated?.38:.01),elbowsBack)
    }
    case 'pushdown': {
      const angle=radians(mix(114,9,t))
      const hands=pair(k==='rope'?mix(.13,.25,t):solo?.29:.22,1.27-.32*Math.cos(angle),.15+.32*Math.sin(angle))
      return create(hip,7,one(hands,hip,solo),stance(.22),elbowsBack)
    }
    case 'extension': {
      const bench = k==='bench'
      const away = k==='facing-away'
      const pitch = bench ? -90 : away ? 27:0
      hip.set(0,bench?.60:1.04,bench?.11:0)
      const [sh]=deltoids(hip,pitch)
      const bend=radians(mix(105,7,t))
      const hands=pair(solo?.26:.16,sh.y+(bench?.28:.30)+.32*Math.cos(bend),sh.z+ (away?.34:0)-.30*Math.sin(bend))
      return create(hip,pitch,one(hands,hip,solo),stance(.24,bench?.56:0),elbowOut)
    }
    case 'kickback': {
      const pitch = 63
      hip.set(0,.99,-.21)
      return create(hip,pitch,[v(-.30,mix(1.03,1.34,t),mix(.30,-.10,t)),v(.34,.69,.50)],stance(.23),elbowsBack)
    }
    case 'squat': {
      const lowered=mix(1.04,k==='wall'?.56:k==='box'?.61:.59,t)
      hip.set(0,lowered,mix(0,k==='wall'?-.35:-.24,t))
      const pitch=mix(0,k==='wall'?0:36,t)
      const [sh]=deltoids(hip,pitch)
      const front=['front','zercher','goblet'].includes(k)
      const hands = front ? pair(k==='goblet'?.11:.26,sh.y-(k==='zercher'?.27:k==='goblet'?.18:0),sh.z+.19)
        : routine.equipment==='bar'||routine.equipment==='smith' ? pair(.45,sh.y+.03,sh.z-.11)
        : routine.equipment==='db' ? pair(.35,hip.y-.14,hip.z+.04)
        : k==='belt'||k==='wall' ? pair(.28,hip.y+.06,hip.z+.12)
        : pair(.23,hip.y+mix(.13,.47,t),hip.z+mix(.23,.64,t))
      return create(hip,pitch,hands,stance(.28,k==='wall'?.20:0,k==='heels'?.17:.095),front?elbowsFront:elbowsBack)
    }
    case 'lunge':
    case 'sideLunge': {
      if(m==='sideLunge'){
        hip.set(mix(0,-.55,t),mix(1.04,k==='cossack'?.47:.60,t),mix(0,-.26,t))
        return create(hip,mix(0,32,t),pair(.20,hip.y+.29,hip.z+.51),stance(.48))
      }
      const rear = k==='reverse'||k==='curtsy'
      const fixed = ['split','bulgarian','heels'].includes(k)
      hip.set(k==='curtsy'?-.10*t:0,mix(1.03,.62,t),mix(fixed?.15:0,rear?-.30:.21,t))
      const feet = [v(-.23,k==='heels'?.16:.095,rear ? .10 : mix(fixed?.44:.04,.61,t)),
        v(k==='curtsy'?mix(.23,-.33,t):.23,k==='bulgarian'?.48:.12,k==='bulgarian'?-.65:mix(fixed?-.42:0,-.57,t))] as const
      return create(hip,mix(0,13,t),routine.equipment==='landmine'?pair(.11,hip.y+.42,hip.z+.25):restingHands(hip,.32),feet)
    }
    case 'hinge': {
      const heavy = ['floor','sumo','trap'].includes(k)
      const wide = k==='sumo'?.43:.22
      const pitch = mix(0,heavy?69:k==='rack'?42:59,t)
      hip.set(0,mix(1.04,heavy?.65:k==='rack'?.92:.94,t),mix(.01,-.30,t))
      const [sh]=deltoids(hip,pitch)
      let hands=pair(k==='sumo'?.21:k==='through'?.08:width,k==='morning'?sh.y+.04:mix(.94,heavy?.24:k==='rack'?.59:k==='through'?.69:.51,t),k==='morning'?sh.z-.11:mix(.175,k==='through'?-.20:.24,t))
      let feet = stance(wide)
      if(k==='single') {
        feet=[feet[0],v(.19,mix(.095,.88,t),mix(0,-1.11,t))]
        hands=one(hands,hip,true)
      }
      if(k==='kickstand') feet=[feet[0],v(.19,.13,-.36)]
      return create(hip,pitch,hands,feet)
    }
    case 'legPress': {
      const hack = k==='hack'
      if(hack) {
        hip.set(0,mix(1.14,.56,t),mix(-.32,-.55,t))
        return create(hip,-18,pair(.31,hip.y+.51,hip.z+.09),stance(.24,.26,.20),elbowOut)
      }
      hip.set(0,.48,-.52)
      const feet=stance(.23,mix(.34,-.03,t),mix(1.10,.77,t))
      if(solo) feet[1].set(.28,.225,.21)
      if(k==='calf') {feet[0].y=feet[1].y=mix(.96,1.10,t); feet[0].z=feet[1].z=.32}
      return create(hip,-42,pair(.32,.44,-.37),feet,elbowOut,[v(-.12,1,.1),v(.12,1,.1)])
    }
    case 'legExtension':
    case 'legCurl': {
      const lying=k==='lying', standing=k==='standing'
      if(lying) {
        hip.set(0,.62,0)
        return create(hip,90,pair(.27,.53,.66),stance(.16,mix(-.87,-.57,t),mix(.63,.99,t)),elbowsBack,[v(-.05,-1,0),v(.05,-1,0)])
      }
      if(standing) {
        hip.set(0,1.03,0)
        return create(hip,16,pair(.26,1.40,.53),[v(-.19,mix(.1,.62,t),mix(0,-.39,t)),v(.20,.095,.02)],elbowsBack)
      }
      hip.set(0,.61,-.32)
      const kneeY=.56
      const theta=radians(m==='legExtension'?mix(8,87,t):mix(75,-12,t))
      const feet=stance(.22,.18+.44*Math.sin(theta),kneeY-.44*Math.cos(theta))
      if(solo) feet[1].set(.23,.10,.27)
      return create(hip,k==='machine'?-11:-8,pair(.31,.62,-.09),feet,elbowOut,[v(-.1,.07,1),v(.1,.07,1)])
    }
    case 'bridge': {
      const thrust=k==='thrust', frog=k==='frog'
      const base=thrust?.55:.13
      const end=thrust?.60:.51
      hip.set(0,mix(base,end,t),.06)
      const shoulderY=thrust?.60:.14
      const pitch=-90+Math.asin(Math.min(.97,Math.max(-.97,(shoulderY-hip.y)/.54)))*180/Math.PI
      const feet=stance(frog?.09:.25,.59)
      if(solo) feet[1].set(.22,mix(.52,.67,t),mix(.66,.83,t))
      const wrists=thrust ? pair(.20,hip.y+.11,hip.z+.05) : pair(.35,.07,.07)
      return create(hip,pitch,wrists,feet,elbowsFront,[v(frog?-1:-.13,.85,.25),v(frog?1:.13,.85,.25)])
    }
    case 'hipKick': {
      if(k==='standing') {
        hip.set(0,1.01,0)
        return create(hip,22,pair(.23,1.39,.55),[v(-.19,mix(.16,.43,t),mix(-.05,-.72,t)),v(.21,.095,.08)])
      }
      hip.set(0,.56,-.24)
      const left = k==='side' ? v(mix(-.22,-.62,t),mix(.16,.43,t),-.47) : v(-.23,mix(.18,.79,t),mix(-.48,-.68,t))
      return create(hip,86,pair(.25,.08,.33),[left,v(.21,.14,-.69)],elbowsFront,[v(-.15,-1,0),v(.15,-1,0)])
    }
    case 'abduction': {
      const seated=k==='machine'||k==='adduction'
      if(seated) {
        const spread=k==='adduction'?1-t:t
        hip.set(0,.61,-.31)
        return create(hip,-8,pair(.30,.64,.06),stance(mix(.16,.53,spread),mix(.41,.21,spread),.21))
      }
      if(k==='standing') return create(hip,3,pair(.28,1.38,.47),
        [v(mix(-.57,.14,t),.16,.09),v(.25,.095,0)])
      hip.set(0,.27,-.07)
      const pose=create(hip,-88,[v(-.04,.08,-.57),v(.19,.15,-.38)],[
        v(-.03,.13,.71),v(k==='shell'?-.02:.17,mix(.43,.88,t),k==='shell'?.49:.72),
      ],elbowOut,[v(-.12,-.09,.9),v(.6,.9,.13)])
      pose.lateral=v(0,1,0)
      return pose
    }
    case 'calf': {
      const seated=k==='seated'
      const rise=t*.14
      hip.set(0,(seated?.59:k==='wall'?.91:1.03)+rise,0)
      const hands=k==='wall' ? pair(.26,1.38,.49)
        : routine.equipment==='smith' ? pair(.43,hip.y+.53,-.10)
        : seated?pair(.25,hip.y+.10,.35):restingHands(hip)
      const feet=stance(.20,seated?.52:-.02,.105+rise)
      if(solo) feet[1].set(.12,.25+rise,-.21)
      return create(hip,seated?-4:k==='wall'?12:4,hands,feet)
    }
    case 'crunch': {
      if(k==='kneel'||k==='machine') {
        hip.set(0,k==='kneel'?.55:.59,0)
        const pitch=mix(6,63,t), [shoulder]=deltoids(hip,pitch)
        return create(hip,pitch,pair(.23,shoulder.y+.10,shoulder.z+.14),stance(.23,k==='kneel'?-.45:.34,k==='kneel'?.12:.095),elbowsFront)
      }
      const decline=k==='decline'
      hip.set(0,decline?.49:.16,.07)
      const pitch=mix(decline?-108:-88,k==='sit'||decline?-27:-64,t)
      const [sh]=deltoids(hip,pitch)
      const feet=stance(.22,decline?.67:.56,decline?.75:.10)
      if(k==='cycle') {feet[0].set(-.20,mix(.21,.47,t),mix(.89,.44,t));feet[1].set(.20,mix(.47,.21,t),mix(.44,.89,t))}
      return create(hip,pitch,pair(.23,sh.y+.10,sh.z-.14),feet,elbowOut)
    }
    case 'legRaise': {
      hip.set(0,k==='reverse'?mix(.17,.30,t):.17,0)
      const phi=radians(mix(6,86,t))
      return create(hip,-88,pair(.32,.073,.02),stance(.17,.81*Math.cos(phi),.14+.79*Math.sin(phi)),
        elbowsBack,[v(-.13,.82,0),v(.13,.82,0)])
    }
    case 'plank': {
      const side=k.startsWith('side'), reverse=k==='reverse', bear=k==='bear'
      hip.set(0,side?.50:reverse?.62:bear?.58:.57,-.15)
      const hands=pair(.23,k==='row'?.16:k==='taps'||k==='climb'||k==='high'?.085:reverse?.08:.095,reverse?-.47:.47)
      if(k==='taps') hands[0].set(mix(-.23,.24,t),mix(.085,1.0,t),mix(.47,.32,t))
      if(k==='row') hands[0].set(-.30,mix(.16,.63,t),mix(.47,.19,t))
      if(side) hands[1].set(.03,1.05,.05)
      const feet=stance(.19,bear?-.55:reverse?.70:-.98,side?.10:.13)
      if(k==='climb') {feet[0].z=mix(-.98,.02,t);feet[0].y=mix(.13,.24,t)}
      if(k==='side-knees') {feet[0].z=-.67;feet[1].z=-.58}
      const pose=create(hip,reverse?-61:side?67:bear?87:69,hands,feet,elbowsFront)
      if(side) {pose.lateral=v(0,1,0);pose.hands[0].set(0,.10,.45)}
      return pose
    }
    case 'birdDog': {
      const supine=k==='supine'
      hip.set(0,supine?.19:.57,-.18)
      return create(hip,supine?-88:88,[v(-.21,mix(supine?.67:.08,supine?.22:.60,t),mix(supine?-.51:.40,supine?-1.07:.95,t)),v(.24,supine?.72:.08,supine?-.5:.37)],
        [v(-.19,supine?.61:.11,supine?.3:-.7),v(.18,mix(supine?.62:.12,supine?.20:.59,t),mix(supine?.32:-.62,supine?.79:-1.03,t))])
    }
    case 'pallof':return create(hip,2,pair(.072,1.39,mix(.21,.62,t)),stance(.29),elbowOut)
    case 'sideBend': {
      const position=create(hip,0,[v(-.34-t*.07,.91-t*.13,.05),v(.32,.94,.06)],stance(.24))
      position.spine=v(-t*.30,1,0).normalize()
      position.lateral=v(1,t*.30,0).normalize()
      return position
    }
    case 'jack': {
      hip.y=1.02+Math.sin(Math.PI*t)*.12
      const shoulders=deltoids(hip,0)
      const hands=[degreesArm(-1,shoulders[0],mix(8,168,t),.60,'side'),degreesArm(1,shoulders[1],mix(8,168,t),.60,'side')] as const
      return create(hip,2,hands,stance(mix(.12,.41,t),0,.095+Math.sin(Math.PI*t)*.10),elbowOut)
    }
    case 'gait': {
      const running=['tread','run'].includes(k)
      const angle=progress*2*Math.PI
      const step=Math.sin(angle)
      const offset=running?.23:0
      hip.set(0,1.02+Math.abs(Math.cos(angle))*(running?.11:.034)+offset,0)
      return create(hip,running?13:2,
        [v(-.30,hip.y-.14+(running?.33:0),.06-step*(running?.29:.17)),v(.30,hip.y-.14+(running?.33:0),.06+step*(running?.29:.17))],
        [v(-.16,.095+offset+Math.max(0,Math.cos(angle))*(running?.27:.12),step*.41),v(.16,.095+offset+Math.max(0,-Math.cos(angle))*(running?.27:.12),-step*.41)])
    }
    case 'swing':
      hip.set(0,mix(.83,1.04,t),mix(-.25,0,t))
      return create(hip,mix(51,0,t),pair(.11,mix(.49,1.47,t),mix(-.21,.65,t)),stance(.30))
    case 'wallSlide':
      return create(hip,1,pair(mix(.29,.18,t),mix(1.40,2.13,t),.30),stance(.24,.04),elbowOut)
  }
}

export function twoBones(start: Vector3, requested: Vector3, pole: Vector3, upper: number, lower: number) {
  const aim = requested.clone().sub(start)
  const distance = Math.min(upper + lower - .001, Math.max(Math.abs(upper - lower) + .001, aim.length()))
  if (aim.lengthSq() < 1e-8) aim.set(0, -1, 0)
  aim.normalize()
  const offset = pole.clone().addScaledVector(aim,-pole.dot(aim))
  if (offset.lengthSq() < 1e-8) {
    const fallback=Math.abs(aim.y)>.9?v(0,0,1):v(0,1,0)
    offset.copy(fallback).addScaledVector(aim,-fallback.dot(aim))
  }
  offset.normalize()
  const adjacent = (upper*upper-lower*lower+distance*distance)/(2*distance)
  const normal = Math.sqrt(Math.max(0,upper*upper-adjacent*adjacent))
  return {
    joint: start.clone().addScaledVector(aim,adjacent).addScaledVector(offset,normal),
    target: start.clone().addScaledVector(aim,distance),
  }
}

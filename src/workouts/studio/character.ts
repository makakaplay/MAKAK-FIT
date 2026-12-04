import { Group, type Mesh, type MeshStandardMaterial, type Vector3 } from 'three'
import { alignOval, material, orientation, oval } from './mesh'
import { sides, twoBones, v, type RigPose } from './poses'

const muscleKey: Record<string, string> = {
  'Грудь':'chest','Спина':'back','Плечи':'shoulders','Бицепс':'biceps','Трицепс':'triceps','Предплечья':'forearms',
  'Квадрицепсы':'quads','Бицепс бедра':'hamstrings','Ягодицы':'glutes','Икры':'calves','Пресс':'abs','Кор':'abs',
  'Голень':'calves','Приводящие мышцы':'adductors','Всё тело':'full',
}
type Limb = { upper: Mesh; lower: Mesh; joint: Mesh; end: Group; detail: Mesh }
export function makeCharacter(group: Group, female: boolean, muscle: string, emphasized: boolean) {
  const root = new Group()
  const torso = new Group()
  const head = new Group()
  group.add(root)
  root.add(torso, head)
  const fur = material(female ? 0x72627c : 0x67505c)
  const furDark = material(female ? 0x453951 : 0x463644)
  const furLight = material(female ? 0xb097a6 : 0xb99081)
  const face = material(female ? 0xd7b5b4 : 0xcf9d8b)
  const outfit = material(female ? 0x383052 : 0x28344a,.70)
  const seam = material(female ? 0xec92d6 : 0x96a6fd,.52)
  const trainers = material(0x282d41,.53)
  const soles = material(0xefeff4,.77)
  const black = material(0x221826,.57)
  const brown = material(0x594143,.55)
  const iris = material(0x49323b,.45)
  const white = material(0xffe6dd,.43)
  const highlight = material(0xe95962,.63)
  const mild = material(0x49608a,.64)
  const key = muscleKey[muscle]
  let visible=emphasized
  const tinted: {mesh: Mesh; normal: MeshStandardMaterial; active: MeshStandardMaterial}[] = []
  function zone(mesh: Mesh, normal: MeshStandardMaterial, ...muscles: string[]) {
    if (muscles.includes(key)||key==='full') tinted.push({ mesh, normal, active: key==='full'?mild:highlight })
    return mesh
  }
  oval(torso, outfit, v(.212,.167,.132),v(0,.026,-.012))
  zone(oval(torso, outfit, v(.166,.25,.115),v(0,.24,-.005)),outfit,'abs')
  zone(oval(torso, outfit, v(female?.225:.257,.239,.133),v(0,.389,-.014)),outfit,'back')
  oval(torso, furDark,v(.098,.086,.090),v(0,.569,-.005))
  for (const sign of sides) {
    zone(oval(torso, outfit,v(.113,.087,.063),v(sign*.104,.415,.096)),outfit,'chest')
    zone(oval(torso, outfit,v(.102,.10,.079),v(sign*.104,.051,-.079)),outfit,'glutes')
    oval(torso,seam,v(.015,.096,.012),v(sign*.148,.205,.048))
    for (let i=0;i<3;i++) zone(oval(torso,outfit,v(.067,.041,.017),v(sign*.059,.235+i*.052,.102)),outfit,'abs')
  }
  oval(torso,seam,v(.026,.022,.010),v(0,.35,.146))
  zone(oval(torso,outfit,v(.101,.180,.041),v(0,.37,-.117)),outfit,'back')
  oval(head,furDark,v(.130,.155,.112),v(0,.023,-.026))
  oval(head,fur,v(.128,.134,.126),v(0,.012,.008))
  oval(head,furDark,v(.091,.049,.112),v(0,.113,.002))
  for(const sign of sides){
    oval(head,furDark,v(.043,.047,.026),v(sign*.122,.013,-.009))
    oval(head,furLight,v(.027,.031,.013),v(sign*.128,.013,.012))
    oval(head,furLight,v(.058,.037,.020),v(sign*.063,.053,.105))
    oval(head,fur,v(.055,.014,.026),v(sign*.060,.069,.106)).rotation.z=sign*.14
    oval(head,white,v(.018,.012,.009),v(sign*.048,.045,.123))
    oval(head,iris,v(.009,.010,.006),v(sign*.044,.044,.131))
    oval(head,white,v(.003,.003,.003),v(sign*.043,.048,.136))
    oval(head,furLight,v(.043,.048,.037),v(sign*.080,-.031,.076))
  }
  oval(head,face,v(.086,.054,.072),v(0,-.045,.090))
  oval(head,face,v(.050,.054,.049),v(0,.009,.107))
  oval(head,brown,v(.041,.022,.028),v(0,.009,.147))
  for(const sign of sides) oval(head,black,v(.012,.006,.010),v(sign*.017,.006,.169))
  oval(head,brown,v(.046,.004,.014),v(0,-.059,.151))
  oval(head,face,v(.056,.026,.037),v(0,-.078,.107))
  const tail = Array.from({length:7},()=>oval(root,furDark,v()))
  function limb(leg: boolean, sign: -1 | 1): Limb {
    const upper=oval(root,leg?outfit:fur,v())
    const lower=oval(root,leg?furDark:furLight,v())
    const joint=oval(root,fur,v(leg?.076:.058,leg?.076:.058,leg?.071:.057))
    const detail=oval(root,leg?outfit:fur,v())
    const end=new Group()
    root.add(end)
    if(leg){
      oval(end,trainers,v(.068,.056,.132),v(0,-.021,.055))
      oval(end,soles,v(.070,.018,.137),v(0,-.065,.059))
      oval(end,seam,v(.056,.008,.033),v(0,.026,.07))
      zone(upper,outfit,'quads','hamstrings','adductors')
      zone(lower,furDark,'calves')
      zone(detail,outfit,'quads','hamstrings','adductors')
    } else {
      oval(end,furDark,v(.049,.064,.039))
      oval(end,furLight,v(.035,.027,.039),v(0,.040,.012))
      oval(end,furLight,v(.022,.037,.022),v(-sign*.032,.010,.026))
      zone(upper,fur,'shoulders','biceps','triceps')
      zone(detail,fur,'biceps','triceps')
      zone(lower,furLight,'forearms')
    }
    return {upper,lower,joint,end,detail}
  }
  const arms=sides.map(side=>limb(false,side))
  const legs=sides.map(side=>limb(true,side))
  const balls = sides.map(side=>zone(oval(root,fur,v(.102,.108,.094)),fur,'shoulders',side<0?'biceps':'triceps'))
  function changeHighlights(active: boolean) {
    visible=active
    for(const entry of tinted) entry.mesh.material=visible?entry.active:entry.normal
  }
  changeHighlights(visible)

  function setPose(p: RigPose) {
    torso.position.copy(p.hip)
    orientation(torso,p.lateral,p.spine)
    const forward=p.lateral.clone().cross(p.spine).normalize()
    const center = p.hip.clone().addScaledVector(p.spine,.54).add(v(0,p.shoulderLift,0))
    head.position.copy(center).addScaledVector(p.spine,.167).addScaledVector(forward,.021)
    const headUp=p.spine.clone().lerp(v(0,1,0),.15).normalize()
    orientation(head,p.lateral,headUp)
    for (let i=0;i<tail.length;i++){
      const origin=p.hip.clone().addScaledVector(forward,-.105)
      const point=(ratio:number)=>origin.clone().addScaledVector(forward,-.45*ratio).addScaledVector(p.spine,.19*ratio*ratio-.055*ratio)
      alignOval(tail[i],point(i/7),point((i+1)/7),.037-i*.003,.035-i*.003,.014)
    }
    const wrists: Vector3[]=[]
    const ankles: Vector3[]=[]
    const elbows: Vector3[]=[]
    const knees: Vector3[]=[]
    for(let i=0;i<2;i++){
      const sign=sides[i]
      const shoulder=center.clone().addScaledVector(p.lateral,sign*(female?.238:.249))
      balls[i].position.copy(shoulder)
      const arm=arms[i], leg=legs[i]
      const wrist=twoBones(shoulder,p.hands[i],p.elbow[i],.348,.344)
      const legStart=p.hip.clone().addScaledVector(p.lateral,sign*.122).addScaledVector(p.spine,-.049)
      const foot=twoBones(legStart,p.feet[i],p.knee[i],.461,.492)
      const upperArm=shoulder.clone().lerp(wrist.joint,.12)
      alignOval(arm.upper,upperArm,wrist.joint,.084,.085,.027)
      alignOval(arm.detail,upperArm.clone().addScaledVector(forward,.025),wrist.joint,.078,.073,.020)
      alignOval(arm.lower,wrist.joint,wrist.target,.061,.061,.025)
      arm.joint.position.copy(wrist.joint)
      arm.end.position.copy(wrist.target)
      arm.end.quaternion.copy(arm.lower.quaternion)
      alignOval(leg.upper,legStart,foot.joint,.121,.109,.032)
      alignOval(leg.detail,legStart.clone().addScaledVector(forward,.035),foot.joint,.113,.083,.013)
      alignOval(leg.lower,foot.joint,foot.target,.082,.080,.027)
      leg.joint.position.copy(foot.joint)
      leg.end.position.copy(foot.target)
      leg.end.rotation.set(p.feet[i].y>.26 ? -.16 : 0,sign*.12,0)
      wrists.push(wrist.target)
      ankles.push(foot.target)
      elbows.push(wrist.joint)
      knees.push(foot.joint)
    }
    return {wrists,ankles,elbows,knees}
  }
  return { setPose, changeHighlights }
}

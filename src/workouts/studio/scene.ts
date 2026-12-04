import {
  AmbientLight, CircleGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  OrthographicCamera, Scene, SRGBColorSpace, WebGLRenderer,
} from 'three'
import { makeCharacter } from './character'
import { makeEquipment } from './equipment'
import { poseFor } from './poses'
import type { Routine } from './routines'

export type StudioView = 'angled' | 'side' | 'front'
const lightBackground=0xeef1f6
const floorMaterial=new MeshBasicMaterial({color:0xe1e6ef})
const softShadows = Array.from({length:8},(_,i)=>new MeshBasicMaterial({color:0x79849b,transparent:true,opacity:.017+i*.006,depthWrite:false}))
const disk=new CircleGeometry(1,48)
export function createStudio(canvas: HTMLCanvasElement, buffers = false) {
  // The buffer only needs to survive the frame during contact sheet generation.
  const renderer=new WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:buffers,powerPreference:'low-power'})
  renderer.setClearColor(lightBackground)
  renderer.outputColorSpace=SRGBColorSpace
  const scene=new Scene()
  scene.background=new Color(lightBackground)
  const camera = new OrthographicCamera(-1.5,1.5,1.25,-1.25,.04,30)
  scene.add(new HemisphereLight(0xfff7f0,0x8995bc,2.4),new AmbientLight(0xb9cafa,.45))
  const key=new DirectionalLight(0xffead9,2.00)
  key.position.set(1.8,4,3.8)
  const rim=new DirectionalLight(0xc0cbff,1.25)
  rim.position.set(-3,2,-1)
  scene.add(key,rim)
  const stage = new Mesh(disk,floorMaterial)
  stage.rotation.x=-Math.PI/2
  stage.scale.set(1.53,1.53,1)
  stage.position.y=-.018
  scene.add(stage)
  const shadows=softShadows.map((mat,index)=>{
    const shape=new Mesh(disk,mat)
    shape.rotation.x=-Math.PI/2
    shape.scale.set(.70-index*.044,.62-index*.035,1)
    shape.position.y=-.016+index*.0001
    scene.add(shape)
    return shape
  })
  let world = new Group()
  scene.add(world)
  let a = makeCharacter(world,false,'',false)
  let gear: ReturnType<typeof makeEquipment> | undefined
  let routine: Routine | undefined
  let aspect=4/3
  let view: StudioView='angled'
  let framing: {target:number; zoom:number; angle?:number} | undefined
  function resize(width:number,height:number,dpr=1) {
    if(width<=0||height<=0)return
    aspect=width/height
    renderer.setPixelRatio(Math.min(1.65,dpr))
    renderer.setSize(width,height,false)
  }
  function load(next:Routine,female:boolean,muscle:string,highlight:boolean) {
    scene.remove(world)
    const materials = new Set<object>()
    world.traverse(node=>{
      if(node instanceof Mesh){
        for(const mat of Array.isArray(node.material)?node.material:[node.material]){
          if(!materials.has(mat)){mat.dispose();materials.add(mat)}
        }
      }
    })
    world = new Group()
    a=makeCharacter(world,female,muscle,highlight)
    gear=makeEquipment(world,next)
    scene.add(world)
    routine=next
  }
  function draw(position = 0) {
    if(!routine)return
    const m=routine.movement
    const e=routine.equipment
    const k=routine.variant
    const horizontal=['bench','pushup','invertedRow','bridge','crunch','legRaise','plank','birdDog','pullover'].includes(m)
      || m==='fly'&&k==='bench'||m==='legCurl'&&k==='lying'||m==='abduction'&&k!=='machine'&&k!=='adduction'&&k!=='standing'
    const tall=e==='pullup'||e==='smith'||e==='rings'||m==='overheadPress'||m==='frontRaise'||m==='wallSlide'
    const crouched=['legPress','legExtension','legCurl','abduction'].includes(m)
    const target=framing?.target??(horizontal?.76:crouched?.90:tall?1.19:1.04)
    const half=framing?.zoom??(horizontal?1.08:crouched?1.17:tall?1.39:1.15)
    const angle=framing?.angle??(view==='side'?1.48:view==='front'?0:horizontal?.96:.61)
    camera.left=-half*aspect; camera.right=half*aspect
    camera.top=half;camera.bottom=-half
    camera.position.set(Math.sin(angle)*4.6,target+(horizontal?1.12:.74),Math.cos(angle)*4.6)
    camera.lookAt(0,target,horizontal?-.08:0)
    camera.updateProjectionMatrix()
    const pose=poseFor(routine,position)
    for(const shadow of shadows)shadow.position.z=pose.hip.z*.4
    gear?.(pose,a.setPose(pose))
    renderer.render(scene,camera)
  }
  function dispose() {
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return {
    load,resize,draw,dispose,
    selectView(next:StudioView){view=next},
    frame(next:typeof framing){framing=next},
    colorMuscles(active:boolean){a.changeHighlights(active)},
  }
}

export type Studio = ReturnType<typeof createStudio>

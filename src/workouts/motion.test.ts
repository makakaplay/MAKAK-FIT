import { describe, expect, it } from 'vitest'
import { exerciseCatalog } from './catalog'
import { poseFor, twoBones, v } from './studio/poses'
import { routineFor, routines } from './studio/routines'
import { equipmentMatch, equipmentPhoto, previewIDs } from './studio/visuals'

function points(p: ReturnType<typeof poseFor>) {
  return [p.hip,p.spine,p.lateral,...p.hands,...p.feet,...p.elbow,...p.knee]
}

describe('3D exercise library', () => {
  it('animates more than half of actual catalog entries without counting static illustrations', () => {
    const ids = new Set(exerciseCatalog.map(item=>item.id))
    const animated = Object.entries(routines).filter(([,routine])=>!routine.hold)
    expect(animated.length).toBeGreaterThan(exerciseCatalog.length/2)
    expect(previewIDs).toHaveLength(Object.keys(routines).length)
    for (const id of previewIDs) expect(ids.has(id)).toBe(true)
    expect(routineFor('custom-unknown')).toBeUndefined()
  })

  it('provides finite poses and a real change of positions, or an intentional hold', () => {
    for(const [id,routine] of Object.entries(routines)){
      const start=points(poseFor(routine,0))
      for(const progress of [0,.25,.5,.75,1]) {
        for(const point of points(poseFor(routine,progress)))expect(point.toArray().every(Number.isFinite),id).toBe(true)
      }
      const displacement=Math.max(...[.39,1].map(phase=>points(poseFor(routine,phase)).reduce((sum,point,index)=>sum+point.distanceTo(start[index]),0)))
      if(routine.hold)expect(displacement,id).toBe(0)
      else expect(displacement,id).toBeGreaterThan(.03)
    }
  })

  it('preserves bone lengths and reachable contact targets', () => {
    const a=v(0,1.3,0)
    const b=v(.3,.9,.16)
    const { joint,target }=twoBones(a,b,v(-1,0,1),.35,.34)
    expect(joint.distanceTo(a)).toBeCloseTo(.35)
    expect(joint.distanceTo(target)).toBeCloseTo(.34)
    expect(target.distanceTo(b)).toBeCloseTo(0)
    const far=twoBones(a,v(8,4,0),v(1,0,0),.35,.34)
    expect(far.target.distanceTo(a)).toBeLessThan(.69)
    for(const point of [far.joint,far.target])expect(point.toArray().every(Number.isFinite)).toBe(true)
  })

  it('keeps major exercise variants and machine filters distinct', () => {
    const find=(id:string)=>exerciseCatalog.find(item=>item.id===id)!
    expect(equipmentPhoto(find('smith-bench'))?.id).toBe('smith')
    expect(equipmentMatch(find('chest-machine'),'lat-pulldown')).toBe(false)
    expect(equipmentMatch(find('unilateral-pulldown'),'lat-pulldown')).toBe(true)
    expect(poseFor(routineFor('incline-bench')!,0).spine.y).toBeGreaterThan(poseFor(routineFor('bench-press')!,0).spine.y)
    expect(poseFor(routineFor('incline-push-up')!,0).hands[0].y).toBeGreaterThan(poseFor(routineFor('push-up')!,0).hands[0].y)
    expect(poseFor(routineFor('single-leg-press')!,.7).feet[0].y).not.toBe(poseFor(routineFor('single-leg-press')!,.7).feet[1].y)
  })
})

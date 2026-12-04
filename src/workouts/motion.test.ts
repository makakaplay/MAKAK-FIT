import {describe,it,expect} from 'vitest';
import {demonstrations,getDemo,hasDemo,samplePose} from './motion';
import {exerciseCatalog} from './catalog';
describe('exercise demonstrations',()=>{
  it('only registers distinct actual catalog exercises',()=>{
    expect(new Set(demonstrations.map(d=>d.id)).size).toBe(demonstrations.length);
    for(const d of demonstrations)expect(exerciseCatalog.some(e=>e.id===d.id)).toBe(true);
    expect(hasDemo('custom-unknown')).toBe(false);
  });
  it('has exact endpoints and finite intermediate poses',()=>{
    for(const d of demonstrations){
      expect(samplePose(d,0)).toEqual(d.start);
      for(const [key,point] of Object.entries(samplePose(d,1)))expect(point).toEqual(d.end[key as keyof typeof d.end]);
      for(const phase of [-1,.25,.5,.75,2,NaN])for(const point of Object.values(samplePose(d,phase)))expect(point.every(Number.isFinite)).toBe(true);
    }
    for(const id of ['bar-curl','db-curl','hammer-curl']){
      const d=getDemo(id)!;
      const p=samplePose(d,.5);
      expect(Math.hypot(p.hand[0]-p.elbow[0],p.hand[1]-p.elbow[1])).toBeGreaterThan(30);
      expect(p.hand[0]).toBeGreaterThan(p.elbow[0]+25);
    }
    const plank=getDemo('plank')!;
    expect(plank.hold).toBe(true);
    expect(samplePose(plank,.5)).toEqual(plank.start);
  });
});

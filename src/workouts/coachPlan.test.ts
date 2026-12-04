import {describe,it,expect} from 'vitest';
import {schedule,defaultDays,equipmentFromText,allowedEquipment,buildTemplate,reviewCycle} from './coachPlan';
import {coachAssessment} from './coachRules';
import {exerciseCatalog} from './catalog';
const date='2026-03-02',now=Date.parse(date+'T12:00:00Z');
const assessment=coachAssessment({date,now,profile:{age:17},history:[],sleeps:[{id:'s',date,start:'2026-03-01T22:00:00Z',end:'2026-03-02T06:00:00Z',minutes:480,kind:'night',source:'manual'}],checkin:{id:'w',date,energy:4,fatigue:1}});
describe('Coach cycle',()=>{
  it('uses preferences and explicit equipment only',()=>{
    expect(defaultDays({days:['Пн','Ср','Пт']})).toEqual([1,3,5]);
    expect(equipmentFromText('Без оборудования')).toBe('home');
    expect(allowedEquipment('home','Штанга')).toBe(false);
  });
  it('skips occupied and adjacent dates without catch-up sessions',()=>{
    const result=schedule(date,2,[1,3,5],['2026-03-04']);
    expect(result.map(r=>r.date)).toEqual(['2026-03-02','2026-03-06','2026-03-09','2026-03-11','2026-03-13']);
    expect(schedule(date,2,[1,2],[]).map(r=>r.date)).toEqual(['2026-03-02','2026-03-09']);
  });
  it('does not assign weights, uses conservative templates and blocks missing data',()=>{
    for(const mode of ['home','dumbbells','gym'] as const)for(const variant of [0,1]){
      const plan=buildTemplate(mode,variant,20,assessment,exerciseCatalog,'p')!;
      expect(plan.coachDraft).toBe(true);
      expect(plan.exercises).toHaveLength(3);
      expect(plan.exercises.every(e=>e.kg===undefined&&e.sets===1)).toBe(true);
      expect(plan.exercises.every(e=>allowedEquipment(mode,exerciseCatalog.find(x=>x.id===e.exerciseId)!.equipment))).toBe(true);
    }
    expect(buildTemplate('home',0,30,{...assessment,level:'rest'},exerciseCatalog,'p')).toBeUndefined();
    expect(buildTemplate('home',0,30,{...assessment,missing:['Сон']},exerciseCatalog,'p')).toBeUndefined();
  });
  it('counts planned dates separately from recorded sessions',()=>{
    expect(reviewCycle(date,'2026-03-15',[{date,title:'A'},{date,title:'B'}],[])).toMatchObject({plannedDays:1,recordedDays:0,matchedDays:0});
  });
});

import {describe,it,expect} from 'vitest';
import {chartCoordinates,measurementSeries,muscleDetails} from './progressPro';
import {privateChart} from './model';
import type {WorkoutRow} from '../workouts/engine';
describe('Body and progress',()=>{
  it('keeps sensitive charts hidden for teenagers and unknown ages',()=>{
    expect(privateChart({id:'local',age:17},false)).toBe(true);
    expect(privateChart(undefined,false)).toBe(true);
    expect(privateChart({id:'local',age:25},false)).toBe(false);
  });
  it('uses elapsed dates and does not invent missing measurements',()=>{
    const series=measurementSeries([{id:'a',date:'2026-03-01',weight:70},{id:'b',date:'2026-03-02'},{id:'c',date:'2026-03-03',weight:71},{id:'d',date:'2026-03-11',weight:70}],'weight',{start:'2026-03-01',end:'2026-03-31'});
    expect(series).toHaveLength(3);
    const points=chartCoordinates(series);
    expect(points[1].x).toBeCloseTo(74.8);
    expect(chartCoordinates([{date:'2026-03-01',value:1}])[0].y).toBe(85);
  });
  it('counts completed nonwarmup sets for the selected primary group only',()=>{
    const row:WorkoutRow={id:'w',date:'2026-03-01',data:{title:'Test',startedAt:1,endedAt:2,pausedMs:0,note:'',exercises:[{id:'e',exerciseId:'bench-press',name:'Жим',muscle:'Грудь',mode:'weight',rest:60,sets:[{id:'1',kind:'work',kg:40,reps:8,doneAt:1},{id:'2',kind:'warmup',kg:20,reps:8,doneAt:1},{id:'3',kind:'work',kg:40,reps:8}]}]}};
    const range={start:'2026-03-01',end:'2026-03-07'};
    expect(muscleDetails([row],range,'Грудь').exercises[0]).toMatchObject({sets:1,volume:320});
    expect(muscleDetails([row],range,'Спина').days).toBe(0);
  });
});

import {describe,it,expect} from 'vitest';
import {editRest,toggleRest,nextExercise,previousIndex,previousComparables} from './liveExperience';
import type {Workout,WorkoutExercise,WorkoutRow} from './engine';
const exercise=(id:string,done:boolean):WorkoutExercise=>({id,exerciseId:'bench-press',name:id,muscle:'Грудь',mode:'weight',rest:60,sets:[{id:id+'-set',kind:'work',kg:40,reps:8,doneAt:done?1:undefined}]});
const data:Workout={title:'Test',note:'',startedAt:1,pausedMs:0,exercises:[exercise('a',true),exercise('b',false),exercise('c',false)]};
describe('LIVE Experience',()=>{
  it('finds the next unfinished exercise and wraps',()=>{
    expect(nextExercise(data)).toBe('b');
    expect(nextExercise(data,'b')).toBe('c');
    expect(nextExercise(data,'c')).toBe('b');
    expect(nextExercise({...data,exercises:[]})).toBeUndefined();
  });
  it('preserves fractional time through pause/resume and adjustments',()=>{
    const pause=toggleRest({total:60,endsAt:60000},250)!;
    expect(pause.remaining).toBe(59.75);
    expect(toggleRest(pause,100000)?.endsAt).toBe(159750);
    expect(editRest(pause,15,0)).toEqual({total:75,remaining:74.75});
    expect(editRest({total:60,endsAt:60000},-90,250)?.endsAt).toBe(250);
  });
  it('indexes the latest history once, including repeated exercises in one session',()=>{
    const old:WorkoutRow={id:'old',date:'2026-01-01',data:{...data,startedAt:1}};
    const recent:WorkoutRow={id:'new',date:'2026-01-02',data:{...data,startedAt:2,exercises:[exercise('d',true),exercise('e',true)]}};
    expect(previousIndex([old,recent]).get('bench-press')?.map(s=>s.id)).toEqual(['d-set','e-set']);
  });
  it('compares repetitions and weight against the same side of an exercise', () => {
    const baseline = exercise('a', true);
    const row: WorkoutRow = { id: 'previous', date: '2026-01-02', data: { ...data, exercises: [{ ...baseline, sets: [
      { ...baseline.sets[0], id: 'left', side: 'left' },
      { ...baseline.sets[0], id: 'right', side: 'right', kg: 52 },
      { ...baseline.sets[0], id: 'both', kg: 61 },
    ] }] } };
    const compare = previousComparables([row]);
    expect(compare('bench-press', 'weight', 0, 'work', 0, 'right')?.kg).toBe(52);
    expect(compare('bench-press', 'weight', 0, 'work', 0)?.kg).toBe(61);
  });
});

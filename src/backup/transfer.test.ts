import { describe,it,expect } from 'vitest';
import { portableSnapshot,reviewTransfer,transferWrites,equalRow } from './transferReview';
const old={id:'a',date:'2026-03-05',ml:200};
const incoming={id:'a',date:'2026-03-05',ml:300};
describe('Personal Ecosystem',()=>{
  it('excludes device-local and active workout state',()=>{
    expect(portableSnapshot({profile:[{id:'local'}],water:[old],activeWorkout:[{id:'current'}],settings:[{id:'local'}],reminders:[{id:'r'}]},['water','settings','reminders','activeWorkout'])).toEqual({profile:[{id:'local'}],water:[old]});
  });
  it('ignores property order, reports edits and never replaces by default',()=>{
    expect(equalRow(old,{ml:200,date:'2026-03-05',id:'a'} as typeof old)).toBe(true);
    const review=reviewTransfer({water:[old]},{water:[incoming,{id:'b',date:'2026-03-05',ml:100}],settings:[{id:'local'}]});
    expect(review[0].conflicts).toHaveLength(1);
    expect(transferWrites(review,['water'],[])).toEqual({water:[{id:'b',date:'2026-03-05',ml:100}]});
    expect(transferWrites(review,['water'],['water']).water).toHaveLength(2);
    expect(transferWrites(review,[],['water'])).toEqual({});
  });
});

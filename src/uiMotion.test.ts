import { describe,it,expect } from 'vitest';
import { restFraction } from './uiMotion';
describe('Motion design timer',()=>{
  it('uses exact time, not rounded seconds',()=>{
    expect(restFraction(60,60000,undefined,250)).toBeCloseTo(59.75/60);
    expect(restFraction(60,60000,undefined,60001)).toBe(0);
    expect(restFraction(60,60000,undefined,-10)).toBe(1);
  });
  it('preserves a paused value and clamps invalid durations',()=>{
    expect(restFraction(60,undefined,15,999999)).toBe(.25);
    expect(restFraction(0,100,undefined,0)).toBe(0);
    expect(restFraction(60,NaN,undefined,0)).toBe(0);
  });
});

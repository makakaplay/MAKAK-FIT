import { describe, expect, it } from 'vitest';
import { compareDays, dateCoverage, pairedDifference } from './duo-comparison';

const r = (date: string, kcal: number | null, sessions = 0, sleep: number | null = null) => ({date,kcal,sessions,sleep});

describe('duo data pairing', () => {
  it('averages calories only across shared dates and keeps gaps distinct from zero', () => {
    const report = compareDays([r('2026-12-01',1200),r('2026-12-02',1500),r('2026-12-04',0)], [
      r('2026-12-01',1000),r('2026-12-03',2200),r('2026-12-04',900),
    ],'kcal','2026-12-01','2026-12-05');
    expect(report.displayed).toEqual([600,950]);
    expect(report.paired).toBe(2);
    expect(report.observed).toEqual([3,3]);
    expect(report.points.map(row=>row.values)).toEqual([[1200,1000],[1500,null],[null,2200],[0,900],[null,null]]);
  });

  it('counts completed sessions across the period and does not infer a rest day from other records', () => {
    const report = compareDays([r('2026-11-30',1000,3),r('2026-12-01',1200,0),r('2026-12-02',1500,2)], [
      r('2026-12-01',1000,1),r('2026-12-03',2200,0),
    ],'sessions','2026-12-01','2026-12-03');
    expect(report.displayed).toEqual([2,1]);
    expect(report.observed).toEqual([1,1]);
    expect(report.points.map(row=>row.values)).toEqual([[null,1],[2,null],[null,null]]);
    expect(compareDays([r('2026-12-02',null)],[],'sessions').displayed).toEqual([null,null]);
  });

  it('shows separate sleep averages if no dates overlap and sanitizes invalid values', () => {
    const report = compareDays([r('2026-12-01',null,0,420),r('2026-12-02',null,0,360),r('2026-12-03',null,0,NaN)], [
      r('2026-12-04',null,0,480),r('2026-12-05',null,0,-1),
    ],'sleep');
    expect(report.paired).toBe(0);
    expect(report.displayed).toEqual([null,null]);
    expect(report.individually).toEqual([390,480]);
    expect(report.samples).toBe(4);
  });

  it('keeps the full period summary even when the visible chart is limited', () => {
    const report = compareDays([r('2026-12-01',1200),r('2026-12-30',1500)], [r('2026-12-01',1000),r('2026-12-31',900)],'kcal','2026-12-01','2026-12-31');
    expect(report.displayed).toEqual([1200,1000]);
    expect(report.points).toHaveLength(14);
    expect(report.points[0]?.date).toBe('2026-12-18');
    expect(report.points.at(-1)?.values).toEqual([null,900]);
    const earlier = compareDays([r('2026-12-01',1200)],[],'kcal','2026-12-01','2026-12-31',2);
    expect(earlier.points.map(item=>item.date)).toEqual(['2026-12-01','2026-12-02','2026-12-03']);
    expect(earlier.points[0]?.values).toEqual([1200,null]);
  });

  it('distinguishes days with two, one and no records including explicit zero', () => {
    const report = compareDays([r('2026-12-01',0),r('2026-12-02',1500)], [r('2026-12-01',900),r('2026-12-03',500)], 'kcal', '2026-12-01','2026-12-07');
    expect(dateCoverage(report.samples!, report.paired, report.observed)).toEqual({both:1,one:2,neither:4});
    expect(dateCoverage(7, 0, [0,0])).toEqual({both:0,one:0,neither:7});
  });

  it('only calculates a daily difference for two available values', () => {
    expect(pairedDifference([1200,null])).toBeNull();
    expect(pairedDifference([null,null])).toBeNull();
    expect(pairedDifference([0,5])).toEqual({amount:5,higher:1});
    expect(pairedDifference([1050,900])).toEqual({amount:150,higher:0});
    expect(pairedDifference([20.1,20.2])).toEqual({amount:0,higher:null});
  });

  it('keeps scaling across windows even when the peak is outside the visible dates', () => {
    const records=[r('2026-12-01',3400),r('2026-12-31',1200)];
    const recent=compareDays(records,[],'kcal','2026-12-01','2026-12-31');
    const earlier=compareDays(records,[],'kcal','2026-12-01','2026-12-31',2);
    expect(recent.peak).toBe(3400);
    expect(earlier.peak).toBe(recent.peak);
  });
});

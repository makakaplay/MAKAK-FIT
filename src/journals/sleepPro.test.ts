import { describe,it,expect } from 'vitest';
import { sleepDays,sleepSummary,circularSpread,pairedObservations,deviceTrends } from './sleepPro';
import type { SleepEntry } from './model';
import type { HealthRecord } from '../devices';
const end='2026-03-05',now=Date.parse(end+'T23:59:00Z');
const sleep=(id:string,date:string,start:string,finish:string,minutes:number,kind:'night'|'nap'='night',source='manual'):SleepEntry=>({id,date,start,end:finish,minutes,kind,source});
describe('Sleep & Recovery PRO',()=>{
  it('distinguishes missing days, naps and overlapping sessions',()=>{
    const logs=[sleep('a',end,'2026-03-04T23:00:00Z','2026-03-05T05:00:00Z',360),
      sleep('duplicate',end,'2026-03-04T23:00:00Z','2026-03-05T06:00:00Z',420,'night','watch'),
      sleep('nap',end,'2026-03-05T13:00:00Z','2026-03-05T13:30:00Z',30,'nap')];
    const days=sleepDays(logs,end,7,now);
    expect(days.at(-1)).toMatchObject({night:360,nap:30,total:390,overlap:true});
    expect(days[0].night).toBeUndefined();
    expect(sleepSummary(days,16)).toMatchObject({recorded:1,possible:7,shortfall:90,shortDays:1});
    expect(sleepSummary(days,30).shortfall).toBe(30);
    expect(sleepSummary(days).shortfall).toBeUndefined();
  });
  it('uses circular time around midnight and needs at least 3 observations',()=>{
    expect(circularSpread([1430,0,10])).toBeCloseTo(6.6667,2);
    expect(circularSpread([0,5])).toBeUndefined();
  });
  it('does not fill missing paired ratings or workouts with zero',()=>{
    const p=pairedObservations([{date:end,night:450,overlap:false}],[],[],now);
    expect(p[0]).toMatchObject({minutes:450,energy:undefined,workingSets:undefined});
  });
  it('keeps origins separate and requires five prior days for a baseline',()=>{
    const row=(i:number,origin:string,value:number):HealthRecord=>({id:origin+i,source:'file',origin,key:'hrv',unit:'ms',value,
      start:'2026-03-0'+i+'T12:00:00Z',end:'2026-03-0'+i+'T12:00:00Z',recordId:String(i),importedAt:end});
    const result=deviceTrends([row(1,'A',30),row(2,'A',35),row(3,'B',100)],end,now);
    expect(result).toHaveLength(2);
    expect(result[0].baseline).toBeUndefined();
    expect(result[0].latest.value).toBe(35);
  });
});

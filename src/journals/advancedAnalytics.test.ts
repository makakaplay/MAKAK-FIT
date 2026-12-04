import { describe,it,expect } from 'vitest';
import { trainingStats,previousRange,pearson,reportHtml,reportSummary } from './advancedAnalytics';
import type { WorkoutRow } from '../workouts/engine';
const range={start:'2026-03-02',end:'2026-03-08'};
const session:WorkoutRow={id:'w',date:'2026-03-03',data:{title:'Тест',startedAt:1,endedAt:60001,pausedMs:0,note:'',exercises:[{id:'e',exerciseId:'bench',name:'Жим',muscle:'Грудь',mode:'weight',rest:90,sets:[{id:'a',kind:'warmup',kg:20,reps:10,doneAt:1},{id:'b',kind:'work',kg:60,reps:8,doneAt:1},{id:'c',kind:'work',kg:80,reps:5}]}]}};
describe('Advanced Analytics',()=>{
  it('counts completed working sets only, preserves empty weeks',()=>{
    expect(trainingStats([session],range)).toMatchObject({sessions:1,sets:1,reps:8,volume:480,minutes:1,groups:[{name:'Грудь',sets:1,volume:480}]});
    expect(trainingStats([],{start:'2026-03-02',end:'2026-03-15'}).weeks).toHaveLength(2);
    expect(trainingStats([{...session,data:{...session.data,endedAt:undefined}}],range).sessions).toBe(0);
  });
  it('compares equal nonoverlapping periods',()=>expect(previousRange(range)).toEqual({start:'2026-02-23',end:'2026-03-01'}));
  it('does not compute a correlation for small or constant samples',()=>{
    expect(pearson([{x:1,y:2}])).toBeUndefined();
    expect(pearson(Array.from({length:7},(_,i)=>({x:1,y:i})))).toBeUndefined();
    expect(pearson(Array.from({length:7},(_,i)=>({x:i,y:2*i})))).toBeCloseTo(1);
  });
  it('escapes report content and omits hidden calories',()=>{
    const report=reportSummary(range,[{...session,data:{...session.data,exercises:[{...session.data.exercises[0],muscle:'<script>bad</script>'}]}}],[],[],[{id:'f',date:range.start,meal:'Ужин',name:'Еда',grams:100,kcal:150,protein:10,fat:2,carbs:5}],[],true);
    const html=reportHtml(range,report);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;bad&lt;/script&gt;');
    expect(html).not.toContain('Записанная энергия');
  });
});

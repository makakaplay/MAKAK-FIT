import { describe, it, expect } from 'vitest'
import { coachAssessment, conservativeDraft, progressionReference, weightReference, plateauObservations } from './coachRules'
import type { CoachInput } from './coachRules'
import type { WorkoutRow } from './engine'
import type { Program } from './Programs'

const date = '2026-03-05'
const now = Date.parse(date + 'T12:00:00Z')
const session = (day: string, id = day): WorkoutRow => ({id, date: day, data: {title: 'Test', startedAt: Date.parse(day + 'T10:00:00Z'), pausedMs: 0, note: '', exercises: [{id:'x',exerciseId:'bench',name:'Жим',muscle:'Грудь',mode:'weight',rest:90,sets:[{id:'s',kind:'work',kg:40,reps:8,doneAt:1}]}]}})
const base: CoachInput = {date, now, profile:{age:25, experience:'Тренируюсь регулярно'}, sleeps:[{id:'s',date,start:'2026-03-04T22:00:00Z',end:'2026-03-05T06:00:00Z',minutes:480,kind:'night',source:'manual'}],checkin:{id:'w',date,energy:4,fatigue:1},history:[session('2026-03-02')]}
const program: Program = {id:'p',title:'План',description:'',days:[],exercises:[{exerciseId:'bench',sets:4,kg:40,rest:90,minReps:8}]}
describe('Intelligent Coach',()=>{
  it('does not interpret missing or stale logs as readiness',()=>{
    expect(coachAssessment({...base,sleeps:[]}).level).toBe('unknown')
    expect(conservativeDraft(program,coachAssessment({...base,sleeps:[],history:[]}), 'x')).toBeUndefined()
    expect(coachAssessment({...base,checkin:{...base.checkin!,date:'2026-03-04'}}).level).toBe('unknown')
  })
  it('prioritizes pain and very short sleep even when other data are missing',()=>{
    const pain = coachAssessment({...base,checkin:{id:'w',date,pain:'Боль'}})
    expect(pain.level).toBe('stop')
    expect(conservativeDraft(program,pain,'x')).toBeUndefined()
    expect(coachAssessment({...base,sleeps:[{...base.sleeps[0],minutes:240}]}).level).toBe('rest')
  })
  it('uses age-specific caution and never offers a weight reference to minors',()=>{
    const teen=coachAssessment({...base,profile:{age:16},sleeps:[{...base.sleeps[0],minutes:450}]})
    expect(teen.level).toBe('cautious')
    expect(weightReference(base.history,'bench',teen)).toBeUndefined()
    expect(conservativeDraft(program,teen,'x')?.exercises[0]).toMatchObject({sets:2,kg:undefined})
  })
  it('handles a return after a break and clears all proposed weights',()=>{
    const result=coachAssessment({...base,history:[session('2026-02-01')]})
    expect(result.returning).toBe(true)
    expect(weightReference(base.history,'bench',result)).toBeUndefined()
    expect(conservativeDraft(program,result,'x')?.exercises[0].kg).toBeUndefined()
    expect(program.exercises[0].kg).toBe(40)
  })
  it('returns historical adult references only with adequate records',()=>{
    const result=coachAssessment(base)
    expect(result.level).toBe('steady')
    expect(weightReference(base.history,'bench',result)).toMatchObject({kg:40,reps:8})
    expect(plateauObservations(['2026-02-10','2026-02-12','2026-02-15','2026-02-18'].map(d=>session(d)))).toHaveLength(1)
    expect(plateauObservations([1,2,3,4].map(n=>session(date,String(n))))).toHaveLength(0)
  })
  it('moves from repetitions to a small weight increment only after comparable sessions with reserve', () => {
    const history = ['2026-03-02', '2026-03-04'].map(date => {
      const row = session(date)
      row.data.exercises[0].sets = [1, 2].map(n => ({ id: 's-' + n, kind: 'work', kg: 40, reps: 10, rir: 3, doneAt: 1 }))
      return row
    })
    const item = { ...program.exercises[0], sets: 2, minReps: 8, maxReps: 10 }
    const assessment = coachAssessment({ ...base, history })
    expect(progressionReference(history, item, assessment)).toMatchObject({ kg: 41, reps: 8, sets: 2 })
    history[0].data.exercises[0].sets[0].rir = undefined
    expect(progressionReference(history, item, assessment)).toMatchObject({ kg: 40, reps: 10, sets: 2 })
    expect(progressionReference(history, item, { ...assessment, adult: false })).toBeUndefined()
  })
})

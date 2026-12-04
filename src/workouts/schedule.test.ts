import { describe, expect, it } from 'vitest'
import { cycleSchedule, scheduleDates } from './schedule'
import { trainingCycles } from './trainingCycles'
import { builtInPrograms } from './Programs'

describe('расписание тренировочного цикла', () => {
  it('чередует шаблоны, учитывает день начала и пропускает занятые даты', () => {
    const slots = [{ day: 1, template: 'starter-upper' }, { day: 4, template: 'starter-lower' }]
    expect(cycleSchedule('2026-12-03', 2, slots, ['2026-12-07'])).toEqual({
      sessions: [
        { date: '2026-12-03', template: 'starter-lower' },
        { date: '2026-12-10', template: 'starter-lower' },
        { date: '2026-12-14', template: 'starter-upper' },
      ],
      skipped: ['2026-12-07'],
    })
  })

  it('отклоняет ошибочную дату и два занятия на один день в плане', () => {
    expect(scheduleDates('2026-02-31', 2, [1])).toEqual([])
    expect(cycleSchedule('2026-12-03', 4, [{ day: 7, template: 'invalid' }], []).sessions).toEqual([])
    expect(cycleSchedule('2026-12-03', 4, [{ day: 1, template: 'a' }, { day: 1, template: 'b' }], []).sessions).toEqual([])
  })

  it('все готовые циклы ссылаются на реальные шаблоны и различаются содержанием', () => {
    const ids = new Set(builtInPrograms.map(program => program.id))
    expect(trainingCycles.every(cycle => cycle.slots.length >= 2 && cycle.slots.length <= 6 &&
      cycle.slots.every(slot => ids.has(slot.template)))).toBe(true)
    expect(new Set(trainingCycles.map(cycle => JSON.stringify(cycle.slots))).size).toBe(trainingCycles.length)
  })
})

import { expect, it } from 'vitest'
import { draftChanges, isDraftArchive } from './draftRecovery'

it('заменяет только черновик с контролем содержимого пользовательских упражнений', () => {
  const draft = { id: 'current', date: '2026-12-04', data: { title: 'Несохранённая тренировка',
    startedAt: 123, pausedMs: 0, note: '', exercises: [], revision: 'old-revision' } }
  const exercise = { id: 'custom-item', name: 'Своя тяга' }
  const archive = { activeWorkout: [draft], exercises: [exercise] }
  expect(isDraftArchive(archive)).toBe(true)
  expect(isDraftArchive({ ...archive, profile: [{ id: 'local' }] })).toBe(false)
  expect(draftChanges(archive, { workouts: [{ id: 'history' }], exercises: [exercise] })).toMatchObject({
    activeWorkout: [{ data: { title: draft.data.title, revision: expect.not.stringMatching(/^old-revision$/) } }],
    exercises: [],
  })
  const conflict = { ...exercise, name: 'Другая запись' }
  expect(() => draftChanges(archive, { exercises: [conflict] })).toThrow('упражн')
})

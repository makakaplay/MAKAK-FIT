import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { deleteAllRecords, deleteRecord, exportRecords, importRecords, patchRecord, putRecord, today, writeRecords } from './store';

describe('local database', () => {
  it('initializes settings once and preserves simultaneous changes to different fields', async () => {
    await deleteAllRecords();
    const defaults = { id: 'local', theme: 'Neon', dashboardLayout: 'standard', textSize: 'large' };
    await Promise.all([
      patchRecord('settings', 'local', { dashboardLayout: 'wide' }, defaults),
      patchRecord('settings', 'local', { textSize: 'normal' }, defaults),
    ]);
    expect((await exportRecords()).settings).toEqual([{ ...defaults, dashboardLayout: 'wide', textSize: 'normal' }]);
  });
  it('stores, reads, removes, and atomically finishes a workout', async () => {
    await deleteAllRecords();
    const workout = { id: 'current', date: '2026-03-05', data: { title: 'Тренировка', startedAt: 300, pausedMs: 0, note: '', exercises: [] } };
    await putRecord('activeWorkout', workout);
    expect((await exportRecords()).activeWorkout[0]).toEqual(workout);
    await writeRecords([{ collection: 'workouts', row: { ...workout, id: 'first' } }], [{ collection: 'activeWorkout', id: 'current' }]);
    expect((await exportRecords()).activeWorkout).toBeUndefined();
    expect((await exportRecords()).workouts.map(({ id }) => id)).toEqual(['first']);
    await deleteRecord('workouts', 'first');
    expect((await exportRecords()).workouts).toBeUndefined();
  });

  it('keeps duplicate local rows, and leaves data intact after an invalid replacement', async () => {
    await deleteAllRecords();
    await putRecord('water', { id: 'water1', date: '2026-03-05', ml: 200 });
    await importRecords({ water: [{ id: 'water1', date: '2026-03-05', ml: 700 }, { id: 'water2', date: '2026-03-05', ml: 150 }] as never[] }, 'merge');
    expect((await exportRecords()).water).toMatchObject([{ ml: 200 }, { ml: 150 }]);
    await expect(importRecords({ water: [{ id: 'bad' }] }, 'replace')).rejects.toThrow();
    expect((await exportRecords()).water).toHaveLength(2);
    await deleteAllRecords();
    expect(await exportRecords()).toEqual({});
  });

  it('formats the calendar day in the local timezone', () => {
    expect(today(new Date(2026, 2, 5, 23, 55))).toBe('2026-03-05');
  });
});

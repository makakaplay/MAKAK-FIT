import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';

it('migrates a v1 database without losing its profile, logs or active workout', async () => {
  const workout = { id: 'current', date: '2026-03-05', data: { title: 'LIVE', startedAt: 300, pausedMs: 0, note: '', exercises: [], rest: { total: 60, endsAt: 60300 } } };
  const profile = { id: 'local', name: 'Test', interface: 'male', units: 'metric' };
  const water = { id: 'water1', date: '2026-03-05', ml: 200 };
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('makak-fit', 1);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('records', { keyPath: ['collection', 'id'] });
      for (const [collection, row] of [['profile', profile], ['water', water], ['activeWorkout', workout]] as const) {
        store.put({ collection, id: row.id, row });
      }
    };
    request.onsuccess = () => { request.result.close(); resolve(); };
  });
  const { exportRecords, putRecord, deleteRecord } = await import('./store');
  expect(await exportRecords()).toEqual({ profile: [profile], water: [water], activeWorkout: [workout] });
  await putRecord('water', { ...water, ml: 350 });
  await deleteRecord('water', water.id);
  expect(await exportRecords()).toEqual({ profile: [profile], activeWorkout: [workout] });
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('makak-fit', 2);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  expect(db.transaction('records').objectStore('records').indexNames.contains('byCollection')).toBe(true);
  db.close();
});

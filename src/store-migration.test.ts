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


it('applies selected updates atomically and refuses a stale snapshot without deleting other records', async () => {
  const { exportRecords, importRecords, putRecord, deleteRecord } = await import('./store');
  const first = { id: 'transfer-test-a', date: '2026-03-05', ml: 200 };
  const second = { id: 'transfer-test-b', date: '2026-03-05', ml: 100 };
  await putRecord('water', first);
  const stale = await exportRecords();
  await putRecord('water', second);
  const updated = {...first, ml:300};
  await expect(importRecords({water:[updated]},'update',stale)).rejects.toThrow('Данные изменились после проверки');
  expect((await exportRecords()).water).toEqual(expect.arrayContaining([first, second]));
  const fresh = await exportRecords();
  await importRecords({water:[updated]},'update',fresh);
  const result = await exportRecords();
  expect(result.water).toEqual(expect.arrayContaining([{...first,ml:300},second]));
  expect(result.profile).toEqual(fresh.profile);
  expect(result.activeWorkout).toEqual(fresh.activeWorkout);
  await deleteRecord('water',first.id);
  await deleteRecord('water',second.id);
});

it('patches individual fields without restoring deleted records or losing other changes',async()=>{
  const {putRecord,patchRecord,deleteRecord,exportRecords}=await import('./store');
  type Item={id:string;kind:string;name:string;quantity:string;checked:boolean};
  const item:Item={id:'shopping-regression',kind:'shopping-item',name:'Суп',quantity:'1 упаковка',checked:false};
  await putRecord('recommendations',item);
  await Promise.all([patchRecord<Item>('recommendations',item.id,{checked:true}),patchRecord<Item>('recommendations',item.id,{quantity:'2 упаковки'})]);
  expect((await exportRecords()).recommendations?.find(r=>r.id===item.id)).toEqual({...item,checked:true,quantity:'2 упаковки'});
  await deleteRecord('recommendations',item.id);
  await expect(patchRecord<Item>('recommendations',item.id,{checked:false})).rejects.toThrow('Запись уже удалена');
  expect((await exportRecords()).recommendations?.some(r=>r.id===item.id)??false).toBe(false);
});

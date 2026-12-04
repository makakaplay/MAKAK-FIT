import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import type { WorkoutRow } from './workouts/engine';

export interface Row { id: string }
export type Dataset = Record<string, Row[]>;
type Write = { collection: string; row: Row };
type Removal = { collection: string; id: string };
type Entry = Write & { id: string };

export const collectionNames = [
  'profile', 'settings', 'workouts', 'activeWorkout', 'programs', 'exercises', 'nutrition',
  'water', 'sleep', 'bodyMeasurements', 'wellbeing', 'products', 'recipes', 'cycle',
  'journalSettings', 'workoutPreferences', 'foodFavorites', 'manualRecords', 'exerciseFavorites', 'healthRecords',
  'deviceConnections', 'reminders', 'plannedWorkouts', 'scheduledWorkouts', 'recommendations', 'activity', 'trainingGoals',
] as const;

const supported = new Set<string>(collectionNames);
const version = 2;
const collectionIndex = 'byCollection';
const databaseName = 'makak-fit';
const table = 'records';
const empty: Row[] = [];
const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('makak-fit-database')
  : null;

let database: Promise<IDBDatabase> | undefined;
let snapshot: Dataset = {};
let ready = false;
let error = '';
let refreshQueue: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

const idSchema = z.string().min(1).max(170);
const dates = z.iso.date();
const number = z.number().finite();
const text = z.string().max(10000);
const counters = number.nonnegative();

const rowSchema = z.object({ id: idSchema }).passthrough();
const dated = rowSchema.extend({ date: dates });
const setSchema = rowSchema.extend({
  kind: z.string().min(1), doneAt: number.optional(), kg: counters.optional(), reps: counters.optional(),
  seconds: counters.optional(), distance: counters.optional(), rir: counters.optional(), rpe: counters.optional(),
  note: text.optional(),
});
const exerciseSchema = rowSchema.extend({
  exerciseId: idSchema, name: text, muscle: text, mode: text, rest: counters, sets: z.array(setSchema).max(1000),
});
const workoutSchema = dated.extend({
  data: z.object({
    title: text, startedAt: number, pausedMs: counters, note: text, exercises: z.array(exerciseSchema).max(500),
    endedAt: number.optional(), pausedAt: number.optional(),
    rest: z.object({}).passthrough().optional(),
  }).passthrough(),
});
const schemas: Partial<Record<typeof collectionNames[number], typeof rowSchema | z.ZodType<Row>>> = {
  profile: rowSchema.extend({
    id: z.literal('local'), name: z.string().trim().min(1).max(60), interface: z.enum(['male', 'female']),
    units: z.enum(['metric', 'imperial']), age: z.number().int().min(13).max(120).optional(),
    height: number.positive().max(300).optional(), weight: number.positive().max(750).optional(),
  }),
  settings: rowSchema.extend({ id: z.literal('local') }),
  workouts: workoutSchema,
  activeWorkout: workoutSchema.extend({ id: z.literal('current') }),
  nutrition: dated.extend({ name: text, grams: counters, kcal: counters, protein: counters, fat: counters, carbs: counters }),
  water: dated.extend({ ml: number.positive().max(10000) }),
  sleep: dated.extend({ start: z.iso.datetime(), end: z.iso.datetime(), minutes: number.positive().max(1440) }),
  bodyMeasurements: dated.extend({ weight: number.positive().max(750).optional() }),
  wellbeing: dated,
  cycle: dated,
  plannedWorkouts: dated.extend({ title: text }),
  healthRecords: rowSchema.extend({ source: text, key: text, start: z.iso.datetime() }),
};

function validateTree(value: unknown, depth = 0, allowUndefined = false): void {
  if (depth > 32) throw new Error('В архиве слишком глубокая вложенность.');
  if (allowUndefined && value === undefined) return;
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return;
  if (Array.isArray(value)) {
    if (value.length > 200000) throw new Error('В архиве слишком много элементов.');
    for (const item of value) validateTree(item, depth + 1, allowUndefined);
    return;
  }
  if (typeof value !== 'object' || value === null ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    throw new Error('Некорректное значение в архиве.');
  }
  for (const [key, nested] of Object.entries(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype' || key.length > 128) {
      throw new Error('В архиве есть недопустимое поле.');
    }
    validateTree(nested, depth + 1, allowUndefined);
  }
}

export function validateDataset(input: unknown): Dataset {
  validateTree(input);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Ожидался набор записей.');
  const result: Dataset = {};
  for (const [collection, rows] of Object.entries(input)) {
    if (!supported.has(collection) || !Array.isArray(rows) || rows.length > 200000) {
      throw new Error('Неизвестный или слишком большой раздел резервной копии.');
    }
    const schema = schemas[collection as typeof collectionNames[number]] ?? rowSchema;
    const ids = new Set<string>();
    for (const row of rows) {
      const validated = schema.safeParse(row);
      if (!validated.success) throw new Error('Некорректные данные в разделе ' + collection + '.');
      if (ids.has(validated.data.id)) throw new Error('Повторяющийся идентификатор в разделе ' + collection + '.');
      ids.add(validated.data.id);
    }
    result[collection] = rows as Row[];
  }
  return result;
}

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, version);
    request.onupgradeneeded = () => {
      const store = request.result.objectStoreNames.contains(table)
        ? request.transaction!.objectStore(table)
        : request.result.createObjectStore(table, { keyPath: ['collection', 'id'] });
      // v1 → v2: add an index without rewriting or deleting existing records.
      if (!store.indexNames.contains(collectionIndex)) store.createIndex(collectionIndex, 'collection');
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        database = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      database = undefined;
      reject(request.error);
    };
    request.onblocked = () => setError('Закройте другие вкладки MAKAK FIT, чтобы обновить хранилище.');
  });
  return database;
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => () => T): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(table, mode);
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Операция с данными прервана.'));
    try {
      const finish = run(tx.objectStore(table));
      tx.oncomplete = () => resolve(finish());
    } catch (reason) {
      tx.abort();
      reject(reason);
    }
  });
}

function notify() {
  for (const listen of listeners) listen();
}

function setError(message: string) {
  error = message;
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function exportRecords(): Promise<Dataset> {
  const entries = await transaction<Entry[]>('readonly', store => {
    const result = store.getAll();
    return () => result.result as Entry[];
  });
  const result: Dataset = {};
  for (const { collection, row } of entries) {
    if (supported.has(collection)) (result[collection] ??= []).push(row);
  }
  return result;
}

async function readCollections(names: string[]): Promise<Dataset> {
  const entries = await transaction<Entry[]>('readonly', store => {
    const index = store.index(collectionIndex);
    const requests = names.map(name => index.getAll(name));
    return () => requests.flatMap(request => request.result as Entry[]);
  });
  const result: Dataset = {};
  for (const { collection, row } of entries) (result[collection] ??= []).push(row);
  return result;
}

function refresh(names?: string[]): Promise<void> {
  // Serialize full and targeted reads; otherwise a late refresh can overwrite
  // a newer snapshot or discard an update to a different collection.
  const task = refreshQueue.then(async () => {
    try {
      if (!names || !ready || error) snapshot = await exportRecords();
      else {
        const latest = await readCollections(names);
        const next = { ...snapshot };
        for (const name of names) {
          if (latest[name]?.length) next[name] = latest[name];
          else delete next[name];
        }
        snapshot = next;
      }
      ready = true;
      error = '';
      notify();
    } catch {
      setError('Не удалось открыть хранилище. Проверьте доступ к локальным данным и повторите попытку.');
    }
  });
  refreshQueue = task.catch(() => undefined);
  return task;
}

if (typeof window !== 'undefined') {
  void refresh();
  channel?.addEventListener('message', event => {
    const names: unknown = event.data?.collections;
    if (Array.isArray(names) && names.length && names.every(name => typeof name === 'string' && supported.has(name))) void refresh([...new Set<string>(names)]);
    else void refresh();
  });
  window.addEventListener('pageshow', () => void refresh());
}

async function mutate(run: (store: IDBObjectStore) => void, names?: string[]) {
  try {
    await transaction('readwrite', store => {
      run(store);
      return () => undefined;
    });
    channel?.postMessage(names?.length ? { collections: names } : 'changed');
    await refresh(names);
  } catch (reason) {
    setError('Не удалось сохранить изменения. Проверьте свободное место и повторите попытку.');
    throw reason;
  }
}

export function useCollection<T extends Row>(name: string): T[] {
  return useSyncExternalStore(subscribe, () => (snapshot[name] ?? empty) as T[]);
}

export function useStoreReady() {
  return useSyncExternalStore(subscribe, () => ready);
}

export function useStoreError() {
  return useSyncExternalStore(subscribe, () => error);
}

export function retryStore() {
  return refresh();
}

export async function writeRecords(operations: Write[], removals: Removal[] = []) {
  for (const { collection, row } of operations) {
    if (!supported.has(collection) || !idSchema.safeParse(row.id).success) throw new Error('Некорректная запись.');
  }
  for (const { collection, id } of removals) {
    if (!supported.has(collection) || !idSchema.safeParse(id).success) throw new Error('Некорректный идентификатор.');
  }
  await mutate(store => {
    for (const { collection, id } of removals) store.delete([collection, id]);
    for (const { collection, row } of operations) store.put({ collection, id: row.id, row });
  }, [...new Set([...operations, ...removals].map(operation => operation.collection))]);
}

export class WorkoutConflict extends Error {
  constructor() {
    super('Черновик изменён в другой вкладке. Откройте сохранённую версию заново.');
  }
}

// Compare and change the draft in the same transaction. The completion and
// removal are atomic, including when several tabs try to finish it together.
export async function changeActiveWorkout(expected?: WorkoutRow, draft?: WorkoutRow, completed?: WorkoutRow) {
  let conflict = false;
  await mutate(store => {
    const read = store.get(['activeWorkout', 'current']);
    read.onsuccess = () => {
      const current = read.result?.row as WorkoutRow | undefined;
      if (current?.data.startedAt !== expected?.data.startedAt ||
          current?.data.revision !== expected?.data.revision) {
        conflict = true;
        return;
      }
      if (draft) store.put({ collection: 'activeWorkout', id: 'current', row: draft });
      else store.delete(['activeWorkout', 'current']);
      if (completed) store.add({ collection: 'workouts', id: completed.id, row: completed });
    };
  }, completed ? ['activeWorkout', 'workouts'] : ['activeWorkout']);
  if (conflict) throw new WorkoutConflict();
}

export function putRecord<T extends Row>(collection: string, row: T) {
  return writeRecords([{ collection, row }]);
}

// Preserve fields changed elsewhere. Only callers supplying defaults may
// initialize an absent row, for singleton preferences in older profiles.
export async function patchRecord<T extends Row>(collection:string,id:string,patch:Partial<Omit<T,'id'>>,initial?:T){
  if(!supported.has(collection)||!idSchema.safeParse(id).success)throw Error('Некорректный идентификатор.');
  if(Object.hasOwn(patch,'id'))throw Error('Идентификатор записи нельзя изменить.');
  validateTree(patch, 0, true);
  if (initial) {
    if (initial.id !== id) throw Error('Идентификаторы записи и настроек по умолчанию различаются.');
    validateTree(initial, 0, true);
  }
  let missing=false;
  await mutate(store=>{
    const current=store.get([collection,id]);
    current.onsuccess=()=>{
      const saved = (current.result as Entry | undefined)?.row ?? initial;
      if (!saved) { missing = true; return; }
      store.put({ collection, id, row: { ...saved, ...patch, id } });
    };
  },[collection]);
  if(missing)throw Error('Запись уже удалена. Обновите список.');
}

export function deleteRecord(collection: string, id: string) {
  return writeRecords([], [{ collection, id }]);
}

export async function importRecords(data: Dataset, mode: 'merge' | 'replace' | 'update', expected?: Dataset) {
  const checked = validateDataset(data);
  if (mode === 'update' && !expected) throw new Error('Для обновления требуется проверенная локальная копия.');
  let conflict = false;
  await transaction('readwrite', store => {
    const apply = () => {
      if (mode === 'replace') store.clear();
      for (const [collection, rows] of Object.entries(checked)) {
        for (const row of rows) {
          const entry = { collection, id: row.id, row };
          if (mode === 'replace' || mode === 'update') store.put(entry);
          else {
            const existing = store.getKey([collection, row.id]);
            existing.onsuccess = () => { if (existing.result === undefined) store.add(entry); };
          }
        }
      }
    };
    if ((mode === 'replace' || mode === 'update') && expected) {
      const current = store.getAll();
      current.onsuccess = () => {
        const actual: Dataset = {};
        for (const { collection, row } of current.result as Entry[]) {
          if (supported.has(collection)) (actual[collection] ??= []).push(row);
        }
        if (JSON.stringify(actual) !== JSON.stringify(expected)) conflict = true;
        else apply();
      };
    } else apply();
    return () => undefined;
  });
  if (conflict) throw new Error(mode === 'replace'
    ? 'Данные изменились после создания копии. Скачайте свежую копию и повторите замену.'
    : 'Данные изменились после проверки. Сравните записи заново и повторите операцию.');
  const changed = mode === 'replace' ? undefined : Object.keys(checked);
  channel?.postMessage(changed?.length ? { collections: changed } : 'changed');
  await refresh(changed);
}

export function deleteAllRecords() {
  return mutate(store => { store.clear(); });
}

export function newId() {
  return crypto.randomUUID();
}

export function today(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return date.getFullYear() + '-' + month + '-' + day;
}

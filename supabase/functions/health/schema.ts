import { z } from 'zod';

export const uuid = z.uuid();
export const instant = z.iso.datetime({ offset: true });
export const day = z.iso.date();
const text = z.string().trim().min(1).max(200);
const note = z.string().trim().max(2000);
const amount = z.number().min(0).max(100_000);
const positive = amount.gt(0);
const rating = z.number().int().min(1).max(10);
const seconds = z.number().int().min(0).max(86_400);
export const confidence = z.enum(['measured', 'user_reported', 'estimated']);
export const source = z.enum(['chatgpt', 'manual', 'device', 'import']);
const load = z.number().min(0).max(2000);
const metrics = ['chest', 'waist', 'hips', 'upper_arm', 'forearm', 'thigh', 'calf', 'neck'] as const;

export const set = z.strictObject({
  load_kg: load.optional(), extra_kg: load.optional(), assistance_kg: load.optional(),
  reps: z.number().int().min(1).max(999).optional(), seconds: seconds.positive().optional(),
  distance_m: positive.optional(), kind: z.enum(['warmup', 'work', 'drop', 'test']).default('work'),
  rest_seconds: seconds.optional(), rpe: z.number().min(1).max(10).optional(),
  rir: z.number().min(0).max(15).optional(), side: z.enum(['both', 'left', 'right']).optional(),
  comment: note.optional(),
}).refine(value => value.reps || value.seconds || value.distance_m, 'Укажите повторения, время или дистанцию.');

export const exercise = z.strictObject({
  exercise_id: text, name: text,
  equipment: z.enum(['bodyweight', 'barbell', 'dumbbells', 'machine', 'cable', 'other']),
  mode: z.enum(['load', 'bodyweight', 'added_load', 'assisted', 'time', 'distance']),
  muscles: z.array(text).max(12).default([]), secondary_muscles: z.array(text).max(12).optional(),
  sets: z.array(set).max(100), comment: note.optional(),
}).superRefine((entry, ctx) => {
  entry.sets.forEach((value, index) => {
    const field = { load: 'load_kg', added_load: 'extra_kg', assisted: 'assistance_kg' } as const;
    if (entry.mode in field && value[field[entry.mode as keyof typeof field]] === undefined)
      ctx.addIssue({ code: 'custom', path: ['sets', index], message: 'Укажите вес для выбранного режима.' });
    if (entry.mode === 'time' && !value.seconds)
      ctx.addIssue({ code: 'custom', path: ['sets', index, 'seconds'], message: 'Укажите длительность.' });
  });
});

const hasFields = (value: object) => Object.keys(value).length > 0;
export const payloads = {
  body_weight: z.strictObject({ value: z.number().gt(0).max(750), unit: z.literal('kg') }),
  measurement: z.strictObject({ metric: z.union([z.enum(['height', ...metrics]), z.string().regex(/^custom:.{1,100}$/u)]), value: positive, unit: z.enum(['cm', 'custom']), note: note.optional() })
    .refine(value => value.metric.startsWith('custom:') || (value.unit === 'cm' && value.value <= 500), 'Параметры тела указываются в сантиметрах.'),
  meal: z.strictObject({ name: text, grams: positive.optional(), quantity: positive.optional(), kcal: amount.optional(), protein: amount.optional(), fat: amount.optional(), carbs: amount.optional(), fiber: amount.optional(), sugar: amount.optional(), nutrition_source: text.optional(), photo_estimate: z.boolean().optional(), meal: text.optional(), note: note.optional() }),
  water: z.strictObject({ ml: positive.max(10000), drink: text.optional(), note: note.optional() }),
  sleep: z.strictObject({
    start: instant, end: instant, minutes: z.number().gt(0).max(1440).optional(),
    awakenings: z.number().int().min(0).max(100).optional(), quality: rating.optional(),
    kind: z.enum(['night', 'nap']).default('night'), phases: z.strictObject({ deep_minutes: amount.optional(), rem_minutes: amount.optional(), light_minutes: amount.optional(), awake_minutes: amount.optional() }).optional(),
    pulse_bpm: z.number().min(20).max(250).optional(), hrv_ms: positive.optional(), note: note.optional(),
  }).refine(value => {
    const duration = (Date.parse(value.end) - Date.parse(value.start)) / 60000;
    return duration > 0 && duration <= 1440 && (value.minutes === undefined || value.minutes <= Math.ceil(duration));
  }, { path: ['end'], message: 'Пробуждение должно быть после засыпания. Проверьте дату и длительность сна.' }),
  workout: z.strictObject({
    title: text, status: z.enum(['open', 'finished']).default('finished'), ended_at: instant.optional(),
    duration_seconds: seconds.optional(), exercises: z.array(exercise).max(80).default([]),
    energy_kcal: amount.optional(), energy_source: text.optional(), difficulty: rating.optional(), wellbeing: rating.optional(), note: note.optional(),
  }).refine(value => (value.energy_kcal === undefined || value.energy_source !== undefined) && (value.status !== 'open' || !value.ended_at), 'Укажите источник расхода энергии и время окончания только завершённой тренировки.'),
  recovery: z.strictObject({
    resting_bpm: z.number().min(20).max(250).optional(), hrv_ms: positive.optional(), soreness: rating.optional(),
    fatigue: rating.optional(), stress: rating.optional(), mood: rating.optional(), energy: rating.optional(),
    appetite: rating.optional(), readiness: rating.optional(), symptoms: note.optional(), note: note.optional(),
  }).refine(hasFields, 'Укажите хотя бы один показатель.'),
  activity: z.strictObject({
    steps: z.number().int().min(0).max(200000).optional(), distance_m: amount.optional(), active_minutes: z.number().min(0).max(1440).optional(),
    energy_kcal: amount.optional(), energy_source: text.optional(), note: note.optional(),
  }).refine(value => hasFields(value) && (value.energy_kcal === undefined || value.energy_source !== undefined), 'Укажите показатель и источник оценки энергии.'),
};

export const types = Object.keys(payloads) as [keyof typeof payloads, ...(keyof typeof payloads)[]];
export const recordType = z.enum(types);
const key = z.string().regex(/^[A-Za-z0-9._:-]{8,170}$/);
const base = {
  profile_id: uuid, recorded_at: instant, source, confidence, idempotency_key: key,
};
export function recordSchema<T extends keyof typeof payloads>(type: T) {
  return z.strictObject({ ...base, type: z.literal(type), data: payloads[type] });
}
export const records = z.discriminatedUnion('type', [
  recordSchema('body_weight'), recordSchema('measurement'), recordSchema('meal'), recordSchema('water'),
  recordSchema('sleep'), recordSchema('workout'), recordSchema('recovery'), recordSchema('activity'),
]);
export type Input = z.infer<typeof records>;
export type DataType = Input['type'];
export type Saved = Input & { id: string; created_at: string; updated_at: string; revision: number; deleted_at: string | null };
export const batch = z.strictObject({ profile_id: uuid, records: z.array(records).min(1).max(60), restore: z.boolean().optional() })
  .refine(value => value.records.every(item => item.profile_id === value.profile_id), 'Пакет должен относиться к одному профилю.');
export const recordRef = z.strictObject({ profile_id: uuid, record_id: uuid });
const editRef = recordRef.extend({ revision: z.number().int().positive(), idempotency_key: key });
export const update = editRef.extend({ record: records }).refine(value => value.record.profile_id === value.profile_id && value.record.idempotency_key === value.idempotency_key);
export const patch = editRef.extend({
  recorded_at: instant.optional(), confidence: confidence.optional(), data: z.record(z.string(), z.unknown()).optional(),
}).refine(value => value.recorded_at!==undefined||value.confidence!==undefined||Object.keys(value.data??{}).length>0,'Укажите изменённые значения.');
export const append = editRef.extend({ exercises: z.array(exercise).min(1).max(80) });
export const finish = editRef.extend({ ended_at: instant, duration_seconds: seconds.optional(), difficulty: rating.optional(), wellbeing: rating.optional(), note: note.optional() });
export const remove = editRef.extend({ confirm: z.literal(true) });
export const filter = z.strictObject({
  profile_id: uuid, from: day.optional(), to: day.optional(), type: recordType.optional(), q: text.optional(),
  limit: z.number().int().min(1).max(100).optional(), before: instant.optional(), before_id: uuid.optional(), deleted: z.boolean().optional(),
}).refine(value => (!value.from || !value.to || value.from <= value.to) && (!!value.before === !!value.before_id), 'Проверьте диапазон дат или указатель страницы.');
export const analyticsFilter = z.strictObject({ profile_id: uuid, from: day.optional(), to: day.optional() })
  .refine(value => !value.from || !value.to || value.from <= value.to);
export const exerciseFilter = z.strictObject({ profile_id: uuid, from: day.optional(), to: day.optional(), exercise_id: text })
  .refine(value => !value.from || !value.to || value.from <= value.to);
export const profileUpdate = z.strictObject({ name: text.max(60), timezone: z.string().max(80).refine(value => {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}), birth_date: day.nullable().optional() });
export const grants = z.strictObject({ permissions: z.array(z.strictObject({ type: recordType, read: z.boolean(), write: z.boolean() })).max(types.length) })
  .refine(value => new Set(value.permissions.map(item => item.type)).size === value.permissions.length && value.permissions.every(item => !item.write || item.read));
export const oauthProfiles = z.strictObject({ profile_id: uuid });
export const exportFilter = z.strictObject({ profile_id: uuid, type: recordType.optional(), format: z.enum(['json', 'csv', 'zip']).default('json') });

export function canonical(record: Input): Input {
  if (record.type === 'sleep') {
    const elapsed = Math.round((Date.parse(record.data.end) - Date.parse(record.data.start)) / 60000);
    return { ...record, recorded_at: record.data.end, data: { ...record.data, minutes: record.data.minutes ?? Math.max(1, elapsed) } };
  }
  if (record.type === 'meal' && record.data.photo_estimate) {
    return { ...record, confidence: 'estimated', data: { ...record.data, nutrition_source: record.data.nutrition_source ?? 'Оценка по фотографии' } };
  }
  if (record.type === 'workout' && record.data.ended_at && Date.parse(record.data.ended_at) < Date.parse(record.recorded_at))
    throw new Error('Время окончания тренировки раньше её начала.');
  return record;
}

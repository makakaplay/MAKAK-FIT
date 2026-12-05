import { z } from 'zod';
import {
  analyticsFilter, append, batch, confidence, day, exerciseFilter, exportFilter, filter, finish, instant,
  patch, payloads, recordRef, records, remove, update, uuid, type DataType,
} from './schema.ts';

const input = (type: DataType) => z.strictObject({
  profile_id: uuid, recorded_at: instant,
  idempotency_key: z.string().regex(/^[A-Za-z0-9._:-]{8,170}$/),
  confidence, data: payloads[type],
});
export const toolset = {
  get_profiles: { path: 'profiles/list', schema: z.strictObject({}), description: 'List authorized profile IDs and per-category permissions. Resolve the intended profile before writing.', read: true },
  get_profile: { path: 'profiles/get', schema: z.strictObject({ profile_id: uuid }), description: 'Return information and permissions for a single authorized profile.', read: true },
  get_daily_summary: { path: 'daily', schema: z.strictObject({ profile_id: uuid, date: day.optional() }), description: 'Read one local calendar day. When omitted, use the profile local day.', read: true },
  get_health_history: { path: 'history', schema: filter, description: 'Read paginated history. Filter by date, type or q. Reuse next.before and next.before_id to continue.', read: true },
  get_analytics: { path: 'analytics', schema: analyticsFilter, description: 'Read computed trends and summaries for an inclusive local date interval. Correlation is descriptive.', read: true },
  get_exercise_analytics: { path: 'analytics/exercise', schema: exerciseFilter, description: 'Read exercise history grouped by equipment and measurement mode. Use the exercise_id from a recorded workout.', read: true },
  get_record: { path: 'records/get', schema: recordRef, description: 'Verify a saved record and obtain its current revision.', read: true },
  log_weight: { path: 'log/body_weight', schema: input('body_weight'), description: 'Save a weigh-in in kilograms.', read: false },
  log_measurement: { path: 'log/measurement', schema: input('measurement'), description: 'Save a height, circumference or custom measurement.', read: false },
  log_meal: { path: 'log/meal', schema: input('meal'), description: 'Save food and any known nutrients. Mark photo estimates and list the source of the estimate.', read: false },
  log_water: { path: 'log/water', schema: input('water'), description: 'Save one drink in milliliters.', read: false },
  log_sleep: { path: 'log/sleep', schema: input('sleep'), description: 'Save a night or nap with full timestamps including separate dates across midnight.', read: false },
  log_workout: { path: 'log/workout', schema: input('workout'), description: 'Save an ordered workout. Use status open to append movements and sets later.', read: false },
  append_workout_sets: { path: 'workouts/append', schema: append, description: 'Append sets or new ordered movements to an open workout, using its current revision.', read: false },
  finish_workout: { path: 'workouts/finish', schema: finish, description: 'Finish an open workout. Include its current revision and ending timestamp.', read: false },
  log_recovery: { path: 'log/recovery', schema: input('recovery'), description: 'Save wellbeing, subjective ratings, pulse or HRV. Record supplied data only.', read: false },
  log_activity: { path: 'log/activity', schema: input('activity'), description: 'Save steps, distance, active time or estimated energy expenditure and its source.', read: false },
  batch_log: { path: 'records/batch', schema: batch, description: 'Save mixed record types atomically to one explicitly identified profile. Supply one stable idempotency key per record.', read: false },
  update_record: { path: 'records/update', schema: update, description: 'Replace a record with its corrected full values. Use the existing record type and current revision.', read: false },
  patch_record: { path: 'records/patch', schema: patch, description: 'Correct specified fields of your own record. Reuse the initial revision, values and idempotency key on retry. Omit untouched fields. Use null to clear an optional data field.', read: false },
  delete_record: { path: 'records/delete', schema: remove, description: 'Move a record to trash only after the owner has explicitly confirmed the target. Supply confirm=true and current revision.', read: false, destructive: true },
  restore_record: { path: 'records/restore', schema: remove, description: 'Restore a record from trash with its current revision and owner confirmation.', read: false },
  export_data: { path: 'export', schema: exportFilter, description: 'Export authorized profile records as JSON, CSV or ZIP. On MCP CSV and ZIP are base64 attachments.', read: true },
} as const;
export type ToolName = keyof typeof toolset;
export const experimentalToolLimit = 20000;

export function schemaFor(schema: z.ZodType) {
  return z.toJSONSchema(schema, { target: 'draft-2020-12', io: 'input' });
}
export function advertisedTools() {
  return Object.entries(toolset).map(([name, tool]) => ({
    name, description: tool.description,
    inputSchema: schemaFor(tool.schema),
    annotations: { readOnlyHint: tool.read, destructiveHint: 'destructive' in tool, idempotentHint: true, openWorldHint: false },
  }));
}
export function openapi(origin: string, actions = false) {
  return {
    openapi: '3.1.0', info: { title: 'MAKAK FIT Health API', version: '1.0.0' },
    servers: [{ url: origin }],
    security: [{ bearerAuth: [] }],
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
    paths: Object.fromEntries(Object.entries(toolset).map(([name, tool]) => [
      '/' + tool.path,
      { post: {
        operationId: name, description: tool.description,
        ...(actions ? { 'x-openai-isConsequential': !tool.read } : {}),
        requestBody: { required: true, content: { 'application/json': { schema: schemaFor(tool.schema) } } },
        responses: {
          '200': { description: 'Authorized operation result', content: {
            'application/json': { schema: { type: 'object', properties: { data: {} }, required: ['data'] } },
            ...(tool.path === 'export' ? {
              'text/csv': { schema: { type: 'string' } },
              'application/zip': { schema: { type: 'string', contentEncoding: 'binary' } },
            } : {}),
          } },
          '400': { description: 'Invalid input' }, '401': { description: 'Authentication required' },
          '403': { description: 'Access denied' }, '404': { description: 'Record unavailable' },
          '409': { description: 'Revision or idempotency conflict' }, '429': { description: 'Rate limit exceeded' },
        },
      } },
    ])),
  };
}
export const validateLog = (type: DataType, data: object) => records.parse({ ...data, type, source: 'chatgpt' });

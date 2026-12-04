import { z } from 'zod'
import { metrics, wellbeingFields } from '../journals/model'
import type { Dataset } from '../store'
import { mealPlanSchema,shoppingSchema } from '../journals/menuPlan'

const text = z.string().max(10000)
const shortText = z.string().max(200)
const number = z.number().finite()
const count = number.nonnegative()
const id = z.string().min(1).max(170)
const positive = number.positive()
const photo = z.string().max(7_000_000).optional()
const stringList = z.array(shortText).max(1000)
const date = z.iso.date()
const instant = z.iso.datetime()
const local = z.literal('local')
const rating = z.number().int().min(1).max(5).optional()
const mode = z.enum(['weight', 'body', 'time', 'distance', 'assisted'])
const food = z.object({
  id, name: text, brand: text.optional(), barcode: shortText.optional(), source: shortText.optional(),
  kcal: count, protein: count, fat: count, carbs: count, fiber: count.optional(), calciumMg: count.optional(), ironMg: count.optional(),
})
const workoutOptions = z.object({
  data: z.object({
    revision: id.optional(), focus: z.boolean().optional(), stopwatchStartedAt: count.optional(), stopwatchSeconds: count.optional(),
    bodyWeight: positive.max(750).optional(), rating, programId: id.optional(), planId: id.optional(),
    durationUnknown: z.boolean().optional(),
    rest: z.object({ total: count, endsAt: count.optional(), remaining: count.optional(), afterSetId: id.optional() }).optional(),
    exercises: z.array(z.object({
      mode, sourceName: shortText.optional(), superset: shortText.optional(), note: text.optional(), targetMin: count.optional(), targetMax: count.optional(), sets: z.array(z.object({
        kind: z.enum(['warmup', 'work', 'drop']), side: z.enum(['both', 'left', 'right']).optional(), failure: z.boolean().optional(),
        addedKg: count.max(2000).optional(), underLoad: count.int().max(86400).optional(),
        tempo: z.string().max(7).optional(), negatives: count.int().max(999).optional(),
      })),
    })),
  }),
})

// Store validation checks primary row identities and core values. These archive checks
// cover fields that the domain views render directly or use as collections.
const checks: Record<string, z.ZodType> = {
  profile: z.object({
    avatar: z.enum(['male', 'female', 'emblem']).optional(), birthDate: date.optional(), goals: stringList.optional(), days: stringList.optional(),
    activity: shortText.optional(), experience: shortText.optional(), pause: shortText.optional(), equipment: shortText.optional(),
    healthNotes: text.optional(), customGoal: shortText.optional(), frequency: count.optional(), duration: count.optional(),
    location: shortText.optional(), previousRecords: text.optional(),
  }),
  settings: z.object({
    theme: z.enum(['Neon', 'AMOLED', 'Arctic', 'Rose', 'Ocean', 'Crimson', 'Forest', 'Gold', 'Graphite', 'Aurora', 'Copper', 'Custom']),
    autoTheme: z.boolean().optional(), customAccent: z.string().regex(/^#[\da-f]{6}$/i).optional(),
    glow: number.min(0).max(100).optional(), animation: z.boolean().optional(), dashboard: stringList.optional(),
    hidden: stringList.optional(), reminders: z.boolean().optional(), lockAfterBackground: z.boolean().optional(),
    quickActions: z.boolean().optional(), compactLive: z.boolean().optional(), haptics: z.boolean().optional(), motionStyle:z.enum(['smooth','minimal']).optional(),
    dashboardLayout:z.enum(['standard','wide']).optional(),textSize:z.enum(['normal','large']).optional(),highContrast:z.boolean().optional(),lowEffects:z.boolean().optional(),restSound:z.enum(['classic','soft','bright']).optional(),
  }),
  journalSettings: z.object({
    id: local, hideCalories: z.boolean().optional(), hideBodyCharts: z.boolean().optional(),
    waterGoal: positive.max(15000).optional(), mealNames: stringList.optional(), cycleEnabled: z.boolean().optional(),
  }),
  workoutPreferences: z.object({ id: z.literal('rest'), sound: z.boolean().optional(), vibrate: z.boolean().optional(), voice:z.boolean().optional(), auto: z.boolean().optional(), effort: z.enum(['rir','rpe']).optional(), weightStep: positive.max(100).optional(), restByKind: z.object({warmup: count.max(900).optional(), work: count.max(900).optional(), drop: count.max(900).optional()}).optional() }),
  workouts: workoutOptions,
  activeWorkout: workoutOptions,
  trainingGoals: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('week'), target: positive.int().max(7) }),
    z.object({ kind: z.literal('month'), target: positive.int().max(31) }),
    z.object({ kind: z.literal('weight'), target: positive.max(2000), exerciseId: id }),
  ]),
  programs: z.object({
    title: text, description: text, days: z.array(z.number().int().min(0).max(6)).max(7), archived: z.boolean().optional(), coachDraft: z.boolean().optional(), folder: shortText.optional(),
    exercises: z.array(z.object({
      exerciseId: id, sets: z.number().int().min(1).max(20), minReps: positive.optional(), maxReps: positive.optional(),
      kg: count.optional(), rest: count.max(86400), superset: shortText.optional(), note: text.optional(), warmupSets: count.int().max(10).optional(),
    })).max(500),
  }),
  exercises: z.object({
    name: text, aliases: text, muscle: shortText, secondary: text, equipment: shortText, mode, level: shortText,
    movement: shortText.optional(), technique: text, mistakes: text, caution: text, notes: text.optional(), image: photo,
    englishName: shortText.optional(), setup: text.optional(), breathing: text.optional(),
  }),
  exerciseFavorites: z.object({ note: text.optional(), favorite: z.boolean().optional() }),
  manualRecords: z.object({
    exerciseId: id, exercise: text, kind: z.enum(['weight', 'reps', 'setVolume', 'estimated', 'volume', 'time', 'distance']),
    value: positive, date, kg: count.optional(), reps: count.optional(), source: z.enum(['workout', 'manual']), workoutId: id.optional(),
    mode: mode.optional(), side: z.enum(['both', 'left', 'right']).optional(),
  }),
  nutrition: z.object({ meal: shortText, productId: id.optional(), brand: text.optional(), source: shortText.optional(), fiber: count.optional(), calciumMg: count.optional(), ironMg: count.optional(), photo,
    loggedAt: count.optional(), estimated: z.boolean().optional() }),
  products: food,
  recipes: z.object({
    name: text, yieldGrams: positive.max(1_000_000), notes: text.optional(),
    ingredients: z.array(z.object({ food, grams: positive })).min(1).max(1000),
  }),
  sleep: z.object({
    kind: z.enum(['night', 'nap']).optional(), source: shortText.optional(), awakenings: count.optional(),
    quality: rating, energy: rating, note: text.optional(), bed: instant.optional(),
    startLocal: shortText.optional(), bedLocal: shortText.optional(), endLocal: shortText.optional(),
    startOffset: shortText.optional(), endOffset: shortText.optional(), bedOffset: shortText.optional(),
  }),
  bodyMeasurements: z.object({
    ...Object.fromEntries(metrics.map(metric => [metric.key, number.optional()])),
    photo, note: text.optional(), customName: shortText.optional(), customValue: number.optional(),
  }),
  wellbeing: z.object({
    ...Object.fromEntries(wellbeingFields.map(field => [field.key, rating])), pain: text.optional(), note: text.optional(),
  }),
  cycle: z.object({ flow: shortText, symptoms: text, note: text }),
  healthRecords: z.object({ end: instant, value: number, unit: shortText, origin: text.optional(), recordId: id, importedAt: instant }),
  reminders: z.object({ title: text, time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/), nativeId: z.number().int().nonnegative() }),
  plannedWorkouts: z.object({ notes: text.optional(), programId: id.optional(), coachCycleId:id.optional() }),
}

export function validateArchiveDomains(data: Dataset) {
  for (const [collection, check] of Object.entries(checks)) {
    if (data[collection]?.some(row => !check.safeParse(row).success)) {
      throw new Error('Некорректные данные в разделе ' + collection + '.')
    }
  }
  for(const row of data.recommendations??[]){
    const kind=(row as {kind?:string}).kind;
    if((kind==='meal-plan'&&!mealPlanSchema.safeParse(row).success)||(kind==='shopping-item'&&!shoppingSchema.safeParse(row).success))throw new Error('Некорректные данные меню или списка покупок.');
  }
  return data
}

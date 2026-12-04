export type Movement = 'bench' | 'chestPress' | 'fly' | 'pushup' | 'dip' | 'pullup' | 'pulldown' | 'straightPull' | 'pullover' | 'row' | 'invertedRow' |
  'overheadPress' | 'landminePress' | 'lateralRaise' | 'frontRaise' | 'rearFly' | 'shrug' | 'curl' | 'pushdown' | 'extension' | 'kickback' |
  'squat' | 'lunge' | 'sideLunge' | 'hinge' | 'legPress' | 'legExtension' | 'legCurl' | 'bridge' | 'hipKick' | 'abduction' | 'calf' |
  'crunch' | 'legRaise' | 'hangRaise' | 'plank' | 'birdDog' | 'pallof' | 'sideBend' | 'jack' | 'gait' | 'swing' | 'wallSlide'

export type Equipment = 'body' | 'bar' | 'db' | 'kb' | 'cable' | 'band' | 'smith' | 'machine' | 'pullup' | 'dip' | 'rings' | 'landmine' | 'sled'

export interface Routine {
  movement: Movement
  equipment: Equipment
  variant?: string
  grip?: number
  incline?: number
  unilateral?: boolean
  pause?: boolean
  hold?: boolean
  duration?: number
}

type Variant = string | [string, Omit<Partial<Routine>, 'movement'>]
const data: Record<string, Routine> = Object.create(null) as Record<string, Routine>
function add(movement: Movement, equipment: Equipment, variants: Variant[]) {
  for (const entry of variants) {
    const [id, options] = typeof entry === 'string' ? [entry, {}] : entry
    if (data[id]) throw new Error('Duplicate motion: ' + id)
    data[id] = { movement, equipment, ...options }
  }
}

add('bench', 'bar', [
  'bench-press', ['incline-bench', { incline: 27 }], ['decline-bench', { incline: -13 }],
  ['close-bench', { grip: .22 }], ['paused-bench', { pause: true }], ['floor-bar-press', { variant: 'floor' }],
  ['dumbbell-bench', { equipment: 'db' }], ['dumbbell-incline', { equipment: 'db', incline: 27 }],
  ['db-neutral-bench', { equipment: 'db', variant: 'neutral', grip: .28 }], ['db-floor-press', { equipment: 'db', variant: 'floor' }],
  ['single-db-floor', { equipment: 'db', variant: 'floor', unilateral: true }], ['smith-bench', { equipment: 'smith' }],
  ['high-incline-db-press', { equipment: 'db', incline: 52 }],
])
add('chestPress', 'cable', [
  'chest-cable-press', ['band-chest-press', { equipment: 'band' }], ['chest-machine', { equipment: 'machine', variant: 'seated' }],
])
add('pushup', 'body', [
  'push-up', ['incline-push-up', { variant: 'incline' }], ['decline-push-up', { variant: 'decline' }],
  ['diamond-push-up', { grip: .075 }], ['deficit-push-up', { variant: 'deficit' }], ['weighted-push-up', { variant: 'weighted' }],
  ['pike-push-up', { variant: 'pike' }], ['ring-pushup', { equipment: 'rings', variant: 'incline' }], ['scapular-pushup', { variant: 'scapula' }],
])
add('dip', 'dip', [
  ['chest-dips', { variant: 'lean' }], 'triceps-dip', ['bench-dip', { variant: 'bench' }], ['ring-dip', { equipment: 'rings' }],
  ['ring-support', { equipment: 'rings', hold: true }], ['machine-dip-assisted', { equipment: 'machine', variant: 'assisted' }],
])
add('fly', 'cable', [
  ['db-fly', { equipment: 'db', variant: 'bench' }], ['db-incline-fly', { equipment: 'db', variant: 'bench', incline: 28 }],
  'cable-fly', ['cable-low-fly', { variant: 'low' }], ['cable-high-fly', { variant: 'high' }],
  ['pec-deck', { equipment: 'machine', variant: 'seated' }], ['band-fly', { equipment: 'band' }],
])
add('pullup', 'pullup', [
  'pull-up', ['chin-up', { grip: .24, variant: 'under' }], ['neutral-pull-up', { grip: .20, variant: 'neutral' }],
  ['weighted-pull-up', { variant: 'weighted' }], ['band-pull-up', { variant: 'band' }], ['machine-pull-up', { equipment: 'machine', variant: 'assisted' }],
  ['gravitron-neutral-pull', { equipment: 'machine', variant: 'assisted-neutral', grip: .22 }],
  ['scapular-pullup', { variant: 'scapula' }], ['dead-hang', { hold: true }], ['hanging-scapula-hold', { variant: 'scapula', hold: true }],
])
add('pulldown', 'cable', [
  'lat-pulldown', ['supinated-pulldown', { grip: .25, variant: 'under' }], ['close-pulldown', { grip: .15, variant: 'neutral' }],
  ['unilateral-pulldown', { unilateral: true }], ['band-pulldown', { equipment: 'band', variant: 'kneel' }],
])
add('straightPull', 'cable', ['straight-pulldown'])
add('pullover', 'db', ['db-pullover'])
add('row', 'bar', [
  'bar-row', ['pendlay-row', { variant: 'floor', incline: 77 }], ['yates-row', { variant: 'under', incline: 38 }],
  ['db-row', { equipment: 'db', variant: 'support', unilateral: true }], ['db-chest-row', { equipment: 'db', variant: 'chest', incline: 48 }],
  ['seal-row', { variant: 'chest', incline: 90 }], ['t-bar-row', { equipment: 'landmine', grip: .15 }],
  ['cable-row', { equipment: 'cable', variant: 'seated', grip: .14 }], ['cable-one-row', { equipment: 'cable', variant: 'seated', unilateral: true }],
  ['machine-row', { equipment: 'machine', variant: 'seated' }], ['band-row', { equipment: 'band', variant: 'seated' }],
  ['meadows-row', { equipment: 'landmine', variant: 'side', unilateral: true }], ['landmine-row', { equipment: 'landmine', unilateral: true }],
  ['cable-high-row', { equipment: 'cable', variant: 'high' }], ['face-pull', { equipment: 'cable', variant: 'face', grip: .30 }],
])
add('invertedRow', 'pullup', ['inverted-row', ['ring-row', { equipment: 'rings' }]])
add('overheadPress', 'bar', [
  'military-press', ['seated-bar-press', { variant: 'seated' }], ['db-press', { equipment: 'db', variant: 'seated' }],
  ['db-standing-press', { equipment: 'db' }], ['db-one-press', { equipment: 'db', unilateral: true }],
  ['arnold-press', { equipment: 'db', variant: 'arnold' }], ['kettlebell-press', { equipment: 'kb', unilateral: true }],
  ['push-press', { variant: 'dip' }], ['z-press', { variant: 'floor' }], ['machine-shoulder', { equipment: 'machine', variant: 'seated' }],
  ['band-shoulder-press', { equipment: 'band' }],
])
add('landminePress', 'landmine', ['landmine-press', ['half-kneeling-landmine', { variant: 'kneel', unilateral: true }]])
add('lateralRaise', 'db', [
  'db-lateral', ['cable-lateral', { equipment: 'cable', unilateral: true }], ['machine-lateral', { equipment: 'machine', variant: 'seated' }],
  ['band-lateral', { equipment: 'band' }],
])
add('frontRaise', 'db', ['db-front', ['plate-front', { equipment: 'bar', variant: 'plate' }], ['cable-front', { equipment: 'cable' }]])
add('rearFly', 'db', [
  'db-reverse-fly', ['reverse-pec-deck', { equipment: 'machine', variant: 'seated' }],
  ['cable-reverse-fly', { equipment: 'cable', variant: 'high' }], ['band-pull-apart', { equipment: 'band', variant: 'horizontal' }],
  ['prone-y', { equipment: 'body', variant: 'prone-y' }], ['prone-t', { equipment: 'body', variant: 'prone-t' }],
])
add('shrug', 'db', ['db-shrug', ['bar-shrug', { equipment: 'bar' }]])
add('curl', 'db', [
  ['bar-curl', { equipment: 'bar' }], ['ez-curl', { equipment: 'bar', variant: 'ez' }], 'db-curl',
  ['incline-curl', { incline: 34, variant: 'incline' }], ['hammer-curl', { variant: 'hammer' }],
  ['cross-hammer', { variant: 'cross', unilateral: true }], ['concentration-curl', { variant: 'concentration', unilateral: true }],
  ['preacher-curl', { equipment: 'bar', variant: 'preacher' }], ['db-preacher-curl', { variant: 'preacher', unilateral: true }],
  ['spider-curl', { variant: 'spider' }], ['cable-curl', { equipment: 'cable' }], ['bayesian-curl', { equipment: 'cable', variant: 'behind', unilateral: true }],
  ['rope-curl', { equipment: 'cable', variant: 'hammer' }], ['band-curl', { equipment: 'band' }],
  ['machine-curl', { equipment: 'machine', variant: 'preacher' }], ['reverse-curl', { equipment: 'bar', variant: 'reverse' }],
])
add('pushdown', 'cable', [
  ['rope-pushdown', { variant: 'rope' }], 'bar-pushdown', ['one-pushdown', { unilateral: true }],
  ['reverse-pushdown', { variant: 'under' }], ['band-pushdown', { equipment: 'band' }],
])
add('extension', 'db', [
  ['ez-skullcrusher', { equipment: 'bar', variant: 'bench' }], ['db-skullcrusher', { variant: 'bench' }],
  'db-overhead-extension', ['db-single-overhead', { unilateral: true }],
  ['overhead-cable-extension', { equipment: 'cable', variant: 'facing-away' }], ['band-overhead-extension', { equipment: 'band' }],
])
add('kickback', 'db', [['db-kickback', { unilateral: true }]])
add('squat', 'bar', [
  'bar-squat', ['front-squat', { variant: 'front' }], ['box-squat', { variant: 'box', pause: true }],
  ['paused-squat', { pause: true }], ['zercher-squat', { variant: 'zercher' }], ['smith-squat', { equipment: 'smith' }],
  ['goblet-squat', { equipment: 'kb', variant: 'goblet' }], ['db-squat', { equipment: 'db' }],
  ['body-squat', { equipment: 'body' }], ['heel-raised-squat', { equipment: 'body', variant: 'heels' }],
  ['wall-sit', { equipment: 'body', variant: 'wall', hold: true }], ['belt-squat', { equipment: 'machine', variant: 'belt' }],
  ['landmine-squat', { equipment: 'landmine', variant: 'goblet' }],
])
add('lunge', 'body', [
  ['split-squat', { variant: 'split' }], ['bulgarian-squat', { equipment: 'db', variant: 'bulgarian' }],
  'forward-lunge', ['walking-lunge', { equipment: 'db', variant: 'forward-travel' }], ['reverse-lunge', { equipment: 'db', variant: 'reverse' }],
  ['curtsy-lunge', { variant: 'curtsy' }], ['heel-elevated-split', { variant: 'heels' }],
  ['landmine-reverse-lunge', { equipment: 'landmine', variant: 'reverse' }],
])
add('sideLunge', 'body', ['lateral-lunge', ['cossack-squat', { variant: 'cossack' }]])
add('hinge', 'bar', [
  'bar-rdl', ['db-rdl', { equipment: 'db' }], ['single-rdl', { equipment: 'db', variant: 'single', unilateral: true }],
  ['kickstand-rdl', { equipment: 'db', variant: 'kickstand' }], ['good-morning', { variant: 'morning' }],
  ['deadlift', { variant: 'floor' }], ['sumo-deadlift', { variant: 'sumo' }], ['trap-deadlift', { variant: 'trap' }],
  ['kb-deadlift', { equipment: 'kb', variant: 'floor' }], ['rack-pull', { variant: 'rack' }],
  ['cable-pull-through', { equipment: 'cable', variant: 'through' }],
])
add('legPress', 'sled', ['leg-press', ['single-leg-press', { unilateral: true }], ['hack-squat', { variant: 'hack' }], ['press-calf', { variant: 'calf' }]])
add('legExtension', 'machine', ['leg-extension', ['single-leg-extension', { unilateral: true }]])
add('legCurl', 'machine', [
  ['lying-leg-curl', { variant: 'lying' }], 'seated-leg-curl', ['standing-leg-curl', { variant: 'standing', unilateral: true }],
])
add('bridge', 'body', [
  'glute-bridge', ['single-glute-bridge', { unilateral: true }], ['frog-pump', { variant: 'frog' }],
  ['bar-hip-thrust', { equipment: 'bar', variant: 'thrust' }], ['db-hip-thrust', { equipment: 'db', variant: 'thrust' }],
  ['machine-hip-thrust', { equipment: 'machine', variant: 'thrust' }],
])
add('hipKick', 'body', [
  ['cable-kickback', { equipment: 'cable', variant: 'standing' }], ['band-kickback', { equipment: 'band', variant: 'standing' }], 'donkey-kick',
  ['fire-hydrant', { variant: 'side' }],
])
add('abduction', 'body', [
  'side-lying-abduction', ['clamshell', { equipment: 'band', variant: 'shell' }], ['machine-abduction', { equipment: 'machine', variant: 'machine' }],
  ['machine-adduction', { equipment: 'machine', variant: 'adduction' }], ['standing-cable-adduction', { equipment: 'cable', variant: 'standing' }],
])
add('calf', 'body', [
  'standing-calf', ['db-calf', { equipment: 'db' }], ['single-calf', { unilateral: true }], ['seated-calf', { equipment: 'machine', variant: 'seated' }],
  ['machine-calf', { equipment: 'machine' }], ['smith-calf', { equipment: 'smith' }], ['soleus-wall-hold', { hold: true, variant: 'wall' }],
])
add('crunch', 'body', [
  'crunch', ['sit-up', { variant: 'sit' }], ['decline-sit-up', { variant: 'decline' }],
  ['cable-crunch', { equipment: 'cable', variant: 'kneel' }], ['machine-crunch', { equipment: 'machine', variant: 'machine' }],
  ['bicycle-crunch', { variant: 'cycle' }],
])
add('legRaise', 'body', ['lying-leg-raise', ['reverse-crunch', { variant: 'reverse' }]])
add('hangRaise', 'pullup', [
  'hanging-knee-raise', ['hanging-leg-raise', { variant: 'straight' }],
  ['captain-knee-raise', { equipment: 'dip', variant: 'captain' }], ['hanging-hold-knees', { hold: true }],
])
add('plank', 'body', [
  ['plank', { hold: true }], ['high-plank', { hold: true, variant: 'high' }],
  ['side-plank', { hold: true, variant: 'side' }], ['side-plank-knees', { hold: true, variant: 'side-knees' }],
  ['reverse-plank', { hold: true, variant: 'reverse' }], ['bear-plank', { hold: true, variant: 'bear' }], ['plank-taps', { variant: 'taps' }],
  ['mountain-climber', { variant: 'climb' }], ['renegade-row', { equipment: 'db', variant: 'row' }],
])
add('birdDog', 'body', ['bird-dog', ['dead-bug', { variant: 'supine' }]])
add('pallof', 'cable', ['pallof-press', ['band-pallof', { equipment: 'band' }]])
add('sideBend', 'db', ['db-side-bend'])
add('jack', 'body', ['jumping-jack'])
add('gait', 'body', [
  ['running', { variant: 'run', duration: 1.3 }], ['treadmill', { equipment: 'machine', variant: 'tread', duration: 1.3 }],
  ['walking', { duration: 2 }], ['farmer-walk', { equipment: 'db', duration: 2 }], ['suitcase-walk', { equipment: 'kb', unilateral: true, duration: 2 }],
])
add('swing', 'kb', ['kb-swing'])
add('wallSlide', 'body', ['wall-slide'])

export const routines: Readonly<Record<string, Routine>> = Object.freeze(data)
export function routineFor(id: string): Routine | undefined { return routines[id] }
export function hasStudioMotion(id: string) { return routineFor(id) !== undefined }

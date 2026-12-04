export const dashboardPresets={
  balanced:{label:'Баланс',order:['workouts','sleep','nutrition','water','wellbeing','steps','weight']},
  training:{label:'Тренировки',order:['workouts','wellbeing','sleep','steps','water','nutrition','weight']},
  recovery:{label:'Восстановление',order:['sleep','wellbeing','water','workouts','nutrition','steps','weight']},
} as const;
export type DashboardPreset=keyof typeof dashboardPresets;
export function presetOrder(key:DashboardPreset,known:readonly string[]){
  return [...new Set([...dashboardPresets[key].order.filter(id=>known.includes(id)),...known])];
}
export const restSounds={classic:{frequency:620,seconds:.25},soft:{frequency:440,seconds:.18},bright:{frequency:880,seconds:.20}} as const;
export type RestSound=keyof typeof restSounds;
export function restSound(value:unknown){
  return typeof value==='string'&&Object.hasOwn(restSounds,value)?restSounds[value as RestSound]:restSounds.classic;
}

import type { Dataset, Row } from '../store';

// Device-local state is never applied from another device in a transfer.
export const portableCollections = ['workouts','programs','exercises','nutrition','water','sleep','bodyMeasurements','wellbeing','products','recipes','cycle','foodFavorites','manualRecords','exerciseFavorites','healthRecords','plannedWorkouts','scheduledWorkouts','activity','recommendations','trainingGoals'] as const;
export type PortableCollection = typeof portableCollections[number];
export const portableLabels: Record<PortableCollection,string> = {
  workouts:'Тренировки',programs:'Программы',exercises:'Упражнения',nutrition:'Питание',water:'Вода',sleep:'Сон',
  bodyMeasurements:'Замеры',wellbeing:'Самочувствие',products:'Продукты',recipes:'Рецепты',cycle:'Цикл',
  foodFavorites:'Избранные продукты',manualRecords:'Рекорды',exerciseFavorites:'Избранные упражнения',
  healthRecords:'Показатели устройств',plannedWorkouts:'Планы тренировок',scheduledWorkouts:'Расписание тренировок',activity:'Активность',recommendations:'Рекомендации',trainingGoals:'Тренировочные цели'
};
export function portableSnapshot(data: Dataset, selected: readonly string[], includeProfile = true): Dataset {
  const names = new Set<string>(selected.filter(name=>portableCollections.some(key=>key===name)));
  if(includeProfile) names.add('profile');
  return Object.fromEntries(Object.entries(data).filter(([name])=>names.has(name)));
}
function canonical(value: unknown): string {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value!==null&&typeof value==='object'){
    return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';
  }
  return JSON.stringify(value)??'null';
}
export const equalRow = (a: Row, b: Row) => canonical(a)===canonical(b);
export function reviewTransfer(local: Dataset, incoming: Dataset) {
  return portableCollections.flatMap(name=>{
    if(!incoming[name]?.length)return [];
    const current=new Map((local[name]??[]).map(row=>[row.id,row]));
    const added:Row[]=[], conflicts:{local:Row;incoming:Row}[]=[];
    let identical=0;
    for(const row of incoming[name]){
      const old=current.get(row.id);
      if(!old)added.push(row);
      else if(equalRow(old,row))identical++;
      else conflicts.push({local:old,incoming:row});
    }
    return [{name,added,identical,conflicts}];
  });
}
export function transferWrites(review: ReturnType<typeof reviewTransfer>, chosen: readonly string[], overwrite: readonly string[]) {
  return Object.fromEntries(review.filter(section=>chosen.includes(section.name)).map(section=>[
    section.name,[...section.added,...(overwrite.includes(section.name)?section.conflicts.map(c=>c.incoming):[])]
  ])) as Dataset;
}

import { dayIn, shiftDay } from '../../supabase/functions/health/analytics';
import type { Input } from '../../supabase/functions/health/schema';
export const labels: Record<Input['type'],string> = {body_weight:'Вес',measurement:'Параметры тела',meal:'Питание',water:'Вода',sleep:'Сон',workout:'Тренировка',recovery:'Восстановление',activity:'Активность'};
export const measures: Record<string,string> = {height:'Рост',chest:'Грудь',waist:'Талия',hips:'Бёдра',upper_arm:'Плечо',forearm:'Предплечье',thigh:'Бедро',calf:'Икра',neck:'Шея'};
export const measureName = (name: string) => measures[name] ?? name.replace(/^custom:/,'');
export const num = (n: number | null | undefined, unit = '') => n == null ? '—' : new Intl.NumberFormat('ru',{maximumFractionDigits:2}).format(n) + (unit?' '+unit:'');
export const time = (minutes: number | null | undefined) => {
  if(minutes==null)return '—';
  const rounded=Math.round(minutes), hours=Math.floor(rounded/60), remainder=rounded%60;
  return hours?[hours+' ч',remainder?remainder+' мин':''].filter(Boolean).join(' '):remainder+' мин';
};
export const stampLabel = (stamp: string,zone: string) => new Intl.DateTimeFormat('ru',{timeZone:zone,dateStyle:'short',timeStyle:'short'}).format(new Date(stamp));
export const sources = { chatgpt:'ChatGPT', manual:'Веб-приложение', device:'Устройство', import:'Импорт' };
export const confidenceLabels = {user_reported:'Сообщено', measured:'Измерено', estimated:'Оценка'};
export function heading(row: Input) {
  switch (row.type) {
    case 'body_weight': return num(row.data.value,'кг');
    case 'measurement': return measureName(row.data.metric) + ' · ' + num(row.data.value,row.data.unit==='cm'?'см':'');
    case 'meal': return row.data.name+(row.data.kcal===undefined?'':' · '+num(row.data.kcal,'ккал'));
    case 'water': return (row.data.drink ?? 'Жидкость') + ' · '+num(row.data.ml,'мл');
    case 'sleep': return (row.data.kind==='nap'?'Дневной сон':'Ночной сон')+' · '+time(row.data.minutes);
    case 'workout': return row.data.title+(row.data.status==='open'?' · в процессе':'');
    case 'activity': return row.data.steps!==undefined?num(row.data.steps,'шагов'):'Активность';
    case 'recovery': return row.data.readiness!==undefined?'Готовность '+num(row.data.readiness,'/ 10'):'Самочувствие';
  }
}
export const periods = [['today','Сегодня'],['yesterday','Вчера'],['week','Последние 7 дней'],['fortnight','Последние 14 дней'],['month','Последние 30 дней'],['quarter','Последние 90 дней'],['half','Полгода'],['year','Год'],['all','Весь период'],['custom','Свои даты']] as const;
export type Period = typeof periods[number][0];
export type Range = {from?:string;to?:string};
const formatDay = (day: string) => day.split('-').reverse().join('.');
export function formatRange({from,to}: Range): string {
  if (from && to) return from===to?formatDay(from):formatDay(from)+' – '+formatDay(to);
  if (from) return 'С '+formatDay(from);
  if (to) return 'До '+formatDay(to);
  return 'Все даты';
}
const monthShift = (day: string, delta: number) => {
  const [year, month, dayOfMonth] = day.split('-').map(Number);
  const date = new Date(Date.UTC(year,month-1+delta,1,12));
  const monthEnd = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0,12)).getUTCDate();
  date.setUTCDate(Math.min(monthEnd,dayOfMonth));
  return date.toISOString().slice(0,10);
};
export function getRange(period: Period, custom: Range, zone: string, now = new Date()): Range {
  const day = dayIn(now,zone);
  switch (period) {
    case 'today': return {from:day,to:day};
    case 'yesterday': { const previous=shiftDay(day,-1); return {from:previous,to:previous}; }
    case 'week': return {from:shiftDay(day,-6),to:day};
    case 'fortnight': return {from:shiftDay(day,-13),to:day};
    case 'month': return {from:shiftDay(day,-29),to:day};
    case 'quarter': return {from:shiftDay(day,-89),to:day};
    case 'half': return {from:monthShift(day,-6),to:day};
    case 'year': return {from:monthShift(day,-12),to:day};
    case 'custom': return custom;
    default: return {};
  }
}

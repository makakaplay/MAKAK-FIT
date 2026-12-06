import type { Report } from './CloudAnalytics';

export const duoMetrics = ['kcal', 'sessions', 'sleep'] as const;
export type DuoMetric = typeof duoMetrics[number];
type Row = Pick<Report['series'][number], 'date' | DuoMetric>;
export type DuoPoint = { date: string; values: [number | null, number | null] };
export function dateCoverage(days: number, paired: number, observed: readonly [number, number]) {
  const either = observed[0] + observed[1] - paired;
  return { both: paired, one: either - paired, neither: Math.max(0, days - either) };
}

export function pairedDifference(values: readonly [number | null, number | null]) {
  if (values[0] === null || values[1] === null) return null;
  const difference = Math.abs(Math.round(values[0]) - Math.round(values[1]));
  return { amount: difference, higher: difference === 0 ? null : values[0] > values[1] ? 0 : 1 };
}

export type DuoSummary = {
  points: DuoPoint[];
  observed: [number, number];
  paired: number;
  displayed: [number | null, number | null];
  individually: [number | null, number | null];
  samples: number | null;
  peak: number;
  offset: number;
};

const DAY = 86_400_000;
const dayEpoch = (value: string | undefined) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value) : NaN;
const dayLabel = (epoch: number) => new Date(epoch).toISOString().slice(0, 10);
const nullableTotal = (items: number[]) => items.length ? items.reduce((a, b) => a + b, 0) : null;
const average = (items: number[]) => items.length ? items.reduce((a, b) => a + b, 0) / items.length : null;

function metricValue(row: Row, metric: DuoMetric): number | null {
  const value = row[metric];
  // A zero in sessions means the server found no completed workout on that date.
  // It can arise from an unrelated log, so do not mark it as an observed workout day.
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && (metric !== 'sessions' || value > 0) ? value : null;
}

export function compareDays(
  first: readonly Row[], second: readonly Row[], metric: DuoMetric, from?: string, to?: string, olderWindow = 0,
): DuoSummary {
  const begin = dayEpoch(from);
  const end = dayEpoch(to);
  const index = (rows: readonly Row[]) => new Map(rows.flatMap(row => {
    const day = dayEpoch(row.date);
    const value = metricValue(row, metric);
    return value !== null && Number.isFinite(day) && (!Number.isFinite(begin) || begin <= day) && (!Number.isFinite(end) || day <= end)
      ? [[row.date, value] as const] : [];
  }));
  const a = index(first);
  const b = index(second);
  const dates = [...new Set([...a.keys(), ...b.keys()])].sort();
  const values = dates.map(date => ({ date, values: [a.get(date) ?? null, b.get(date) ?? null] as DuoPoint['values'] }));
  const same = values.filter((point): point is {date: string; values: [number, number]} => point.values.every(value => value !== null));
  const individually: DuoSummary['individually'] = metric === 'sessions' ? [nullableTotal([...a.values()]), nullableTotal([...b.values()])] : [average([...a.values()]), average([...b.values()])];
  const displayed: DuoSummary['displayed'] = metric === 'sessions' ? individually : [average(same.map(point => point.values[0])), average(same.map(point => point.values[1]))];
  const firstDay = Number.isFinite(begin) ? begin : dayEpoch(dates[0]);
  const lastDay = Number.isFinite(end) ? end : dayEpoch(dates.at(-1));
  const samples = Number.isFinite(firstDay) && Number.isFinite(lastDay) && firstDay <= lastDay ? Math.round((lastDay - firstDay) / DAY) + 1 : null;
  const offset = Math.min(Math.max(0, Math.floor(olderWindow)), Math.max(0,Math.ceil((samples??0)/14)-1));
  const windowSize = Math.min(Math.max(0,(samples??0)-offset*14),14);
  const points: DuoPoint[] = Array.from({length: windowSize}, (_, i) => {
    const date = dayLabel(lastDay - (windowSize - 1 - i + offset * 14) * DAY);
    return { date, values: [a.get(date) ?? null, b.get(date) ?? null] };
  });
  const peak = values.reduce((highest, point) => Math.max(highest, point.values[0]??0, point.values[1]??0), 0);
  return { points, peak, observed: [a.size, b.size], paired: same.length, displayed, individually, samples, offset };
}

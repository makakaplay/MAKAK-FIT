import type { ReactNode } from 'react';
import { Nutrition } from './Nutrition';
import { BodyMeasurements, CycleDashboard, Sleep, Wellbeing } from './Records';
import { Calendar, Progress, Recovery } from './Analytics';
import './journals.css';

const headings: Record<string, string> = {
  nutrition: 'Питание', water: 'Питание', sleep: 'Сон', wellbeing: 'Самочувствие',
  body: 'Параметры тела', cycle: 'Цикл', recovery: 'Восстановление', calendar: 'Календарь', progress: 'Прогресс',
};

export function Journals({ page, navigate, date }: { page: string; navigate: (page: string) => void; date?: string }) {
  const [route, query] = page.split('?');
  const selected = date ?? new URLSearchParams(query).get('date') ?? undefined;
  const initialDate = selected && /^\d{4}-\d{2}-\d{2}$/.test(selected) ? selected : undefined;
  const key = route + ':' + (initialDate ?? '');
  let content: ReactNode;
  switch (route) {
    case 'nutrition':
    case 'water': content = <Nutrition key={key} initial={route === 'water' ? 'water' : 'diary'} initialDate={initialDate} />; break;
    case 'sleep': content = <Sleep key={key} initialDate={initialDate} />; break;
    case 'wellbeing': content = <Wellbeing key={key} initialDate={initialDate} />; break;
    case 'body': content = <BodyMeasurements key={key} initialDate={initialDate} />; break;
    case 'cycle': content = <CycleDashboard key={key} initialDate={initialDate} />; break;
    case 'recovery': content = <Recovery navigate={navigate} />; break;
    case 'calendar': content = <Calendar key={key} navigate={navigate} initialDate={initialDate} />; break;
    default: content = <Progress navigate={navigate} />;
  }
  return <div className="page-content stack">
    <header className="page-heading"><h1>{headings[route] ?? headings.progress}</h1></header>
    {content}
  </div>;
}

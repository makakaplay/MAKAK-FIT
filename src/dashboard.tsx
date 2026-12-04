import { useMemo, useState } from 'react';
import { dashboardPresets,presetOrder,type DashboardPreset } from './premium';
import { combinedSleep, formatMinutes, privateChart, type SleepEntry } from './journals/model';
import { sleepDays } from './journals/sleepPro';
import { Activity, ArrowRight, BarChart3, Calendar, ChevronRight, Droplets, Dumbbell, Footprints, Moon, Scale, Settings2, Sparkles, Utensils } from 'lucide-react';
import { art, DashboardOrder, DayLabel, type Profile, type Settings } from './profile';
import { putRecord, today, useCollection, type Row } from './store';
import type { HealthRecord } from './devices';

type Nutrient = Row & { date: string; kcal: number };
type Water = Row & { date: string; ml: number };
type Body = Row & { date: string; weight?: number };
type Wellness = Row & { date: string; energy?: number; mood?: number };
type Workout = Row & { date: string; data: { title: string; startedAt: number } };
type Planned = Row & { date: string; title: string };
type JournalSettings = Row & { hideCalories?: boolean; showCalories?: boolean; hideBodyCharts?: boolean };

const names = { workouts: 'Тренировки', sleep: 'Сон', nutrition: 'Питание', water: 'Вода', weight: 'Вес', wellbeing: 'Самочувствие', steps: 'Шаги' };
type CardKey = keyof typeof names;
const dashboardKeys = Object.keys(names) as CardKey[];
const fmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const shortDay = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' });
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });
function dateLabel(date: string) { return shortDate.format(new Date(date + 'T12:00:00')); }
function number(value: number) { return fmt.format(value); }
function sleepLength(minutes: number) { return formatMinutes(minutes); }

function recentDays(count: number) {
  const days = [];
  const previous = new Date();
  for (let i = 0; i < count; i++) {
    days.unshift({ key: today(previous), label: shortDay.format(previous) });
    previous.setDate(previous.getDate() - 1);
  }
  return days;
}

function dailySteps(rows: HealthRecord[], date: string) {
  const byOrigin = new Map<string, HealthRecord[]>();
  for (const row of rows) {
    if (row.key !== 'steps' || row.unit !== 'count' || !Number.isFinite(row.value) || row.value < 0 ||
        !Number.isFinite(Date.parse(row.start)) || !Number.isFinite(Date.parse(row.end)) ||
        Date.parse(row.end) < Date.parse(row.start) || Date.parse(row.end) > Date.now() ||
        today(new Date(row.start)) !== date) continue;
    const origin = row.source + ':' + (row.origin ?? '');
    const records = byOrigin.get(origin) ?? [];
    records.push(row);
    byOrigin.set(origin, records);
  }
  if (!byOrigin.size) return undefined;
  const totals = [...byOrigin.values()].map(records => {
    let count = 0;
    let end = '';
    for (const record of records.sort((a, b) => a.start.localeCompare(b.start) || b.value - a.value)) {
      if (record.start < end) continue;
      count += record.value;
      end = record.end;
    }
    return count;
  });
  return Math.max(...totals);
}

export function Dashboard({ profile, settings, navigate, active }: { profile: Profile; settings: Settings; navigate: (page: string) => void; active: boolean }) {
  const [customize, setCustomize] = useState(false);
  const [customizeError, setCustomizeError] = useState('');
  const nutrition = useCollection<Nutrient>('nutrition');
  const nutritionSettings = useCollection<JournalSettings>('journalSettings')[0];
  const water = useCollection<Water>('water');
  const sleep = useCollection<SleepEntry>('sleep');
  const body = useCollection<Body>('bodyMeasurements');
  const wellbeing = useCollection<Wellness>('wellbeing');
  const workouts = useCollection<Workout>('workouts');
  const plans = useCollection<Planned>('plannedWorkouts');
  const devices = useCollection<HealthRecord>('healthRecords');

  const date = today();
  const recent = recentDays(7);
  const workoutDays = useMemo(()=>{
    const counts=new Map<string,number>();
    for(const row of workouts)counts.set(row.date,(counts.get(row.date)??0)+1);
    return counts;
  },[workouts]);
  const week = recent.map(item => ({ ...item, amount: workoutDays.get(item.key) ?? 0 }));
  const totalWeek = week.reduce((count, item) => count + item.amount, 0);
  const maxAmount = Math.max(1, ...week.map(item => item.amount));
  const lastWorkout = useMemo(()=>workouts.reduce<Workout|undefined>((best,row)=>!best||row.data.startedAt>best.data.startedAt?row:best,undefined),[workouts]);
  const nextPlan = useMemo(()=>plans.reduce<Planned|undefined>((best,row)=>row.date>=date&&(!best||row.date<best.date)?row:best,undefined),[plans,date]);
  const allSleep = useMemo(() => combinedSleep(sleep,devices),[sleep,devices]);
  const lastSleep = useMemo(() => {
    const latest = allSleep.find(row=>row.kind==='night' && row.date<=date && Date.parse(row.end)<=Date.now());
    if(!latest)return undefined;
    const day = sleepDays(allSleep,latest.date,1,Date.now())[0];
    return day.night===undefined?undefined:{date:day.date,minutes:day.night};
  },[allSleep,date]);
  const weight = useMemo(()=>body.reduce<Body|undefined>((best,row)=>row.weight!==undefined&&(!best||row.date>best.date)?row:best,undefined)?.weight,[body]);
  const dayFoods = nutrition.filter(row => row.date === date);
  const dayWaters = water.filter(row => row.date === date);
  const dayWellness = wellbeing.filter(row => row.date === date).at(-1);
  const steps = useMemo(()=>dailySteps(devices,date),[devices,date]);
  const minor = profile.age !== undefined && profile.age < 18;
  const displayCalories = profile.age !== undefined && !minor && nutritionSettings?.showCalories !== false && !nutritionSettings?.hideCalories;
  const showWeight = !privateChart(profile,nutritionSettings?.hideBodyCharts);
  const cards = {
    workouts: { icon: Dumbbell, tone: 'violet', value: totalWeek ? number(totalWeek) : '—', foot: totalWeek ? 'За последние 7 дней' : 'Запишите первую тренировку', page: 'workouts' },
    sleep: { icon: Moon, tone: 'indigo', value: lastSleep ? sleepLength(lastSleep.minutes) : '—', foot: lastSleep ? 'Последняя запись · ' + dateLabel(lastSleep.date) : 'Добавьте запись сна', page: 'sleep' },
    nutrition: { icon: Utensils, tone: 'peach', value: dayFoods.length && displayCalories ? number(dayFoods.reduce((total, row) => total + row.kcal, 0)) + ' ккал' : dayFoods.length ? String(dayFoods.length) : '—', foot: dayFoods.length ? 'Записей сегодня: ' + dayFoods.length : 'Дневник питания', page: 'nutrition' },
    water: { icon: Droplets, tone: 'blue', value: dayWaters.length ? number(dayWaters.reduce((total, row) => total + row.ml, 0)) + ' мл' : '—', foot: dayWaters.length ? 'Выпито сегодня' : 'Добавьте порцию воды', page: 'water' },
    weight: { icon: Scale, tone: 'green', value: showWeight && weight !== undefined ? number(weight * (profile.units === 'imperial' ? 2.2046226 : 1)) + (profile.units === 'imperial' ? ' фн' : ' кг') : '—', foot: showWeight && weight !== undefined ? 'Последний замер' : 'Дневник замеров', page: 'body' },
    wellbeing: { icon: Activity, tone: 'peach', value: dayWellness?.energy ? dayWellness.energy + '/5' : '—', foot: dayWellness?.energy ? 'Энергия сегодня' : 'Запишите самочувствие', page: 'wellbeing' },
    steps: { icon: Footprints, tone: 'green', value: steps !== undefined ? number(steps) : '—', foot: steps !== undefined ? 'Шаги из подключённого источника' : 'Подключите источник данных', page: 'devices' },
  };
  const saved = settings.dashboard?.filter((key): key is CardKey => dashboardKeys.includes(key as CardKey)) ?? [];
  const keys = [...new Set([...saved, ...dashboardKeys])];
  const hidden = settings.hidden ?? [];
  function applyPreset(key:DashboardPreset){
    setCustomizeError('');
    void putRecord('settings',{...settings,dashboard:presetOrder(key,dashboardKeys)}).catch(()=>setCustomizeError('Не удалось сохранить расположение карточек.'));
  }
  let hint = 'Запишите сон или самочувствие, чтобы увидеть персональную сводку восстановления.';
  if (dayWellness?.energy !== undefined && dayWellness.energy <= 2) {
    hint = 'Сегодня вы отметили низкую энергию. Перед нагрузкой оцените самочувствие и при необходимости выберите более лёгкую сессию.';
  } else if (lastSleep) {
    hint = 'Последняя запись сна — ' + sleepLength(lastSleep.minutes) + '. Оцените самочувствие перед тем, как выбрать нагрузку на сегодня.';
  } else if (lastWorkout) {
    hint = 'Последняя тренировка: «' + lastWorkout.data.title + '». Сравните её с другими тренировками в статистике, когда накопятся записи.';
  }

  const actions = [
    { icon: Droplets, label: 'Вода', page: 'water', tone: 'blue' },
    { icon: Utensils, label: 'Питание', page: 'nutrition', tone: 'peach' },
    { icon: Moon, label: 'Сон', page: 'sleep', tone: 'indigo' },
    { icon: Activity, label: 'Самочувствие', page: 'wellbeing', tone: 'green' },
  ];
  return <div className={'dashboard stack page-content persona-' + profile.interface+(settings.dashboardLayout==='wide'?' dash-wide':'')}>
    <div className="page-heading dash-heading">
      <div><p className="eyebrow"><Calendar size={14}/> <DayLabel/></p><h1>Привет, {profile.name}.</h1></div>
      <button className="avatar-link" onClick={() => navigate('profile')} aria-label="Открыть профиль"><img alt="" src={art(profile.avatar ?? profile.interface)}/></button>
    </div>
    <div className="hero-dashboard">
      <div className="hero-copy"><span className="eyebrow"><span className="signal"/> ТРЕНИРОВОЧНЫЙ ЗАЛ</span>
        <h2>{active ? 'Тренировка в процессе' : 'Время потренироваться'}</h2>
        <p>{active ? 'Продолжите с текущего подхода.' : 'Запишите подходы, вес и повторения в LIVE-режиме.'}</p>
        <button className="btn primary" onClick={() => navigate(active ? 'live' : 'workouts')}><Dumbbell size={19}/>{active ? 'Вернуться в LIVE' : 'Начать тренировку'}<ArrowRight size={17}/></button>
      </div>
      <div className="hero-right" aria-hidden="true"><div className="hero-grid-pattern"/><div className="orb"/><img src={art(profile.interface)} alt=""/><span className="hero-edition">MAKAK / SIGNATURE</span></div>
    </div>
    {settings.quickActions !== false && <section className="quick-actions" aria-label="Быстрые действия">{actions.map(action => <button type="button" className="quick-action" key={action.page} onClick={() => navigate(action.page)}><span className={'metric-icon ' + action.tone}><action.icon size={19}/></span><span>{action.label}</span></button>)}</section>}
    <div className="row between section-heading"><h2>Сегодня</h2><button className="btn subtle" aria-expanded={customize} onClick={() => setCustomize(!customize)}><Settings2 size={17}/> Карточки</button></div>
    {customize && <section className="panel stack dashboard-presets"><h3>Расположение карточек</h3><div className="pill-list">{Object.entries(dashboardPresets).map(([key,preset])=><button type="button" className="chip" key={key} onClick={()=>applyPreset(key as DashboardPreset)}>{preset.label}</button>)}</div><p className="muted">Готовый порядок не меняет скрытые показатели. Можно настроить каждую карточку ниже.</p></section>}
    {customize && <DashboardOrder keys={keys} hidden={hidden} names={names} onChange={patch => { setCustomizeError(''); void putRecord('settings', { ...settings, ...patch }).catch(() => setCustomizeError('Не удалось сохранить расположение карточек.')); }}/>}
    {customizeError && <p className="error" role="alert">{customizeError}</p>}
    <div className="dashboard-body">
    <div className="metric-grid">
      {keys.filter(key => !hidden.includes(key)).map(key => {
        const item = cards[key];
        return <button className="panel metric" data-metric={key} key={key} onClick={() => navigate(item.page)}><div className="row between"><span className={'metric-icon ' + item.tone}><item.icon size={19}/></span><ChevronRight size={17} className="muted"/></div><span className="metric-label">{names[key]}</span><strong>{item.value}</strong><span className="metric-foot">{item.foot}</span></button>;
      })}
    </div>
    <div className="insights-grid">
      <section className="panel stack">
        <div className="row between"><h2><BarChart3 size={19}/> Тренировки за неделю</h2><button className="icon-btn" onClick={() => navigate('progress')} aria-label="Открыть статистику"><ChevronRight size={20}/></button></div>
        <div className="week-summary"><strong>{totalWeek}</strong><span>тренировок<br/>за 7 дней</span></div>
        <div className="week-chart" aria-label="Количество тренировок за последние семь дней">{week.map(item => <button key={item.key} type="button" aria-current={item.key === date ? 'date' : undefined} aria-label={dateLabel(item.key) + ', тренировок: ' + item.amount} title={dateLabel(item.key) + ': ' + item.amount} onClick={() => navigate('calendar?date=' + encodeURIComponent(item.key))}><span className="week-bar-track"><span style={{ height: Math.max(5, item.amount / maxAmount * 100) + '%' }} className={item.amount ? 'has-activity' : 'no-activity'}/></span><small>{item.label}</small></button>)}</div>
        <p className="muted">{totalWeek ? 'Завершено за неделю: ' + totalWeek : 'За последние 7 дней нет завершённых тренировок.'}</p>
      </section>
      <div className="stack">
        <section className="panel stack recommendation"><h2><Sparkles size={20}/> Восстановление</h2><p>{hint}</p><div className="row"><button className="btn subtle align-start" onClick={() => navigate('recovery')}>Подробнее <ArrowRight size={16}/></button><button className="btn subtle" onClick={() => navigate('coach')}>Тренер MAKAK</button></div></section>
        <section className="panel stack">
          <h2><Calendar size={19}/> План</h2>
          {nextPlan ? <p>{dateLabel(nextPlan.date)} · {nextPlan.title}</p> : <p className="muted">Предстоящих тренировок в календаре нет.</p>}
          <button className="btn subtle align-start" onClick={() => navigate('calendar')}>Открыть календарь <ArrowRight size={16}/></button>
        </section>
      </div>
    </div>
    </div>
    {lastWorkout && <button className="panel shortcut" onClick={() => navigate('workouts')}><Dumbbell size={19}/> Последняя тренировка · {lastWorkout.data.title}<ChevronRight size={18}/></button>}
  </div>;
}

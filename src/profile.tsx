import { lazy, useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bell, Check, ChevronRight, Download, Fingerprint, FolderArchive, MonitorSmartphone, Shield, UserRound } from 'lucide-react';
import { setScheduledRemindersEnabled } from './reminders';
import { customPalette } from './design';
import { deleteAllRecords, patchRecord, putRecord, today, useCollection, writeRecords, type Row } from './store';

const Backup = lazy(() => import('./backup/Backup').then(module => ({ default: module.Backup })));
const Diagnostics = lazy(() => import('./Diagnostics').then(module => ({ default: module.Diagnostics })));

export const themes = ['Neon', 'AMOLED', 'Arctic', 'Rose', 'Ocean', 'Crimson', 'Forest', 'Gold', 'Graphite', 'Aurora', 'Copper', 'Custom'] as const;
export type Theme = typeof themes[number];
const colors: Record<Theme, [string, string, string]> = {
  Neon: ['#0B0D12', '#8B5CF6', '#22D3EE'], AMOLED: ['#000000', '#A78BFA', '#67E8F9'],
  Arctic: ['#EEF5FF', '#1D4ED8', '#0E7490'], Rose: ['#160D18', '#F472B6', '#C4B5FD'],
  Ocean: ['#07151E', '#2DD4BF', '#7DD3FC'], Crimson: ['#170D11', '#FB7185', '#FDA4AF'],
  Forest: ['#0A150F', '#4ADE80', '#6EE7B7'], Gold: ['#17130B', '#FBBF24', '#FDE68A'],
  Graphite: ['#14161A', '#CBD5E1', '#A5B4FC'], Aurora: ['#0C1820','#75E4C3','#A4B8FF'], Copper: ['#1D1512','#FFBB94','#F4D6A0'], Custom: ['#0B0D12', '#C4B5FD', '#67E8F9'],
};

export type Profile = Row & {
  name: string; interface: 'male' | 'female'; units: 'metric' | 'imperial';
  avatar?: 'male' | 'female' | 'emblem'; age?: number; height?: number; weight?: number;
  birthDate?: string; activity?: string; experience?: string; pause?: string; equipment?: string;
  healthNotes?: string; goals: string[]; customGoal?: string; frequency?: number; days?: string[];
  duration?: number; location?: string; previousRecords?: string;
};
export type Settings = Row & {
  theme: Theme; autoTheme?: boolean; customAccent?: string; glow?: number; animation?: boolean;
  dashboard?: string[]; hidden?: string[]; reminders?: boolean;
  compactLive?: boolean; haptics?: boolean; quickActions?: boolean; lockAfterBackground?: boolean; motionStyle?: 'smooth' | 'minimal';
  dashboardLayout?: 'standard'|'wide'; textSize?: 'normal'|'large'; highContrast?:boolean; lowEffects?:boolean; restSound?:'classic'|'soft'|'bright';
};
export const defaultSettings: Settings = { id: 'local', theme: 'Neon', animation: true, glow: 65 };
export function updateSettings(patch: Partial<Omit<Settings, 'id'>>) {
  return patchRecord<Settings>('settings', defaultSettings.id, patch, defaultSettings);
}
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const goalOptions = [
  'Набор мышечной массы', 'Развитие силы', 'Эстетичное тело', 'Выносливость',
  'Поддержание формы', 'Улучшение здоровья', 'Снижение стресса', 'Улучшение сна', 'Подготовка к нормативам',
];
const stepNames = ['Добро пожаловать', 'Выберите персонажа', 'Расскажите о себе', 'Ваши цели', 'План тренировок', 'Внешний вид', 'Подключение устройств'];

export function art(name: string) {
  return import.meta.env.BASE_URL + 'brand/' + name + '.webp';
}
export function useTheme(settings: Settings) {
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: light)');
    let timer:number|undefined;
    const root=document.documentElement;
    const apply = () => {
      const current = settings.autoTheme && media.matches ? 'Arctic' : settings.theme;
      const previous=root.dataset.theme;
      // Do not blend light and dark text/backgrounds: it can reduce contrast.
      const sameScheme=previous!==undefined&&(previous==='Arctic')===(current==='Arctic');
      window.clearTimeout(timer);
      if(previous!==current&&sameScheme&&settings.animation!==false&&!settings.lowEffects&&settings.motionStyle!=='minimal'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        root.dataset.themeChanging='true';
        timer=window.setTimeout(()=>delete root.dataset.themeChanging,280);
      }else delete root.dataset.themeChanging;
      root.dataset.theme=current;
      root.dataset.motion = settings.animation === false || settings.lowEffects ? 'off' : 'on';
      root.dataset.textSize=settings.textSize??'normal';
      root.dataset.contrast=settings.highContrast?'high':'normal';
      root.dataset.effects=settings.lowEffects?'low':'full';
      root.dataset.dashboardLayout=settings.dashboardLayout??'standard';
      root.dataset.motionStyle = settings.motionStyle ?? 'smooth';
      if (current === 'Custom') {
        const palette = customPalette(settings.customAccent ?? '#C4B5FD');
        document.documentElement.style.setProperty('--accent', palette.accent);
        document.documentElement.style.setProperty('--on-accent', palette.foreground);
      } else {
        document.documentElement.style.removeProperty('--accent');
        document.documentElement.style.removeProperty('--on-accent');
      }
      const glow = Number.isFinite(settings.glow) ? Math.min(100, Math.max(0, settings.glow!)) : 65;
      document.documentElement.style.setProperty('--glow-level', String(settings.lowEffects?0:glow / 100));
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors[current]?.[0] ?? colors.Neon[0]);
    };
    apply();
    media.addEventListener('change', apply);
    return () => {media.removeEventListener('change', apply);window.clearTimeout(timer);delete root.dataset.themeChanging;};
  }, [settings.animation, settings.autoTheme, settings.customAccent, settings.glow, settings.theme,settings.motionStyle,settings.lowEffects,settings.textSize,settings.highContrast,settings.dashboardLayout]);
}

type UpdateProfile = (patch: Partial<Profile>) => void;
function NumberField({ name, label, value, min, max, step = 1, set }: {
  name: keyof Profile; label: string; value?: number; min: number; max: number;
  step?: number; set: UpdateProfile;
}) {
  return <label className="field">{label}
    <input type="number" value={value ?? ''} min={min} max={max} step={step} onChange={event => {
      set({ [name]: event.currentTarget.value === '' ? undefined : event.currentTarget.valueAsNumber });
    }} />
  </label>;
}
function Details({ profile, set, required }: { profile: Profile; set: UpdateProfile; required?: boolean }) {
  return <div className="form-grid">
    <label className="field">Имя или псевдоним<input required={required} maxLength={60} value={profile.name} onChange={e => set({ name: e.target.value })} autoComplete="nickname" /></label>
    <NumberField name="age" label="Возраст" min={13} max={120} value={profile.age} set={set}/>
    <NumberField name="height" label="Рост, см" min={80} max={300} step={0.1} value={profile.height} set={set}/>
    <NumberField name="weight" label="Текущий вес, кг" min={20} max={750} step={0.1} value={profile.weight} set={set}/>
    <label className="field">Повседневная активность<select value={profile.activity ?? ''} onChange={e => set({ activity: e.target.value })}><option value="">Не выбрана</option><option>Низкая</option><option>Умеренная</option><option>Высокая</option></select></label>
    <label className="field">Опыт тренировок<select value={profile.experience ?? ''} onChange={e => set({ experience: e.target.value })}><option value="">Не выбран</option><option>Начинаю</option><option>Тренируюсь регулярно</option><option>Опытный уровень</option></select></label>
    <label className="field">Последний перерыв<input value={profile.pause ?? ''} placeholder="Например, 2 месяца" maxLength={80} onChange={e => set({ pause: e.target.value })} /></label>
    <label className="field">Доступное оборудование<input value={profile.equipment ?? ''} placeholder="Например, гантели, коврик" maxLength={140} onChange={e => set({ equipment: e.target.value })} /></label>
    <label className="field span-all">Ограничения по здоровью <span className="muted">необязательно</span><textarea rows={2} maxLength={500} value={profile.healthNotes ?? ''} onChange={e => set({ healthNotes: e.target.value })}/></label>
  </div>;
}
function Goals({ profile, set }: { profile: Profile; set: UpdateProfile }) {
  const values = profile.goals ?? [];
  return <div className="stack">
    <div className="pill-list">{goalOptions.map(goal => <button key={goal} className={'chip' + (values.includes(goal) ? ' selected' : '')} type="button" aria-pressed={values.includes(goal)} onClick={() => set({ goals: values.includes(goal) ? values.filter(x => x !== goal) : [...values, goal] })}>{goal}</button>)}</div>
    <label className="field">Своя цель<input value={profile.customGoal ?? ''} maxLength={140} onChange={e => set({ customGoal: e.target.value })}/></label>
  </div>;
}
function TrainingPreferences({ profile, set }: { profile: Profile; set: UpdateProfile }) {
  const days = profile.days ?? [];
  return <div className="form-grid">
    <NumberField name="frequency" label="Тренировок в неделю" min={1} max={14} value={profile.frequency} set={set}/>
    <NumberField name="duration" label="Продолжительность, мин" min={5} max={300} value={profile.duration} set={set}/>
    <div className="field span-all">Предпочитаемые дни<div className="pill-list">{weekdays.map(day => <button key={day} type="button" className={'chip' + (days.includes(day) ? ' selected' : '')} aria-pressed={days.includes(day)} onClick={() => set({ days: days.includes(day) ? days.filter(x => x !== day) : [...days, day] })}>{day}</button>)}</div></div>
    <label className="field span-all">Где тренируетесь<select value={profile.location ?? ''} onChange={e => set({ location: e.target.value })}><option value="">Не выбрано</option><option>В зале</option><option>Дома</option><option>Дома и в зале</option></select></label>
    <label className="field span-all">Прошлые силовые рекорды<textarea rows={2} value={profile.previousRecords ?? ''} maxLength={500} onChange={e => set({ previousRecords: e.target.value })} /></label>
  </div>;
}
function FormatPreferences({ profile, set }: { profile: Profile; set: UpdateProfile }) {
  return <div className="form-grid">
    <label className="field">Единицы измерения<select value={profile.units} onChange={e => set({ units: e.target.value as Profile['units'] })}><option value="metric">Килограммы, сантиметры</option><option value="imperial">Фунты, дюймы</option></select></label>
    <label className="field">Аватар<select value={profile.avatar ?? profile.interface} onChange={e => set({ avatar: e.target.value as Profile['avatar'] })}><option value="male">Макак · фиолетовый</option><option value="female">Макака · розовая</option><option value="emblem">Эмблема</option></select></label>
  </div>;
}

export function ThemeOptions({ settings, change, extended = false }: { settings: Settings; change: (patch: Partial<Settings>) => void; extended?: boolean }) {
  return <div className="stack">
    <div className="theme-grid">{themes.map(theme => <button key={theme} type="button" className={'theme-option' + (settings.theme === theme ? ' selected' : '')} aria-pressed={settings.theme === theme} onClick={() => change({ theme, autoTheme: false })}>
      <span className="theme-swatch" style={{ background: colors[theme][0] }}><i style={{ background: theme === 'Custom' ? customPalette(settings.customAccent ?? colors.Custom[1]).accent : colors[theme][1] }}/><i style={{ background: colors[theme][2] }}/>{settings.theme === theme && <span className="theme-tick"><Check size={14}/></span>}</span><span>{theme}</span>
    </button>)}</div>
    {extended && <div className="form-grid">
      <label className="check"><input type="checkbox" checked={!!settings.autoTheme} onChange={e => change({ autoTheme: e.target.checked })}/> Светлая тема по настройке системы</label>
      <label className="check"><input type="checkbox" checked={settings.animation !== false} onChange={e => change({ animation: e.target.checked })}/> Анимации</label>
      <label className="field">Динамика интерфейса<select disabled={settings.animation===false} value={settings.motionStyle??'smooth'} onChange={e=>change({motionStyle:e.target.value==='minimal'?'minimal':'smooth'})}><option value="smooth">Плавная</option><option value="minimal">Минимальная</option></select><span className="muted">Системное ограничение движения имеет приоритет.</span></label>
      <label className="field">Интенсивность свечения<input type="range" min="0" max="100" value={settings.glow ?? 65} onChange={e => change({ glow: e.target.valueAsNumber })}/></label>
      <label className="field">Пользовательский акцент<input aria-label="Пользовательский акцент" type="color" value={settings.customAccent ?? '#C4B5FD'} onChange={e => change({ customAccent: e.target.value, theme: 'Custom', autoTheme: false })}/><span className="muted">Слишком тёмный акцент автоматически осветляется для читаемости.</span></label>
      <label className="check"><input type="checkbox" checked={settings.quickActions !== false} onChange={e => change({ quickActions: e.target.checked })}/> Быстрые действия на главной</label>
      <label className="check"><input type="checkbox" checked={!!settings.compactLive} onChange={e => change({ compactLive: e.target.checked })}/> Компактный LIVE-интерфейс</label>
      <label className="field">Компоновка главной<select value={settings.dashboardLayout??'standard'} onChange={e=>change({dashboardLayout:e.target.value==='wide'?'wide':'standard'})}><option value="standard">Стандартная</option><option value="wide">Панель для большого экрана</option></select></label>
      <label className="field">Размер текста<select value={settings.textSize??'normal'} onChange={e=>change({textSize:e.target.value==='large'?'large':'normal'})}><option value="normal">Обычный</option><option value="large">Увеличенный</option></select></label>
      <label className="check"><input type="checkbox" checked={!!settings.highContrast} onChange={e=>change({highContrast:e.target.checked})}/> Повышенный контраст</label>
      <label className="check"><input type="checkbox" checked={!!settings.lowEffects} onChange={e=>change({lowEffects:e.target.checked})}/> Экономный визуальный режим <span className="muted">(без свечения и анимаций)</span></label>
      <label className="field">Сигнал отдыха<select value={settings.restSound??'classic'} onChange={e=>change({restSound:e.target.value==='soft'?'soft':e.target.value==='bright'?'bright':'classic'})}><option value="classic">Классический</option><option value="soft">Мягкий</option><option value="bright">Высокий</option></select><small className="muted">Если звук включён в LIVE-тренировке.</small></label>
      <label className="check"><input type="checkbox" checked={!!settings.haptics} onChange={e => change({ haptics: e.target.checked })}/> Вибрация при отметке подхода <span className="muted">(если поддерживается устройством)</span></label>
    </div>}
  </div>;
}

export function Onboarding({ complete }: { complete: (page?: string) => void }) {
  const [step, setStep] = useState(0);
  const [restore, setRestore] = useState(false);
  const [profile, setProfile] = useState<Profile>({ id: 'local', name: '', interface: 'male', goals: [], units: 'metric' });
  const [settings, setSettings] = useState(defaultSettings);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const update: UpdateProfile = patch => setProfile(previous => ({ ...previous, ...patch }));
  useTheme(settings);

  async function finish(devices = false) {
    if (saving) return;
    if (!profile.name.trim()) { setStep(2); return; }
    setSaving(true);
    try {
      const records: { collection: string; row: Row }[] = [
        { collection: 'profile', row: { ...profile, name: profile.name.trim() } as Profile },
        { collection: 'settings', row: settings },
      ];
      if (profile.weight || profile.height) {
        const measurement = { id: 'onboarding', date: today(), weight: profile.weight, height: profile.height };
        records.push({ collection: 'bodyMeasurements', row: measurement });
      }
      await writeRecords(records);
      complete(devices ? 'devices' : 'home');
    } catch { setProblem('Профиль пока не сохранён. Повторите попытку.'); }
    finally { setSaving(false); }
  }
  if (restore) return <div className="onboard-shell"><div className="onboard-card panel stack"><button className="btn back" onClick={() => setRestore(false)}><ArrowLeft size={17}/> Назад</button><Backup onRestored={() => complete('home')}/></div></div>;

  if (step === 0) return <main className="welcome">
    <header className="welcome-header"><Brand/><button className="btn subtle" onClick={() => setRestore(true)}><FolderArchive size={17}/> Восстановить данные</button></header>
    <div className="welcome-grid">
      <div className="welcome-copy">
        <p className="eyebrow"><span className="signal"/> FITNESS &amp; RECOVERY</p>
        <h1>Ваша форма.<br/><em>Ваш ритм.</em></h1>
        <p>Планируйте тренировки, ведите дневник питания и сна, следите за восстановлением.</p>
        <div className="row welcome-actions"><button className="btn primary" onClick={() => setStep(1)}>Начать <ArrowRight size={19}/></button><button className="btn subtle mobile-restore" onClick={() => setRestore(true)}><FolderArchive size={17}/> Восстановить данные</button></div>
        <div className="welcome-privacy"><Shield size={16}/> Данные хранятся на вашем устройстве</div>
      </div>
      <div className="welcome-art" aria-hidden="true"><div className="orb"/><img className="art-male" src={art('male')} alt=""/><img className="art-female" src={art('female')} alt=""/></div>
    </div>
  </main>;

  return <main className="onboard-shell">
    <div className="onboard-card panel">
      <div className="row between"><Brand/><span className="muted step-count">Шаг {step} из 6</span></div>
      <div className="step-track" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <span className={index < step ? 'done' : ''} key={index}/>)}</div>
      <form className="stack" onSubmit={event => { event.preventDefault(); if (step < 6) setStep(step + 1); else void finish(); }}>
        <h1>{stepNames[step]}</h1>
        {step === 1 && <div className="avatar-grid">{(['male', 'female'] as const).map(type => <button type="button" key={type} className={'avatar-choice' + (profile.interface === type ? ' selected' : '')} aria-pressed={profile.interface === type} onClick={() => update({ interface: type, avatar: type })}>
          <img src={art(type)} alt=""/><span>{type === 'male' ? 'Мужской' : 'Женский'}{profile.interface === type && <Check size={17}/>}</span></button>)}</div>}
        {step === 2 && <Details profile={profile} set={update} required/>}
        {step === 3 && <Goals profile={profile} set={update}/>}
        {step === 4 && <TrainingPreferences profile={profile} set={update}/>}
        {step === 5 && <><ThemeOptions settings={settings} change={patch => setSettings(previous => ({ ...previous, ...patch }))}/><FormatPreferences profile={profile} set={update}/><label className="check"><input type="checkbox" checked={!!settings.reminders} onChange={e => setSettings(previous => ({ ...previous, reminders: e.target.checked }))}/> Включить напоминания</label></>}
        {step === 6 && <div className="integration-callout"><MonitorSmartphone size={30}/><div><h2>Источники данных о здоровье</h2><p className="muted">Доступность Apple Health и Health Connect зависит от платформы. Настроить источники можно в любое время.</p></div></div>}
        {problem && <p role="alert" className="error">{problem}</p>}
        <div className="row between onboarding-actions">
          <button type="button" className="btn" onClick={() => setStep(step - 1)} disabled={saving}><ArrowLeft size={17}/> Назад</button>
          <div className="row">
            {step === 6 && <button className="btn" type="button" onClick={() => void finish(true)} disabled={saving}>Настроить устройства</button>}
            <button type="submit" className="btn primary" disabled={saving}>{step === 6 ? 'Открыть приложение' : 'Далее'} <ArrowRight size={17}/></button>
          </div>
        </div>
      </form>
    </div>
  </main>;
}

export function Brand() {
  return <div className="brand"><img alt="" src={art('emblem')} /><span>MAKAK <strong>FIT</strong></span></div>;
}

export function ProfilePage({ profile, settings, page, navigate }: {
  profile: Profile; settings: Settings; page: string; navigate: (page: string) => void;
}) {
  const [draft, setDraft] = useState(profile);
  const [message, setMessage] = useState('');
  const [remove, setRemove] = useState(false);
  const [pin, setPin] = useState('');
  const [pinActive, setPinActive] = useState(() => localStorage.getItem('makak-pin') !== null);
  const [pinBusy,setPinBusy]=useState(false);
  const live=useCollection('activeWorkout').length>0;
  const update: UpdateProfile = patch => { setMessage(''); setDraft(previous => ({ ...previous, ...patch })); };
  const change = (patch: Partial<Settings>) => {
    void updateSettings(patch).then(async () => {
      if (patch.reminders !== undefined) await setScheduledRemindersEnabled(patch.reminders);
    }).catch(() => setMessage('Не удалось применить настройки.'));
  };
  if (page === 'settings') return <div className="stack page-content">
    <div className="page-heading"><p className="eyebrow">ПРОФИЛЬ</p><h1>Настройки</h1></div>
    <section className="panel stack"><h2>Внешний вид</h2><ThemeOptions settings={settings} change={change} extended/></section>
    <section className="panel stack">
      <h2><Bell size={20}/> Напоминания</h2>
      <label className="check"><input type="checkbox" checked={!!settings.reminders} onChange={e => change({ reminders: e.target.checked })}/> Напоминания и сигнал отдыха</label>
      <button className="btn align-start" onClick={() => navigate('reminders')}>Расписание <ChevronRight size={17}/></button>
    </section>
    <section className="panel stack">
      <h2><Fingerprint size={20}/> Блокировка PIN-кодом</h2>
      <p className="muted">Блокирует экран приложения на этом устройстве. Степень защиты локальных файлов зависит от настроек устройства.</p>
      {pinActive ? <form className="row" onSubmit={async e=>{
        e.preventDefault();if(pinBusy)return;
        if(Date.now()<Number(sessionStorage.getItem('makak-pin-retry')||0)){setMessage('Слишком много попыток. Повторите позже.');return}
        setPinBusy(true);
        try{
          const digest=JSON.parse(localStorage.getItem('makak-pin')??'null') as {salt:number[];value:string}|null;
          if(!digest||await hashPin(pin,new Uint8Array(digest.salt))!==digest.value){
            const attempts=Number(sessionStorage.getItem('makak-pin-failures')||0)+1;
            sessionStorage.setItem('makak-pin-failures',String(attempts>=5?0:attempts));
            if(attempts>=5)sessionStorage.setItem('makak-pin-retry',String(Date.now()+30000));
            setMessage('Неверный PIN-код.');return;
          }
          localStorage.removeItem('makak-pin');sessionStorage.removeItem('makak-pin-retry');sessionStorage.removeItem('makak-pin-failures');
          setPinActive(false);setMessage('PIN-код отключён.');
        }catch{setMessage('Не удалось проверить PIN-код.')}
        finally{setPin('');setPinBusy(false)}
      }}><label className="field">Текущий PIN<input type="password" inputMode="numeric" pattern="[0-9]{4,12}" required value={pin} onChange={e=>setPin(e.target.value)} autoComplete="current-password" disabled={pinBusy}/></label><button className="btn" disabled={pinBusy} type="submit">Убрать PIN-код</button></form> : <form className="row" onSubmit={async e => {
        e.preventDefault();
        try {
          const salt = crypto.getRandomValues(new Uint8Array(16));
          localStorage.setItem('makak-pin', JSON.stringify({ salt: Array.from(salt), value: await hashPin(pin, salt) }));
          setPin(''); setPinActive(true); setMessage('PIN-код установлен.');
        } catch { setMessage('Не удалось установить PIN-код.'); }
      }}>
        <label className="field">PIN, 4–12 цифр<input type="password" inputMode="numeric" pattern="[0-9]{4,12}" required value={pin} onChange={e => setPin(e.target.value)} autoComplete="new-password"/></label>
        <button className="btn" type="submit">Установить</button>
      </form>}
      {pinActive && <><label className="check"><input type="checkbox" checked={!!settings.lockAfterBackground} onChange={e=>change({lockAfterBackground:e.target.checked})}/> Блокировать экран после 5 минут в фоне (кроме активной тренировки)</label><button className="btn align-start" type="button" disabled={live} onClick={()=>window.dispatchEvent(new Event('makak-lock-now'))}>Заблокировать сейчас</button>{live&&<small className="muted">Завершите активную тренировку для ручной блокировки.</small>}</>}
      <p className="muted">PIN — защита интерфейса, не шифрование базы. Для хранения резервных копий используйте пароль архива и системную блокировку устройства.</p>
      {message && <p role="status">{message}</p>}
    </section>
    <section className="panel stack">
      <h2><Shield size={20}/> Локальные данные</h2>
      <button className="btn align-start" onClick={() => navigate('backup')}><Download size={18}/> Резервные копии и перенос</button>
      <label className="check"><input type="checkbox" checked={remove} onChange={e => setRemove(e.target.checked)}/> Подтверждаю удаление профиля и всех записей с этого устройства</label><small className="muted">Отдельно сохранённые архивы и снимки в общей папке не удаляются.</small>
      <button className="btn danger align-start" disabled={!remove} onClick={() => void setScheduledRemindersEnabled(false).then(deleteAllRecords).then(() => { localStorage.removeItem('makak-pin'); localStorage.removeItem('makak-last-transfer'); navigate('home'); }).catch(() => undefined)}>Удалить все данные</button>
    </section>
    <Diagnostics/>
  </div>;
  return <div className="stack page-content">
    <div className="page-heading"><p className="eyebrow">ЛИЧНОЕ</p><h1>Профиль</h1></div>
    <section className="panel profile-banner"><img src={art(profile.avatar ?? profile.interface)} alt=""/><div><h2>{profile.name}</h2><p className="muted">{(profile.goals ?? [])[0] || 'Персональный профиль'}</p></div></section>
    <div className="grid profile-shortcuts">
      <button className="panel shortcut" onClick={() => navigate('settings')}><UserRound size={20}/> Настройки <ChevronRight size={17}/></button>
      <button className="panel shortcut" onClick={() => navigate('devices')}><MonitorSmartphone size={20}/> Устройства <ChevronRight size={17}/></button>
      <button className="panel shortcut" onClick={() => navigate('backup')}><FolderArchive size={20}/> Резервные копии <ChevronRight size={17}/></button>
    </div>
    <form className="panel stack" onSubmit={event => {
      event.preventDefault();
      if (!draft.name.trim()) { setMessage('Введите имя.'); return; }
      void putRecord('profile', { ...draft, name: draft.name.trim() }).then(() => setMessage('Изменения сохранены.')).catch(() => setMessage('Изменения пока не сохранены.'));
    }}>
      <h2>Редактирование профиля</h2>
      <label className="field">Интерфейс<select value={draft.interface} onChange={e => update({ interface: e.target.value as Profile['interface'] })}><option value="male">Мужской</option><option value="female">Женский</option></select></label>
      <Details profile={draft} set={update} required/>
      <FormatPreferences profile={draft} set={update}/>
      <h3>Цели</h3><Goals profile={draft} set={update}/>
      <h3>Тренировочные параметры</h3><TrainingPreferences profile={draft} set={update}/>
      <div className="row"><button className="btn primary" type="submit">Сохранить профиль</button>{message && <span role="status">{message}</span>}</div>
    </form>
  </div>;
}

export async function hashPin(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const hash = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 210000 }, key, 256);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function DashboardOrder({ keys, hidden, names, onChange }: { keys: string[]; hidden: string[]; names: Record<string, string>; onChange: (patch: Partial<Settings>) => void }) {
  return <div className="panel stack dashboard-order"><h2>Карточки главной</h2>{keys.map((key, index) => <div key={key} className="row between">
    <label className="check"><input type="checkbox" checked={!hidden.includes(key)} onChange={e => onChange({ hidden: e.target.checked ? hidden.filter(k => key !== k) : [...hidden, key] })}/>{names[key]}</label>
    <div className="row">
      <button className="icon-btn" type="button" aria-label={'Поднять: ' + names[key]} disabled={index === 0} onClick={() => { const copy = [...keys]; [copy[index - 1], copy[index]] = [copy[index], copy[index - 1]]; onChange({ dashboard: copy }); }}><ArrowUp size={17}/></button>
      <button className="icon-btn" type="button" aria-label={'Опустить: ' + names[key]} disabled={index === keys.length - 1} onClick={() => { const copy = [...keys]; [copy[index + 1], copy[index]] = [copy[index], copy[index + 1]]; onChange({ dashboard: copy }); }}><ArrowDown size={17}/></button>
    </div>
  </div>)}</div>;
}

export function DayLabel() {
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
}

export function useProfile() { return useCollection<Profile>('profile')[0]; }
export function useSettings() { return useCollection<Settings>('settings')[0] ?? defaultSettings; }

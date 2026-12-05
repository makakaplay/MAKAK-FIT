import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { Activity, Archive, BarChart3, Bell, CalendarDays, ChevronRight, CircleHelp, Dumbbell, HeartPulse, House, LockKeyhole, Menu, Moon, Scale, Smartphone, UserRound, Utensils, X } from 'lucide-react';
import '@fontsource-variable/manrope';
import './style.css';
import { Dashboard } from './dashboard';
import { art, Brand, defaultSettings, hashPin, Onboarding, ProfilePage, useProfile, useSettings, useTheme } from './profile';
import { retryStore, useCollection, useStoreError, useStoreReady, type Row } from './store';
import { Reminders, useNativeRestNotification } from './reminders';
import { RouteBoundary } from './RouteBoundary';
import { useRouteMotion } from './uiMotion';
import { APP_VERSION } from './version';
import { classicInterface } from './cloud/visibility';
const CloudApp = lazy(() => import('./cloud/CloudApp').then(module => ({ default: module.CloudApp })));

const Workouts = lazy(() => import('./workouts/Workouts').then(module => ({ default: module.Workouts })));
const Journals = lazy(() => import('./journals/Journals').then(module => ({ default: module.Journals })));
const Backup = lazy(() => import('./backup/Backup').then(module => ({ default: module.Backup })));
const Devices = lazy(() => import('./devices').then(module => ({ default: module.Devices })));
const Coach = lazy(() => import('./workouts/Coach').then(module => ({ default: module.Coach })));

const primary = [
  { page: 'home', title: 'Главная', icon: House }, { page: 'workouts', title: 'Тренировки', icon: Dumbbell },
  { page: 'nutrition', title: 'Питание', icon: Utensils }, { page: 'sleep', title: 'Сон', icon: Moon },
  { page: 'profile', title: 'Профиль', icon: UserRound },
];
const secondary = [
  { page: 'coach', title: 'Тренер MAKAK', icon: Activity },
  { page: 'progress', title: 'Прогресс', icon: BarChart3 }, { page: 'recovery', title: 'Восстановление', icon: HeartPulse },
  { page: 'body', title: 'Замеры тела', icon: Scale }, { page: 'wellbeing', title: 'Самочувствие', icon: Activity },
  { page: 'calendar', title: 'Календарь', icon: CalendarDays }, { page: 'devices', title: 'Устройства', icon: Smartphone },
  { page: 'backup', title: 'Резервные копии', icon: Archive }, { page: 'reminders', title: 'Напоминания', icon: Bell },
];
const workoutPages = new Set(['workouts', 'live', 'library', 'programs', 'records', 'strength', 'training-exchange']);
const journalPages = new Set(['nutrition', 'water', 'sleep', 'wellbeing', 'recovery', 'body', 'progress', 'calendar', 'cycle']);
const storageAvailable = () => navigator.storage?.persist?.().catch(() => undefined);
function route() { return location.hash.slice(1) || 'home'; }
function navigation(next: string) { location.hash = next; }

function useRefresh() {
  const [pending, setPending] = useState<ServiceWorker | null>(null);
  const [activeUpdate, setActiveUpdate] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD || Capacitor.isNativePlatform() || !('serviceWorker' in navigator)) return;
    let active = true;
    let controller = navigator.serviceWorker.controller;
    const onControllerChange = () => {
      const next = navigator.serviceWorker.controller;
      if (controller && next && next !== controller) { setPending(null); setActiveUpdate(true); }
      controller = next;
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' }).then(registration => {
      if (!active) return;
      if (registration.waiting && navigator.serviceWorker.controller) setPending(registration.waiting);
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller && active) setPending(worker);
        });
      });
    }).catch(() => undefined);
    return () => { active = false; navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange); };
  }, []);
  if (activeUpdate) return () => location.reload();
  return pending ? () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    pending.postMessage('activate-update');
  } : null;
}

function Lock({ unlock }: { unlock: () => void }) {
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function check(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const blockedUntil = Number(sessionStorage.getItem('makak-pin-retry') || 0);
    if (Date.now() < blockedUntil) { setMessage('Повторите через '+Math.ceil((blockedUntil-Date.now())/1000)+' сек.'); return; }
    setBusy(true);
    try {
      const digest = JSON.parse(localStorage.getItem('makak-pin') ?? 'null') as { salt: number[]; value: string } | null;
      if (!digest || await hashPin(pin, new Uint8Array(digest.salt)) === digest.value) {
        sessionStorage.removeItem('makak-pin-retry');sessionStorage.removeItem('makak-pin-failures');unlock();
      } else {
        const failures = Number(sessionStorage.getItem('makak-pin-failures') || 0)+1;
        sessionStorage.setItem('makak-pin-failures',String(failures));
        if(failures>=5){sessionStorage.setItem('makak-pin-retry',String(Date.now()+30000));sessionStorage.setItem('makak-pin-failures','0');setMessage('Слишком много попыток. Повторите через 30 сек.');}
        else setMessage('PIN-код не совпадает.');
      }    
    } catch { setMessage('Проверку PIN-кода не удалось выполнить.'); }
    finally { setBusy(false); setPin(''); }
  }
  return <main className="onboard-shell"><form className="panel stack onboard-card" onSubmit={check}><Brand/><h1><LockKeyhole/> Разблокировка</h1><label className="field">PIN-код<input autoFocus autoComplete="current-password" type="password" inputMode="numeric" pattern="[0-9]{4,12}" required value={pin} onChange={event => setPin(event.target.value)} /></label>{message && <p role="alert">{message}</p>}<button className="btn primary align-start" disabled={busy}>Разблокировать</button></form></main>;
}
function Loading() { return <div className="panel empty" role="status">Загрузка раздела…</div>; }

function App() {
  const [url, setUrl] = useState(route);
  const [menu, setMenu] = useState(false);
  const surface=useRef<HTMLDivElement>(null);
  const menuToggle=useRef<HTMLButtonElement>(null);
  const menuClose=useRef<HTMLButtonElement>(null);
  const [mobile,setMobile]=useState(()=>matchMedia('(max-width:760px)').matches);
  const [locked, setLocked] = useState(() => localStorage.getItem('makak-pin') !== null);
  const profile = useProfile();
  const settings = useSettings();
  const ready = useStoreReady();
  const error = useStoreError();
  const live = useCollection<Row & { data: { title: string; rest?: { endsAt?: number } } }>('activeWorkout')[0];
  const applyUpdate = useRefresh();
  useNativeRestNotification(live?.data.rest?.endsAt, !!settings.reminders, ready);
  const [page, query] = url.split('?');
  const date = new URLSearchParams(query).get('date') ?? undefined;
  useTheme(profile ? settings : defaultSettings);
  useRouteMotion(surface,url,settings.animation!==false&&!settings.lowEffects,settings.motionStyle==='minimal',ready&&!!profile&&!locked);
  useEffect(()=>{
    const media=matchMedia('(max-width:760px)');
    const changed=()=>{setMobile(media.matches);if(!media.matches)setMenu(false);};
    media.addEventListener('change',changed);
    return ()=>media.removeEventListener('change',changed);
  },[]);
  useEffect(()=>{
    if(!mobile||!menu)return;
    menuClose.current?.focus({preventScroll:true});
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();setMenu(false);menuToggle.current?.focus({preventScroll:true});}
    };
    document.addEventListener('keydown',onKey);
    return ()=>document.removeEventListener('keydown',onKey);
  },[mobile,menu]);

  useEffect(() => {
    const changed = () => { setUrl(route()); setMenu(false); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const hasActiveWorkout=!!live;
  useEffect(() => {
    let hiddenAt = document.visibilityState === 'hidden' ? Date.now() : 0;
    const lock = () => { if (!hasActiveWorkout && localStorage.getItem('makak-pin')) { setMenu(false); setLocked(true); } };
    const visibility = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else {
        if (settings.lockAfterBackground && hiddenAt && Date.now() - hiddenAt >= 300000) lock();
        hiddenAt = 0;
      }
    };
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('makak-lock-now',lock);
    return () => {document.removeEventListener('visibilitychange',visibility);window.removeEventListener('makak-lock-now',lock);};
  }, [hasActiveWorkout, settings.lockAfterBackground]);
  function navigate(next: string) { setMenu(false); navigation(next); }
  if (!ready) return <main className="onboard-shell"><section className="panel stack onboard-card"><Brand/>{error ? <><p role="alert">{error}</p><button className="btn" onClick={() => void retryStore()}>Повторить</button></> : <Loading/>}</section></main>;
  if (locked && profile) return <Lock unlock={() => setLocked(false)}/>;
  if (!profile) return <Suspense fallback={<Loading/>}><Onboarding complete={next => { void storageAvailable(); navigate(next ?? 'home'); }}/></Suspense>;

  const marked = (key: string) => key === page || (key === 'workouts' && workoutPages.has(page)) || (key === 'nutrition' && page === 'water') || (key === 'profile' && page === 'settings');
  const nav = (item: typeof primary[number]) => <a key={item.page} href={'#' + item.page} className={'nav-link' + (marked(item.page) ? ' current' : '')} aria-current={marked(item.page) ? 'page' : undefined} onClick={() => setMenu(false)}><item.icon size={20}/><span>{item.title}</span></a>;
  return <div className={'app-shell' + (live && page !== 'live' ? ' has-live' : '')}>
    <a className="skip-link" href="#app-content" onClick={event => { event.preventDefault(); document.getElementById('app-content')?.focus(); }}>К содержанию</a>
    <aside id="app-sidebar" className={'sidebar' + (menu ? ' open' : '')} inert={mobile&&!menu} aria-hidden={mobile&&!menu?true:undefined} aria-label="Разделы приложения">
      <div className="side-top"><a href="#home" aria-label="MAKAK FIT, главная" onClick={() => setMenu(false)}><Brand/></a><button type="button" ref={menuClose} className="icon-btn menu-close" aria-label="Закрыть меню" onClick={() => {setMenu(false);menuToggle.current?.focus({preventScroll:true});}}><X size={21}/></button></div>
      <nav aria-label="Основное меню" className="side-nav">{primary.map(nav)}</nav>
      <nav aria-label="Другие разделы" className="side-nav secondary"><p className="eyebrow">ДНЕВНИК И ДАННЫЕ</p>{secondary.map(nav)}</nav>
      {!classicInterface&&!Capacitor.isNativePlatform()&&<a href="./#home" className="nav-link">Облачная аналитика</a>}
      <div className="side-footer"><span className="signal"/> Хранение на устройстве <span className="app-version">v{APP_VERSION}</span></div>
    </aside>
    <button className={'menu-overlay'+(menu?' open':'')} tabIndex={-1} aria-hidden={!menu} aria-label="Закрыть боковое меню" onClick={() => {setMenu(false);menuToggle.current?.focus({preventScroll:true});}}/>
    <div className="workspace">
      <header className="topbar"><div className="top-brand"><button type="button" ref={menuToggle} className="icon-btn menu-toggle" aria-label="Открыть меню" aria-controls="app-sidebar" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu size={23}/></button><a href="#home"><Brand/></a></div>
        <span className="app-kicker">FITNESS <span>&amp;</span> RECOVERY <span className="app-version">v{APP_VERSION}</span></span>
        <div className="row top-actions"><button className="icon-btn" aria-label="Напоминания" onClick={() => navigate('reminders')}><Bell size={20}/></button><button className="top-avatar" aria-label="Профиль" onClick={() => navigate('profile')}><img src={art(profile.avatar ?? profile.interface)} alt=""/></button></div>
      </header>
      <main id="app-content" tabIndex={-1} className="app-content">
        {error && <div className="panel row between" role="alert">{error}<button className="btn" onClick={() => void retryStore()}>Повторить</button></div>}
        {applyUpdate && <div className="panel row between"><span>Доступно обновление MAKAK FIT</span><button className="btn" disabled={!!live} onClick={applyUpdate}>Обновить</button></div>}
        <div ref={surface} className="route-surface" key={workoutPages.has(page) ? 'workouts' : journalPages.has(page) ? 'journals' : page}><RouteBoundary resetKey={url} home={()=>navigate('home')}><Suspense fallback={<Loading/>}>
          {page === 'home' ? <Dashboard profile={profile} settings={settings} navigate={navigate} active={!!live}/>
            : workoutPages.has(page) ? <Workouts page={page} navigate={navigate} planId={new URLSearchParams(query).get('plan') ?? undefined}/>
            : journalPages.has(page) ? <Journals key={date ?? page} page={page} navigate={navigate} date={date}/>
            : page === 'backup' ? <div className="page-content stack"><header className="page-heading"><p className="eyebrow">ЛОКАЛЬНЫЕ ДАННЫЕ</p><h1>Резервные копии</h1></header><Backup/></div>
            : page === 'coach' ? <Coach navigate={navigate}/>
            : page === 'devices' ? <Devices/>
            : page === 'reminders' ? <Reminders key={query ?? ''} enabled={!!settings.reminders} sleepPreset={new URLSearchParams(query).get('kind') === 'sleep'} />
            : page === 'profile' || page === 'settings' ? <ProfilePage key={page + profile.id} page={page} profile={profile} settings={settings} navigate={navigate}/>
            : <section className="panel stack"><h1><CircleHelp size={24}/> Раздел не найден</h1><button className="btn align-start" onClick={() => navigate('home')}>На главную</button></section>}
        </Suspense></RouteBoundary></div>
      </main>
    </div>
    {live && page !== 'live' && <button className="live-return" onClick={() => navigate('live')}><span className="signal"/><strong>LIVE</strong><span>{live.data.title}</span><ChevronRight size={18}/></button>}
    <nav className="bottom-nav" aria-label="Быстрая навигация">{primary.map(nav)}</nav>
  </div>;
}

const root = document.getElementById('root');
function CloudEntry() {
  const applyUpdate = useRefresh();
  return <Suspense fallback={<Loading/>}><CloudApp applyUpdate={applyUpdate}/></Suspense>;
}
const cloudQuery=new URLSearchParams(location.search);
const localRequested=cloudQuery.get('local')==='1'&&!cloudQuery.has('authorize');
if (root) createRoot(root).render(classicInterface || Capacitor.isNativePlatform() || localRequested ? <App/> : <CloudEntry/>);

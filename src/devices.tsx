import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { WearableCsvImport } from './WearableCsvImport';
import { sourceOverview } from './wearableCsv';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Activity, ChevronRight, Download, Heart, Link, RefreshCw, Smartphone, Unlink } from 'lucide-react';
import { deleteRecord, exportRecords, importRecords, today, useCollection, writeRecords, type Row } from './store';
import { appleXmlHealth, csvHealth, jsonHealth, normalizeHealth, reviewHealth, type HealthSample } from './healthImport';

export type HealthRecord = Row & {
  source: string; key: string; recordId: string; start: string; end: string;
  value: number; unit: string; origin?: string; importedAt: string;
};
type NativeSample = HealthSample;
type State = { status: 'available' | 'upgrade' | 'unavailable'; categories?: string[]; allowed?: string[] };
type DeviceConnection = Row & { lastSync?: string; categories?: string[] };
type NativeHealth = {
  status(): Promise<State>;
  authorize(options: { categories: string[] }): Promise<State>;
  read(options: { categories: string[]; start: string; end: string }): Promise<{ records: NativeSample[] }>;
  disconnect(): Promise<void>;
};
const bridge = registerPlugin<NativeHealth>('MakakHealth');
const categoryNames: Record<string, string> = {
  steps: 'Шаги', distance: 'Расстояние', heartRate: 'Пульс', restingHeartRate: 'Пульс в покое',
  hrv: 'Вариабельность пульса', sleep: 'Сон', sleepStage: 'Фазы сна', weight: 'Вес',
  workout: 'Тренировки', energy: 'Активная энергия', spo2: 'Насыщение кислородом',
};
const providers = [
  { id: 'apple', name: 'Apple Health', description: 'Шаги, тренировки, сон и другие данные из приложения «Здоровье».', icon: Heart },
  { id: 'watch', name: 'Apple Watch', description: 'Часы передают данные через Apple Health на iPhone.', icon: Activity },
  { id: 'android', name: 'Health Connect', description: 'Разрешите чтение нужных категорий в настройках Android.', icon: Heart },
  { id: 'xiaomi', name: 'Mi Fitness', description: 'Передача через Apple Health или Health Connect зависит от версии Mi Fitness и устройства.', icon: Smartphone },
  { id: 'huawei', name: 'Huawei Health', description: 'Прямой доступ HMS не настроен. Доступен импорт показателей, преобразованных в совместимый CSV или JSON.', icon: Smartphone },
  { id: 'scales', name: 'Умные весы', description: 'Вес через Apple Health / Health Connect при поддержке производителем или совместимый CSV / JSON. Прямого подключения по Bluetooth нет.', icon: Activity },
];
const platform = Capacitor.getPlatform();
const nativeId = platform === 'ios' ? 'apple' : platform === 'android' ? 'android' : '';
const dayFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

export function Devices() {
  const health = useCollection<HealthRecord>('healthRecords');
  const connections = useCollection<DeviceConnection>('deviceConnections');
  const [state, setState] = useState<State | null>(null);
  const [categories, setCategories] = useState<string[]>(['steps', 'sleep', 'workout']);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const operationGuard=useRef(false);
  const overview=useMemo(()=>sourceOverview(health),[health]);
  const [file, setFile] = useState<File | null>(null);
  const [response, setResponse] = useState<ReturnType<typeof reviewHealth> & { skipped: number } | null>(null);
  const [fileSource, setFileSource] = useState('file');
  const [filePeriod, setFilePeriod] = useState(30);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [limit, setLimit] = useState(100);
  const [purgeSource, setPurgeSource] = useState('all');
  const [expanded, setExpanded] = useState<string>();
  const [period, setPeriod] = useState(30);
  const [filter, setFilter] = useState('all');
  const [purge, setPurge] = useState(false);
  useEffect(() => {
    if (!nativeId) return;
    let active = true;
    const refresh = () => void bridge.status().then(value => { if(active)setState(value); }).catch(() => { if(active)setState({status:'unavailable'}); });
    const resume = () => { if(document.visibilityState === 'visible') refresh(); };
    refresh();
    document.addEventListener('visibilitychange',resume);
    return () => {active=false;document.removeEventListener('visibilitychange',resume);};
  }, []);
  const available = !!nativeId && state?.status === 'available';
  const selected = categories.filter(key => state?.categories?.includes(key));
  const readable = nativeId==='android'&&state?.allowed ? selected.filter(key=>state.allowed!.includes(key)):selected;
  const sources = [...new Set(health.map(row=>row.source))].sort();
  const sourceNames:Record<string,string> = {apple:'Apple Health',android:'Health Connect',file:'CSV / JSON', 'apple-export':'Apple Health XML','mi-file':'Mi Fitness · файл','huawei-file':'Huawei Health · файл','scale-file':'Весы · файл'};
  const sorted = health.filter(row => (filter === 'all' || filter === row.key) && (sourceFilter==='all'||sourceFilter===row.source)).sort((a, b) => b.start.localeCompare(a.start));
  const latest = (key:string)=>health.filter(r=>r.key===key).sort((a,b)=>b.start.localeCompare(a.start))[0];
  const weight = latest('weight');
  const targets=health.filter(row=>purgeSource==='all'||row.source===purgeSource);
  const fileKeys=categories.filter(key=>Object.hasOwn(categoryNames,key));
  const perform = (operation: () => Promise<void>) => {
    if (operationGuard.current) return;
    operationGuard.current=true;
    setStatus('');
    setBusy(true);
    void operation().catch((reason: unknown) => setStatus(reason instanceof Error ? reason.message : 'Операцию выполнить не удалось.')).finally(() => {operationGuard.current=false;setBusy(false)});
  };
  const sync = () => perform(async () => {
    const start = new Date();
    start.setDate(start.getDate() - period);
    if(!readable.length)throw Error('Нет выбранных доступных категорий. Запросите разрешения.');
    const result = await bridge.read({ categories: readable, start: start.toISOString(), end: new Date().toISOString() });
    const valid:HealthRecord[] = [];
    let invalid=0;
    for(const row of result.records){try{valid.push(normalizeHealth(nativeId,row))}catch{invalid++}}
    const snapshot=await exportRecords();
    const review=reviewHealth((snapshot.healthRecords??[]) as HealthRecord[],valid);
    const connection:DeviceConnection={id:nativeId,lastSync:new Date().toISOString(),categories:readable};
    await importRecords({healthRecords:JSON.parse(JSON.stringify(review.rows)),deviceConnections:[connection]},'update',snapshot);
    setStatus('Новых: '+review.rows.length+' · повторов: '+review.duplicates+' · конфликтов ID: '+review.conflicts+' · некорректных: '+invalid+'. '+(!valid.length?'Проверьте разрешения и наличие данных в источнике.':''));
  });
  const previewFile = (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    perform(async () => {
      setResponse(null);
      const name=file.name.toLowerCase(), xml=name.endsWith('.xml');
      if(file.size > (xml?20:5)*1024*1024)throw new Error(xml?'XML до 20 МБ. Большой экспорт преобразуйте в CSV.':'CSV / JSON до 5 МБ.');
      const text=await file.text();
      const from=new Date();from.setDate(from.getDate()-filePeriod);
      const result=xml?await appleXmlHealth(text,from.toISOString(),new Date().toISOString(),fileKeys):
        {records:name.endsWith('.json')?jsonHealth(text,fileSource):csvHealth(text,fileSource),skipped:0};
      if(!result.records.length)throw new Error('Нет подходящих записей. Проверьте формат, период и категории.');
      const current=((await exportRecords()).healthRecords??[]) as HealthRecord[];
      setResponse({...reviewHealth(current,result.records),skipped:result.skipped});
    });
  };
  return <div className="page-content stack">
    <header className="page-heading"><p className="eyebrow">ИСТОЧНИКИ ДАННЫХ</p><h1>Устройства</h1></header>
    {status && <p className="panel" role="status">{status}</p>}
    <section className="panel stack"><h2>Центр синхронизации</h2><p>{health.length} записей · {sources.length} источников.</p>
      {sources.map(source=><div className="row between" key={source}><span>{sourceNames[source]??source}</span><strong>{health.filter(row=>row.source===source).length}</strong></div>)}
      <p className="muted">Последняя синхронизация означает завершение запроса, не наличие всех разрешений. Автоматический фоновый обмен не включён.</p>
      <details><summary>Диагностика источников ({overview.length})</summary><div className="stack">{overview.map(g=><div className="journey-inset stack" key={JSON.stringify([g.source,g.origin])}><strong>{sourceNames[g.source]??g.source}{g.origin?' · '+g.origin:''}</strong><p>{g.count} записей · {g.keys.size} категорий</p><small className="muted">Последний интервал: {g.last.slice(0,10)} (UTC)</small><small className="muted">{[...g.keys].map(k=>categoryNames[k]??k).join(', ')}</small></div>)}</div></details>
    </section>
    <div className="stack">{providers.map(provider => {
      const connected = connections.find(row => row.id === provider.id);
      const isNative = provider.id === nativeId;
      return <section className="panel stack" key={provider.id}>
        <button type="button" className="device-heading row between" aria-expanded={expanded === provider.id} onClick={() => setExpanded(expanded === provider.id ? undefined : provider.id)}>
          <span className="row"><span className="metric-icon violet"><provider.icon size={20}/></span><strong>{provider.name}</strong></span>
          <span className="row muted">{isNative && available ? connected?.lastSync ? 'Синхронизирован' : 'Доступен' : isNative && state?.status === 'upgrade' ? 'Требуется обновление' : 'Подробнее'} <ChevronRight size={17}/></span>
        </button>
        {expanded === provider.id && <>
          <p className="muted">{provider.description}</p>
          {provider.id==='watch'&&<p>На iPhone проверьте, что тренировки и сон часов появляются в Apple Health, затем откройте Apple Health выше и запросите нужные категории. На web доступен экспорт XML.</p>}
          {provider.id==='xiaomi'&&<p>На iPhone: Mi Fitness → Профиль → Сторонние данные → Здоровье, выберите категории. На Android проверьте наличие поддерживаемого системного обмена в вашей версии. Если передачи нет, используйте CSV.</p>}
          {provider.id==='huawei'&&<p>Huawei Health Kit требует регистрации разработчика, одобрения доступа к нужным данным и разрешения пользователя. Прямой HMS-доступ в этой сборке не включён. Для CSV доступен мастер сопоставления ниже.</p>}
          {provider.id==='android'&&<p className="muted">Без дополнительного разрешения истории Health Connect ограничивает чтение старых данных. Эта сборка не запрашивает фоновый доступ.</p>}
          {['watch','xiaomi','huawei','scales'].includes(provider.id)&&<button type="button" className="btn align-start" onClick={()=>{setFileSource(provider.id==='xiaomi'?'mi-file':provider.id==='huawei'?'huawei-file':provider.id==='scales'?'scale-file':'file');setResponse(null);document.getElementById('health-import')?.scrollIntoView({block:'start'});}}>Перейти к импорту файла</button>}
          {isNative && available ? <>
            <div className="pill-list">{state.categories?.map(key => <label className="check chip" key={key}><input type="checkbox" checked={categories.includes(key)} onChange={e => setCategories(e.target.checked ? [...categories, key] : categories.filter(item => item !== key))}/>{categoryNames[key] ?? key}</label>)}</div>
            {state.allowed && <p className="muted">Разрешённые категории: {state.allowed.map(key => categoryNames[key] ?? key).join(', ') || 'нет'}.</p>}
            {connected?.lastSync && <p className="muted">Импортировано: {health.filter(row => row.source === provider.id).length} · {dayFormat.format(new Date(connected.lastSync))}</p>}
            <div className="row">
              <button className="btn" disabled={busy || !selected.length} onClick={() => perform(async () => { const result = await bridge.authorize({ categories: selected }); setState(result); if (result.allowed?.length) setStatus('Доступ разрешён для выбранных в системе категорий.'); else setStatus('Запрос обработан. Доступные записи можно проверить синхронизацией.'); })}><Link size={16}/> Запросить доступ</button>
              <label className="field">Период<select value={period} onChange={e => setPeriod(Number(e.target.value))}><option value={7}>7 дней</option><option value={30}>30 дней</option></select></label>
              <button className="btn primary" disabled={busy || !readable.length} onClick={sync}><RefreshCw size={17}/> Синхронизировать</button>
              <button className="btn" disabled={busy} onClick={() => perform(async () => { await bridge.disconnect(); await deleteRecord('deviceConnections', provider.id); setState(await bridge.status()); setStatus(provider.id === 'apple' ? 'Управляйте доступом в настройках «Здоровья».' : 'Управляйте доступом в открывшихся настройках Android.'); })}><Unlink size={16}/> Управлять доступом</button>
            </div>
          </> : <p className="muted">{isNative && state?.status === 'upgrade' ? 'Обновите Health Connect в настройках Android.' : provider.id === 'apple' || provider.id === 'android' ? 'На этой платформе доступен ручной дневник и импорт CSV.' : 'Проверьте доступность передачи данных в приложении вашего устройства.'}</p>}
        </>}
      </section>;
    })}</div>
    <section className="panel stack" id="health-import">
      <h2><Download size={20}/> Импорт показателей</h2>
      <p className="muted">CSV (запятые или точки с запятой), JSON по схеме MAKAK FIT либо Apple Health export.xml. Фирменные файлы Huawei / Mi Fitness / весов нужно предварительно привести к шаблону; простая смена источника их не преобразует. Архив ZIP Apple распакуйте на устройстве. Файлы обрабатываются локально.</p>
      <div className="row"><a className="btn" href={import.meta.env.BASE_URL+'health-format.csv'} download>Шаблон CSV</a><a className="btn" href={import.meta.env.BASE_URL+'health-format.json'} download>Шаблон JSON</a></div>
      <form className="stack" onSubmit={previewFile}>
        <label className="field">Источник для CSV / JSON<select disabled={busy} value={fileSource} onChange={e=>{setFileSource(e.target.value);setResponse(null);}}><option value="file">Универсальный</option><option value="mi-file">Mi Fitness (преобразованный)</option><option value="huawei-file">Huawei Health (преобразованный)</option><option value="scale-file">Умные весы (преобразованный)</option></select></label>
        <label className="field">Файл показателей<input disabled={busy} type="file" accept=".csv,.json,.xml,text/csv,application/json,application/xml,text/xml" onChange={e => { setFile(e.target.files?.[0] ?? null); setResponse(null); }}/></label>
        {file?.name.toLowerCase().endsWith('.xml')&&<><label className="field">Период XML<select disabled={busy} value={filePeriod} onChange={e=>{setFilePeriod(Number(e.target.value));setResponse(null);}}>{[7,30,90,365].map(n=><option key={n} value={n}>{n} дней</option>)}</select></label>
          <div className="pill-list">{Object.keys(categoryNames).filter(k=>!['workout','sleepStage'].includes(k)).map(key=><label key={key} className="check chip"><input type="checkbox" disabled={busy} checked={categories.includes(key)} onChange={e=>{setCategories(old=>e.target.checked?[...new Set([...old,key])]:old.filter(k=>k!==key));setResponse(null);}}/>{categoryNames[key]}</label>)}</div></>}
        <button className="btn align-start" type="submit" disabled={!file || busy}>Проверить файл</button>
      </form>
      {response&&<div className="stack journey-inset">
        <p>Новых: {response.rows.length} · повторов: {response.duplicates} · конфликтов ID: {response.conflicts} · пропущено: {response.skipped}</p>
        <p className="muted">Существующие записи не заменяются. Совпадения из разных источников не объединяются автоматически.</p>
        {Object.entries(response.rows.reduce<Record<string,number>>((map,row)=>({...map,[row.key]:(map[row.key]??0)+1}),{})).map(([key,count])=><div className="row between" key={key}><span>{categoryNames[key]}</span><strong>{count}</strong></div>)}
        <button className="btn primary align-start" disabled={busy||!response.rows.length} onClick={()=>perform(async()=>{
          const snapshot=await exportRecords();
          const fresh=reviewHealth((snapshot.healthRecords??[]) as HealthRecord[],response.rows);
          if(fresh.rows.length)await importRecords({healthRecords:JSON.parse(JSON.stringify(fresh.rows))},'update',snapshot);
          setResponse(null);setStatus('Сохранено новых записей: '+fresh.rows.length+'.');
        })}>Сохранить записи</button>
      </div>}
    </section>
    <WearableCsvImport/>
    <section className="panel stack"><h2>Весы и замеры</h2>
      <p className="muted">Записи веса с устройств остаются в источнике и не изменяют вручную внесённые замеры. Их можно просмотреть по категории «Вес».</p>
      {weight&&<p>Последняя запись веса · {dayFormat.format(new Date(weight.start))} · {sourceNames[weight.source]??weight.source}.</p>}
      <button className="btn align-start" onClick={()=>{setFilter('weight');setSourceFilter('all');setLimit(100);document.getElementById('health-history')?.scrollIntoView({block:'start'});}}>История измерений весов</button>
    </section>
    <section className="panel stack" id="health-history">
      <h2>Импортированные показатели</h2>
      {!sorted.length && <p className="empty">В выбранной категории пока нет записей.</p>}
      {health.length > 0 && <>
        <label className="field align-start">Категория<select value={filter} onChange={event => {setFilter(event.target.value);setLimit(100);}}><option value="all">Все категории</option>{Object.entries(categoryNames).map(([key, title]) => <option value={key} key={key}>{title}</option>)}</select></label>
        <label className="field">Источник<select value={sourceFilter} onChange={e=>{setSourceFilter(e.target.value);setLimit(100);}}><option value="all">Все источники</option>{sources.map(s=><option key={s} value={s}>{sourceNames[s]??s}</option>)}</select></label>
        <div className="device-list stack">{sorted.slice(0,limit).map(row => <div className="list-item row between" key={row.id}><div><strong>{categoryNames[row.key]??row.key} · {row.value.toLocaleString('ru',{maximumFractionDigits:2})} {row.unit}</strong><p className="muted">{today(new Date(row.start))} · {sourceNames[row.source]??row.source}{row.origin?' · '+row.origin:''}</p></div></div>)}</div>
        {sorted.length>limit&&<button className="btn" onClick={()=>setLimit(n=>n+100)}>Показать ещё · {limit} из {sorted.length}</button>}
        <label className="field">Удалить данные<select disabled={busy} value={purgeSource} onChange={e=>{setPurgeSource(e.target.value);setPurge(false);}}><option value="all">Все источники</option>{sources.map(s=><option key={s} value={s}>{sourceNames[s]??s}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={purge} onChange={event => setPurge(event.target.checked)}/> Подтверждаю удаление {targets.length} импортированных записей</label>
        <button className="btn danger align-start" disabled={!purge||busy||!targets.length} onClick={()=>perform(async()=>{await writeRecords([],targets.map(row=>({collection:'healthRecords',id:row.id})));setPurge(false);setStatus('Импортированные показатели удалены.');})}>Удалить показатели</button>
      </>}
    </section>
  </div>;
}

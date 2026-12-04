import { useEffect, useState, type FormEvent } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Activity, ChevronRight, Download, Heart, Link, RefreshCw, Smartphone, Unlink } from 'lucide-react';
import { deleteRecord, today, useCollection, writeRecords, type Row } from './store';

export type HealthRecord = Row & {
  source: string; key: string; recordId: string; start: string; end: string;
  value: number; unit: string; origin?: string; importedAt: string;
};
type NativeSample = Omit<HealthRecord, 'id' | 'source' | 'importedAt'>;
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
const allowedUnits: Record<string, string> = {
  steps: 'count', distance: 'm', heartRate: 'bpm', restingHeartRate: 'bpm', hrv: 'ms',
  sleep: 'min', sleepStage: 'stage', weight: 'kg', workout: 'min', energy: 'kcal', spo2: '%',
};
const providers = [
  { id: 'apple', name: 'Apple Health', description: 'Шаги, тренировки, сон и другие данные из приложения «Здоровье».', icon: Heart },
  { id: 'watch', name: 'Apple Watch', description: 'Часы передают данные через Apple Health на iPhone.', icon: Activity },
  { id: 'android', name: 'Health Connect', description: 'Разрешите чтение нужных категорий в настройках Android.', icon: Heart },
  { id: 'xiaomi', name: 'Mi Fitness', description: 'Передача через Apple Health или Health Connect зависит от версии Mi Fitness и устройства.', icon: Smartphone },
  { id: 'huawei', name: 'Huawei Health', description: 'Для прямого доступа HMS требуется регистрация и одобрение AppGallery Connect. Доступен импорт совместимого файла.', icon: Smartphone },
];
const platform = Capacitor.getPlatform();
const nativeId = platform === 'ios' ? 'apple' : platform === 'android' ? 'android' : '';
const dayFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

function iso(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(input)) throw new Error('Время должно быть в формате ISO 8601.');
  const result = new Date(input);
  if (!Number.isFinite(result.valueOf())) throw new Error('Некорректное время записи.');
  return result.toISOString();
}

function normalized(source: string, row: NativeSample): HealthRecord {
  const start = iso(row.start);
  const end = iso(row.end);
  if (!Object.hasOwn(categoryNames, row.key) || allowedUnits[row.key] !== row.unit ||
      row.recordId.trim().length === 0 || !Number.isFinite(row.value) || row.value < 0 || end < start || row.recordId.length > 110) {
    throw new Error('Некорректные данные записи здоровья.');
  }
  return { ...row, id: source + ':' + row.key + ':' + row.recordId, source, start, end, importedAt: new Date().toISOString() };
}

function fileRecords(text: string): HealthRecord[] {
  const parts = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  if (parts.shift()?.trim() !== 'id,category,start,end,value,unit,origin') throw new Error('Неверные заголовки CSV.');
  if (parts.length > 20000) throw new Error('Ограничение: 20 000 строк за импорт.');
  return parts.filter(line => line.trim()).map(line => {
    const fields = line.split(',').map(field => field.trim());
    if (fields.length !== 7 || !fields[4] || fields[6].length > 120) throw new Error('Строка не соответствует формату CSV.');
    const [recordId, key, start, end, value, unit, origin] = fields;
    return normalized('file', { recordId, key, start, end, value: Number(value), unit, origin });
  });
}

export function Devices() {
  const health = useCollection<HealthRecord>('healthRecords');
  const connections = useCollection<DeviceConnection>('deviceConnections');
  const [state, setState] = useState<State | null>(null);
  const [categories, setCategories] = useState<string[]>(['steps', 'sleep', 'workout']);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [response, setResponse] = useState<HealthRecord[] | null>(null);
  const [expanded, setExpanded] = useState<string>();
  const [period, setPeriod] = useState(30);
  const [filter, setFilter] = useState('all');
  const [purge, setPurge] = useState(false);
  useEffect(() => {
    if (!nativeId) return;
    void bridge.status().then(setState).catch(() => setState({ status: 'unavailable' }));
  }, []);
  const available = !!nativeId && state?.status === 'available';
  const selected = categories.filter(key => state?.categories?.includes(key));
  const sorted = health.filter(row => filter === 'all' || filter === row.key).sort((a, b) => b.start.localeCompare(a.start));
  const newRows = (incoming: HealthRecord[]) => [...new Map(incoming.map(row => [row.id, row])).values()].filter(row => !health.some(x => x.id === row.id));
  const perform = (operation: () => Promise<void>) => {
    setStatus('');
    setBusy(true);
    void operation().catch((reason: unknown) => setStatus(reason instanceof Error ? reason.message : 'Операцию выполнить не удалось.')).finally(() => setBusy(false));
  };
  const sync = () => perform(async () => {
    const start = new Date();
    start.setDate(start.getDate() - period);
    const result = await bridge.read({ categories: selected, start: start.toISOString(), end: new Date().toISOString() });
    const incoming = newRows(result.records.map(row => normalized(nativeId, row)));
    await writeRecords([
      ...incoming.map(row => ({ collection: 'healthRecords', row })),
      { collection: 'deviceConnections', row: { id: nativeId, lastSync: new Date().toISOString(), categories: selected } as DeviceConnection },
    ]);
    setStatus(incoming.length ? 'Новых записей: ' + incoming.length : 'За выбранный период новых записей нет. Проверьте разрешения и наличие данных в источнике.');
  });
  const previewFile = (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    perform(async () => {
      if (file.size > 2 * 1024 * 1024) throw new Error('Размер файла превышает 2 МБ.');
      const parsed = fileRecords(await file.text());
      if (!parsed.length) throw new Error('В файле нет записей.');
      setResponse(newRows(parsed));
    });
  };
  return <div className="page-content stack">
    <header className="page-heading"><p className="eyebrow">ИСТОЧНИКИ ДАННЫХ</p><h1>Устройства</h1></header>
    {status && <p className="panel" role="status">{status}</p>}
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
          {isNative && available ? <>
            <div className="pill-list">{state.categories?.map(key => <label className="check chip" key={key}><input type="checkbox" checked={categories.includes(key)} onChange={e => setCategories(e.target.checked ? [...categories, key] : categories.filter(item => item !== key))}/>{categoryNames[key] ?? key}</label>)}</div>
            {state.allowed && <p className="muted">Разрешённые категории: {state.allowed.map(key => categoryNames[key] ?? key).join(', ') || 'нет'}.</p>}
            {connected?.lastSync && <p className="muted">Импортировано: {health.filter(row => row.source === provider.id).length} · {dayFormat.format(new Date(connected.lastSync))}</p>}
            <div className="row">
              <button className="btn" disabled={busy || !selected.length} onClick={() => perform(async () => { const result = await bridge.authorize({ categories: selected }); setState(result); if (result.allowed?.length) setStatus('Доступ разрешён для выбранных в системе категорий.'); else setStatus('Запрос обработан. Доступные записи можно проверить синхронизацией.'); })}><Link size={16}/> Запросить доступ</button>
              <label className="field">Период<select value={period} onChange={e => setPeriod(Number(e.target.value))}><option value={7}>7 дней</option><option value={30}>30 дней</option></select></label>
              <button className="btn primary" disabled={busy || !selected.length} onClick={sync}><RefreshCw size={17}/> Синхронизировать</button>
              <button className="btn" disabled={busy} onClick={() => perform(async () => { await bridge.disconnect(); await deleteRecord('deviceConnections', provider.id); setState(await bridge.status()); setStatus(provider.id === 'apple' ? 'Управляйте доступом в настройках «Здоровья».' : 'Управляйте доступом в открывшихся настройках Android.'); })}><Unlink size={16}/> Управлять доступом</button>
            </div>
          </> : <p className="muted">{isNative && state?.status === 'upgrade' ? 'Обновите Health Connect в настройках Android.' : provider.id === 'apple' || provider.id === 'android' ? 'На этой платформе доступен ручной дневник и импорт CSV.' : 'Проверьте доступность передачи данных в приложении вашего устройства.'}</p>}
        </>}
      </section>;
    })}</div>
    <section className="panel stack">
      <h2><Download size={20}/> Импорт CSV</h2>
      <p className="muted">Поддерживается CSV в UTF-8 по шаблону ниже. Источники с другими форматами требуют предварительного преобразования.</p>
      <a className="btn align-start" href={import.meta.env.BASE_URL + 'health-format.csv'} download>Скачать шаблон</a>
      <form className="row" onSubmit={previewFile}><label className="field">Файл показателей<input type="file" accept=".csv,text/csv" onChange={e => { setFile(e.target.files?.[0] ?? null); setResponse(null); }}/></label><button className="btn" type="submit" disabled={!file || busy}>Проверить файл</button></form>
      {response && <div className="row"><p>Новые записи: {response.length}</p><button className="btn primary" disabled={busy || !response.length} onClick={() => perform(async () => { await writeRecords(response.map(row => ({ collection: 'healthRecords', row }))); setResponse(null); setStatus('Мониторинг обновлён.'); })}>Сохранить записи</button></div>}
    </section>
    <section className="panel stack">
      <h2>Импортированные показатели</h2>
      {!sorted.length && <p className="empty">В выбранной категории пока нет записей.</p>}
      {health.length > 0 && <>
        <label className="field align-start">Категория<select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Все категории</option>{Object.entries(categoryNames).map(([key, title]) => <option value={key} key={key}>{title}</option>)}</select></label>
        <div className="device-list stack">{sorted.slice(0, 100).map(row => <div className="list-item row between" key={row.id}><div><strong>{categoryNames[row.key]} · {row.value} {row.unit}</strong><p className="muted">{today(new Date(row.start))} · {row.origin || providers.find(x => x.id === row.source)?.name || 'CSV'}</p></div></div>)}</div>
        {sorted.length > 100 && <p className="muted">Показано 100 последних записей. Все данные доступны в резервной копии.</p>}
        <label className="check"><input type="checkbox" checked={purge} onChange={event => setPurge(event.target.checked)}/> Подтверждаю удаление всех импортированных показателей</label>
        <button className="btn danger align-start" disabled={!purge || busy} onClick={() => perform(async () => { await writeRecords([], health.map(row => ({ collection: 'healthRecords', id: row.id }))); setPurge(false); setStatus('Импортированные показатели удалены.'); })}>Удалить показатели</button>
      </>}
    </section>
  </div>;
}

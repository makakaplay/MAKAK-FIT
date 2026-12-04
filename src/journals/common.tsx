import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { deleteRecord, putRecord, today, useCollection } from '../store';
import { formatDate, type JournalSettings } from './model';

export const num = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 });

export function useJournalSettings() {
  const rows = useCollection<JournalSettings>('journalSettings');
  const settings = rows.find(row => row.id === 'local') ?? { id: 'local' };
  return {
    settings,
    setSettings: (change: Partial<JournalSettings>) => putRecord('journalSettings', { ...settings, ...change, id: 'local' }),
  };
}

export function DateField({ value, onChange, label = 'Дата', future = false }: { value: string; onChange: (date: string) => void; label?: string; future?: boolean }) {
  return <label className="field">{label}
    <input type="date" name="date" required value={value} max={future ? undefined : today()} onChange={event => event.currentTarget.value && onChange(event.currentTarget.value)} />
  </label>;
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return <section className="panel journey-panel stack">
    <header className="journey-section-head"><h2>{title}</h2>{actions}</header>
    {children}
  </section>;
}

export function JournalForm({ save, onClose, submit = 'Сохранить', children }: { save: (values: FormData) => Promise<void>; onClose?: () => void; submit?: string; children: ReactNode }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const editor = Boolean(onClose);
  useEffect(() => {
    if (editor) form.current?.querySelector<HTMLElement>('input:not([type="file"]), select, textarea')?.focus();
  }, [editor]);
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try { await save(values); }
    catch (failure) { setError(message(failure)); }
    finally { setPending(false); }
  }
  return <form className="stack" ref={form} onSubmit={handleSubmit}>
    {children}
    {error && <p className="journey-error" role="alert">{error}</p>}
    <div className="journey-actions">
      <button className="btn primary" type="submit" disabled={pending}>{pending ? 'Сохранение…' : submit}</button>
      {onClose && <button className="btn" type="button" onClick={onClose}>Отмена</button>}
    </div>
  </form>;
}

export function message(failure: unknown) {
  if (failure instanceof DOMException) {
    if (failure.name === 'QuotaExceededError') return 'Хранилище заполнено. Освободите место и повторите сохранение.';
    return 'Операцию не удалось завершить. Повторите попытку.';
  }
  return failure instanceof Error ? failure.message : 'Операцию не удалось завершить.';
}

export function Remove({ collection, id, label = 'Удалить', onRemove }: { collection: string; id: string; label?: string; onRemove?: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return <span className="journey-remove">
    <button className="btn danger" disabled={pending} onClick={async () => {
      if (!window.confirm('Удалить эту запись?')) return;
      setPending(true);
      setError('');
      try { await deleteRecord(collection, id); onRemove?.(); }
      catch (failure) { setError(message(failure)); }
      finally { setPending(false); }
    }}>{label}</button>
    {error && <span className="journey-error" role="alert">{error}</span>}
  </span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty journey-empty">{children}</p>;
}

export function Scale({ name, label, value, low = 'низко', high = 'высоко' }: { name: string; label: string; value?: number; low?: string; high?: string }) {
  return <label className="field">{label}
    <select name={name} defaultValue={value ?? ''}>
      <option value="">Не указано</option>
      {[1, 2, 3, 4, 5].map(level => <option value={level} key={level}>{level}{level === 1 ? ' · ' + low : level === 5 ? ' · ' + high : ''}</option>)}
    </select>
  </label>;
}

export function numberValue(data: FormData, field: string) {
  const raw = data.get(field);
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export function stringValue(data: FormData, field: string) {
  const value = data.get(field);
  return typeof value === 'string' ? value.trim() : '';
}

export function PhotoField({ image, onChange, label = 'Фото', capture = false }: { image?: string; onChange: (photo?: string) => void; label?: string; capture?: boolean }) {
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  return <div className="stack">
    <label className="field">{label}
      <input type="file" accept="image/jpeg,image/png,image/webp" capture={capture ? 'environment' : undefined} disabled={pending} onChange={async event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file) return;
        setPending(true);
        setError('');
        try { onChange(await readPhoto(file, capture)); }
        catch (failure) { setError(message(failure)); }
        finally { setPending(false); }
      }} />
      <small className="muted">{pending ? 'Чтение фото…' : capture ? 'JPEG, PNG или WebP · до 12 МБ' : 'JPEG, PNG или WebP · до 750 КБ'}</small>
    </label>
    {error && <p className="journey-error" role="alert">{error}</p>}
    {image && <div className="journey-photo-edit"><SafePhoto src={image} alt={label} /><button className="btn" type="button" onClick={() => onChange(undefined)}>Убрать фото</button></div>}
  </div>;
}

function isSupportedPhoto(data: Uint8Array, mime: string) {
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => data[index] === value);
  const jpeg = data[0] === 255 && data[1] === 216 && data[2] === 255;
  const webp = String.fromCharCode(...data.slice(0, 4)) === 'RIFF' && String.fromCharCode(...data.slice(8, 12)) === 'WEBP';
  return (mime === 'image/png' && png) || (mime === 'image/jpeg' && jpeg) || (mime === 'image/webp' && webp);
}

async function readPhoto(file: File, resize = false) {
  if (file.size > (resize ? 12 * 1024 : 750) * 1024) throw new Error('Фотография превышает допустимый размер.');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!isSupportedPhoto(header, file.type)) throw new Error('Выберите изображение JPEG, PNG или WebP.');
  if (resize && file.size > 750 * 1024) {
    const bitmap = await createImageBitmap(file);
    try {
      const ratio = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Не удалось подготовить фото.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.8);
    } finally { bitmap.close(); }
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Файл не удалось прочитать.'));
    reader.readAsDataURL(file);
  });
}

export function SafePhoto({ src, alt }: { src?: string; alt: string }) {
  if (!src || src.length > 1024 * 1024 + 128 || !/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i.test(src)) return null;
  return <img className="journey-photo" src={src} alt={alt} loading="lazy" decoding="async" />;
}

export type Point = { date: string; value: number };

export function Spark({ points, label, format = value => num.format(value), max }: { points: Point[]; label: string; format?: (value: number) => string; max?: number }) {
  const [selected, select] = useState<string>();
  const plotted = points.slice(-31);
  if (!plotted.length) return <Empty>Для графика пока нет записей.</Empty>;
  const top = max ?? Math.max(...plotted.map(point => point.value), 0);
  const low = Math.min(...plotted.map(point => point.value), 0);
  const current = plotted.find(point => point.date === selected) ?? plotted.at(-1)!;
  return <div className="journey-chart">
    <div className="journey-chart-title"><span>{label}</span><strong aria-live="polite">{format(current.value)} <small>{formatDate(current.date)}</small></strong></div>
    <div className="journey-bars" role="group" aria-label={label}>
      {plotted.map(point => <button
        key={point.date}
        type="button"
        title={`${formatDate(point.date)}: ${format(point.value)}`}
        aria-label={`${formatDate(point.date)}: ${format(point.value)}`}
        aria-pressed={point.date === current.date}
        onClick={() => select(point.date)}
        onFocus={() => select(point.date)}
      ><span style={{ height: Math.max(4, (point.value - low) / (top - low || 1) * 100) + '%' }} /></button>)}
    </div>
    <div className="journey-chart-axis"><span>{formatDate(plotted[0].date)}</span>{plotted.length > 1 && <span>{formatDate(plotted.at(-1)!.date)}</span>}</div>
  </div>;
}

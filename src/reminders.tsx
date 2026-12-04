import { useEffect, useState, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Bell, Plus, Trash2 } from 'lucide-react';
import { deleteRecord, exportRecords, newId, putRecord, useCollection, type Row } from './store';

type Reminder = Row & { title: string; time: string; nativeId: number };
const options = ['Тренировка', 'Подготовиться ко сну', 'Отметить самочувствие', 'Сделать резервную копию'];
const native = Capacitor.isNativePlatform();


const restId = 2147483647;

function notification(row: Reminder) {
  const [hour, minute] = row.time.split(':').map(Number);
  return { id: row.nativeId, title: 'MAKAK FIT', body: row.title, schedule: { on: { hour, minute }, allowWhileIdle: true } };
}

export async function setScheduledRemindersEnabled(enabled: boolean) {
  if (!native) return;
  const rows = ((await exportRecords()).reminders ?? []) as Reminder[];
  if (!enabled) {
    await LocalNotifications.cancel({ notifications: [...rows.map(row => ({ id: row.nativeId })), { id: restId }] });
    return;
  }
  if (rows.length === 0 || (await LocalNotifications.checkPermissions()).display !== 'granted') return;
  await LocalNotifications.schedule({ notifications: rows.map(notification) });
}

let restNotification = Promise.resolve();
export function useNativeRestNotification(endsAt: number | undefined, enabled: boolean, ready: boolean) {
  useEffect(() => {
    if (!native || !ready) return;
    restNotification = restNotification.catch(() => undefined).then(async () => {
      await LocalNotifications.cancel({ notifications: [{ id: restId }] });
      if (!enabled || !endsAt || endsAt <= Date.now() ||
        (await LocalNotifications.checkPermissions()).display !== 'granted') return;
      await LocalNotifications.schedule({
        notifications: [{ id: restId, title: 'MAKAK FIT', body: 'Отдых завершён', schedule: { at: new Date(endsAt), allowWhileIdle: true } }],
      });
    }).catch(() => undefined);
  }, [enabled, endsAt, ready]);
}
export function Reminders({ enabled, sleepPreset = false }: { enabled: boolean; sleepPreset?: boolean }) {
  const reminders = useCollection<Reminder>('reminders');
  const [title, setTitle] = useState(sleepPreset ? options[1] : options[0]);
  const [time, setTime] = useState(sleepPreset ? '22:00' : '19:00');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);

  async function restoreNotifications() {
    if (!native || !enabled || saving) return;
    setSaving(true);
    try {
      const permission = await LocalNotifications.requestPermissions();
      if (permission.display !== 'granted') throw new Error('Включите уведомления в системных настройках MAKAK FIT.');
      await setScheduledRemindersEnabled(true);
      setStatus('Расписание передано системе. Доставка зависит от разрешений и энергосбережения устройства.');
    } catch (reason) {
      setStatus(reason instanceof Error ? reason.message : 'Не удалось восстановить уведомления.');
    } finally { setSaving(false); }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (saving || !title.trim() || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return;
    setSaving(true);
    const ids = new Set(reminders.map(row => row.nativeId));
    let nativeId: number;
    do { nativeId = crypto.getRandomValues(new Uint32Array(1))[0] % 2147483646 + 1; } while (ids.has(nativeId));
    const data: Reminder = { id: newId(), title: title.trim(), time, nativeId };
    try {
      if (native && enabled) {
        const permission = await LocalNotifications.requestPermissions();
        if (permission.display !== 'granted') throw new Error('Включите уведомления в системных настройках MAKAK FIT.');
        await LocalNotifications.schedule({ notifications: [notification(data)] });
      }
      try { await putRecord('reminders', data); } catch (reason) {
        if (native && enabled) await LocalNotifications.cancel({ notifications: [{ id: nativeId }] }).catch(() => undefined);
        throw reason;
      }
      setStatus(native && enabled ? 'Ежедневное уведомление запланировано.' : 'Напоминание сохранено в расписании.');
    } catch (reason) { setStatus(reason instanceof Error ? reason.message : 'Не удалось сохранить напоминание.'); }
    finally { setSaving(false); }
  }
  async function remove(row: Reminder) {
    try {
      if (native) await LocalNotifications.cancel({ notifications: [{ id: row.nativeId }] });
      await deleteRecord('reminders', row.id);
      setStatus('Напоминание удалено.');
    } catch { setStatus('Не удалось удалить напоминание.'); }
  }

  return <div className="page-content stack">
    <header className="page-heading"><p className="eyebrow">РАСПИСАНИЕ</p><h1>Напоминания</h1></header>
    <section className="panel stack">
      <h2><Bell size={20}/> Ежедневные напоминания</h2>
      <p className="muted">{native ? enabled ? 'Для показа уведомлений дайте разрешение при создании.' : 'Включите уведомления в настройках профиля.' : 'Расписание хранится локально. Фоновые уведомления по времени доступны в нативном приложении.'}</p>
      <form className="form-grid" onSubmit={add}>
        <label className="field">Действие<input list="reminder-types" value={title} onChange={event => setTitle(event.target.value)} maxLength={70} required/><datalist id="reminder-types">{options.map(option => <option key={option} value={option}/>)}</datalist></label>
        <label className="field">Время<input value={time} onChange={event => setTime(event.target.value)} type="time" required/></label>
        <button className="btn primary align-start" disabled={saving}><Plus size={18}/> Добавить</button>
      </form>
      {native && enabled && <button className="btn align-start" type="button" disabled={saving} onClick={() => void restoreNotifications()}>Восстановить уведомления</button>}
      {status && <p role="status">{status}</p>}
    </section>
    <section className="panel stack"><h2>Расписание</h2>
      {reminders.length === 0 && <p className="empty">Сохранённых напоминаний пока нет.</p>}
      {reminders.slice().sort((a, b) => a.time.localeCompare(b.time)).map(row => <div key={row.id} className="row between list-item"><span><strong>{row.time}</strong> · {row.title}</span><button className="icon-btn" type="button" aria-label={'Удалить ' + row.title} onClick={() => void remove(row)}><Trash2 size={17}/></button></div>)}
    </section>
  </div>;
}

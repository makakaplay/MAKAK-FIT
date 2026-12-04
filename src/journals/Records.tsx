import { useState } from 'react';
import { ProgressLine } from './ProgressLine';
import { measurementSeries } from './progressPro';
import type { HealthRecord } from '../devices';
import { SleepOverview } from './RecoveryPro';
import { sleepDays } from './sleepPro';
import { newId, putRecord, today, useCollection } from '../store';
import { DateField, Empty, JournalForm, PhotoField, Remove, SafePhoto, Scale, Section, Spark, num, numberValue, stringValue, useJournalSettings } from './common';
import {
  average, combinedSleep, descending, elapsedMinutes, formatDate, formatMinutes, groupDates, localDateTime, metrics,
  offsetForInstant, privateChart, toInstant, wellbeingFields,
  type BodyEntry, type BodyMetric, type CycleEntry, type JournalProfile, type SleepEntry, type WellbeingEntry,
} from './model';

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return today(date);
}

function displayTime(wallTime: string | undefined, instant: string) {
  const value = new Date(instant);
  if (!wallTime && !Number.isFinite(value.getTime())) return '—';
  return (wallTime ?? localDateTime(value)).slice(11, 16);
}

function clockMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function hhmm(time: number) {
  const minutes = Math.round(time);
  return String(Math.floor(minutes / 60) % 24).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

function scheduleVariation(times: number[]) {
  if (times.length < 3) return undefined;
  const angles = times.map(minutes => minutes * 2 * Math.PI / 1440);
  const x = average(angles.map(angle => Math.cos(angle)))!;
  const y = average(angles.map(angle => Math.sin(angle)))!;
  if (Math.hypot(x, y) < 0.01) return undefined;
  const mean = Math.atan2(y, x);
  return average(angles.map(angle => Math.abs(Math.atan2(Math.sin(angle - mean), Math.cos(angle - mean))) * 1440 / (2 * Math.PI)));
}

function sleepGuide(age?: number) {
  if (age === undefined || age < 6) return undefined;
  if (age < 13) return '9–12 ч';
  if (age < 18) return '8–10 ч';
  if (age <= 60) return 'от 7 ч';
  return age < 65 ? '7–9 ч' : '7–8 ч';
}

export function Sleep({ initialDate }: { initialDate?: string }) {
  const logs = combinedSleep(useCollection<SleepEntry>('sleep'), useCollection<HealthRecord>('healthRecords'));
  const profile = useCollection<JournalProfile>('profile')[0];
  const [editing, setEditing] = useState<SleepEntry | true | null>(null);
  const [period, setPeriod] = useState(initialDate ? 365 : 7);
  const [chart, setChart] = useState('duration');
  const guide = sleepGuide(profile?.age);
  const inPeriod = logs.filter(entry => (entry.date === initialDate || entry.date >= daysAgo(period - 1)) && entry.date <= today());
  const nightLogs = inPeriod.filter(entry => entry.kind === 'night');
  const periodDays = [...groupDates(nightLogs)].reverse();
  const durationPoints = sleepDays(inPeriod, today(), period, Date.now()).flatMap(day => day.night === undefined ? [] : [{ date: day.date, value: day.night }]);
  const duration = average(durationPoints.map(item => item.value));
  const rhythmPoints = (mode: 'start' | 'end') => periodDays.flatMap(([date, entries]) => {
    const first = entries.reduce((entry, next) => (mode === 'start'
      ? Date.parse(next[mode]) < Date.parse(entry[mode])
      : Date.parse(next[mode]) > Date.parse(entry[mode])) ? next : entry);
    const time = displayTime(mode === 'start' ? first.startLocal : first.endLocal, first[mode]);
    const minutes = clockMinutes(time);
    return Number.isFinite(minutes) ? [{ date, value: minutes }] : [];
  });
  const start = rhythmPoints('start');
  const end = rhythmPoints('end');
  const stability = scheduleVariation(end.map(point => point.value));
  const quality = periodDays.flatMap(([date, entries]) => {
    const value = average(entries.flatMap(entry => entry.quality === undefined ? [] : [entry.quality]));
    return value === undefined ? [] : [{ date, value }];
  });
  return <div className="stack journey">
    <Section title="Дневник сна" actions={<button className="btn primary" onClick={() => setEditing(true)}>Записать сон</button>}>
      {editing && <SleepEditor key={editing === true ? 'new' : editing.id} entry={editing === true ? undefined : editing} close={() => setEditing(null)} />}
      {!logs.length && !editing && <Empty>Добавьте ночной или дневной сон с фактическим временем пробуждения.</Empty>}
      {logs[0] && <div className="journey-water-value">{formatMinutes(logs[0].minutes)}
        <small>{logs[0].kind === 'night' ? 'Последняя запись · ночной сон' : 'Последняя запись · дневной сон'}</small>
      </div>}
    </Section>
    <Section title="Динамика сна">
      <div className="journey-tabs" role="group" aria-label="Период сна">{[[7, '7 дней'], [30, '30 дней'], [90, '90 дней'], [365, 'Год']].map(([value, name]) =>
        <button className="btn" type="button" aria-pressed={period === value} onClick={() => setPeriod(Number(value))} key={value}>{name}</button>)}</div>
      <div className="journey-facts">
        <div><small>Средняя ночь</small><strong>{duration === undefined ? '—' : formatMinutes(duration)}</strong></div>
        <div><small>Отклонение времени подъёма</small><strong>{stability === undefined ? '—' : formatMinutes(stability)}</strong></div>
        <div><small>Дней с ночным сном</small><strong>{periodDays.length}</strong></div>
      </div>
      <label className="field journey-fit">Показатель<select value={chart} onChange={event => setChart(event.target.value)}>
        <option value="duration">Продолжительность</option><option value="quality">Качество</option><option value="start">Засыпание</option><option value="end">Пробуждение</option>
      </select></label>
      {chart === 'duration' && <Spark points={durationPoints} label="Продолжительность по ночам" format={formatMinutes} />}
      {chart === 'quality' && <Spark points={quality} label="Качество по ночам" max={5} format={value => num.format(value) + ' / 5'} />}
      {chart === 'start' && <Spark points={start} label="Время засыпания по записям" max={1440} format={hhmm} />}
      {chart === 'end' && <Spark points={end} label="Время пробуждения по записям" max={1440} format={hhmm} />}
      {guide && <p className="muted journey-note">Ориентир для вашей возрастной группы — {guide} сна в сутки. <a href="https://www.cdc.gov/sleep/about/" rel="noreferrer" target="_blank">Данные CDC</a></p>}
    </Section>
    <SleepOverview logs={logs} age={profile?.age}/>
    <Section title="История сна">
      {!inPeriod.length && <Empty>За выбранный период записей нет.</Empty>}
      {inPeriod.map(entry => <div className="journey-list-row" key={entry.id}>
        <div className="stack">
          <strong>{formatDate(entry.date)} · {entry.kind === 'nap' ? 'Дневной сон' : 'Ночной сон'}</strong>
          <small className="muted">
            {displayTime(entry.startLocal, entry.start)} – {displayTime(entry.endLocal, entry.end)} · {formatMinutes(entry.minutes)} · {entry.source === 'manual' ? 'Ручная запись' : entry.source}
          </small>
          {entry.bed && <span>В постели с {displayTime(entry.bedLocal, entry.bed)}</span>}
          <div className="journey-macros">
            {entry.quality !== undefined && <span>Качество {entry.quality}/5</span>}
            {entry.energy !== undefined && <span>Энергия {entry.energy}/5</span>}
            {entry.awakenings !== undefined && <span>Пробуждений {entry.awakenings}</span>}
          </div>
          {entry.note && <small className="muted">{entry.note}</small>}
        </div>
        <div className="journey-actions">
          {entry.source === 'manual' && <button className="btn" onClick={() => setEditing(entry)}>Изменить</button>}
          <Remove collection={entry.source === 'manual' ? 'sleep' : 'healthRecords'} id={entry.id} />
        </div>
      </div>)}
    </Section>
  </div>;
}

function SleepEditor({ entry, close }: { entry?: SleepEntry; close: () => void }) {
  const existingLogs = useCollection<SleepEntry>('sleep');
  const [start, setStart] = useState(entry?.startLocal ?? (entry ? localDateTime(new Date(entry.start)) : ''));
  const [end, setEnd] = useState(entry?.endLocal ?? (entry ? localDateTime(new Date(entry.end)) : ''));
  const [startOffset, setStartOffset] = useState(entry?.startOffset ?? '');
  const [endOffset, setEndOffset] = useState(entry?.endOffset ?? '');
  const started = toInstant(start, startOffset);
  const ended = toInstant(end, endOffset);
  const minutes = started && ended ? elapsedMinutes(started, ended) : undefined;
  return <div className="journey-inset stack">
    <h3>{entry ? 'Изменить сон' : 'Новая запись сна'}</h3>
    <JournalForm onClose={close} submit="Сохранить сон" save={async values => {
      if (!started || !ended || minutes === undefined) throw new Error('Проверьте даты, время и часовые пояса. Пробуждение должно быть позже засыпания.');
      if (Date.parse(ended) > Date.now() + 60000) throw new Error('Пробуждение должно быть в прошлом.');
      if (minutes > 24 * 60) throw new Error('Одна запись может длиться до 24 часов.');
      const bedLocal = stringValue(values, 'bed');
      const bed = bedLocal ? toInstant(bedLocal, startOffset) : undefined;
      if (bedLocal && (!bed || Date.parse(bed) > Date.parse(started))) throw new Error('Время отхода ко сну должно быть не позднее засыпания.');
      const overlap = existingLogs.some(other => other.id !== entry?.id && Date.parse(started) < Date.parse(other.end) && Date.parse(other.start) < Date.parse(ended));
      if (overlap) throw new Error('Время пересекается с другой ручной записью сна. Исправьте существующую запись.');
      await putRecord<SleepEntry>('sleep', {
        id: entry?.id ?? newId(), date: end.slice(0, 10), start: started, end: ended, bed,
        startLocal: start, endLocal: end, bedLocal: bedLocal || undefined,
        startOffset: startOffset || offsetForInstant(started), endOffset: endOffset || offsetForInstant(ended),
        minutes, kind: stringValue(values, 'kind') === 'nap' ? 'nap' : 'night', source: 'manual',
        awakenings: numberValue(values, 'awakenings'), quality: numberValue(values, 'quality'),
        energy: numberValue(values, 'energy'), note: stringValue(values, 'note') || undefined,
      });
      close();
    }}>
      <div className="journey-fields">
        <label className="field">Тип сна<select name="kind" defaultValue={entry?.kind ?? 'night'}><option value="night">Ночной</option><option value="nap">Дневной</option></select></label>
        <label className="field">Отход ко сну<input name="bed" type="datetime-local" defaultValue={entry?.bedLocal ?? (entry?.bed ? localDateTime(new Date(entry.bed)) : '')} /></label>
        <label className="field">Засыпание<input type="datetime-local" name="start" required value={start} onChange={event => setStart(event.target.value)} /></label>
        <label className="field">Пробуждение<input type="datetime-local" name="end" required value={end} onChange={event => setEnd(event.target.value)} /></label>
      </div>
      <details className="journey-details">
        <summary>Часовые пояса</summary>
        <p className="muted">По умолчанию используется часовой пояс устройства. При смене пояса или переводе часов можно задать смещения для засыпания и пробуждения.</p>
        <div className="journey-fields">
          <label className="field">Смещение при засыпании<input value={startOffset} onChange={event => setStartOffset(event.target.value)} placeholder="+03:00" maxLength={6} /></label>
          <label className="field">Смещение при пробуждении<input value={endOffset} onChange={event => setEndOffset(event.target.value)} placeholder="+03:00" maxLength={6} /></label>
        </div>
      </details>
      {minutes !== undefined && <p className="journey-note">Продолжительность · {formatMinutes(minutes)}</p>}
      <div className="journey-fields">
        <label className="field">Число пробуждений<input name="awakenings" type="number" min="0" max="200" step="1" defaultValue={entry?.awakenings} /></label>
        <Scale name="quality" label="Качество сна" value={entry?.quality} />
        <Scale name="energy" label="Энергия после пробуждения" value={entry?.energy} />
      </div>
      <label className="field">Заметка<textarea name="note" maxLength={2000} defaultValue={entry?.note} /></label>
    </JournalForm>
  </div>;
}

export function Wellbeing({ initialDate }: { initialDate?: string }) {
  const records = descending(useCollection<WellbeingEntry>('wellbeing'));
  const profile = useCollection<JournalProfile>('profile')[0];
  const [date, setDate] = useState(initialDate ?? today());
  const [notice, setNotice] = useState('');
  const existing = records.find(row => row.date === date);
  return <div className="stack journey">
    <Section title="Как вы себя чувствуете?">
      <DateField value={date} onChange={value => { setDate(value); setNotice(''); }} />
      <JournalForm key={date + (existing?.id ?? '')} submit="Сохранить самочувствие" save={async values => {
        const ratings = Object.fromEntries(wellbeingFields.flatMap(field => {
          const value = numberValue(values, field.key);
          return value === undefined ? [] : [[field.key, value]];
        }));
        const pain = stringValue(values, 'pain');
        const note = stringValue(values, 'note');
        if (!Object.keys(ratings).length && !pain && !note) throw new Error('Выберите хотя бы одну оценку или добавьте заметку.');
        await putRecord<WellbeingEntry>('wellbeing', { id: existing?.id ?? newId(), date, ...ratings, pain: pain || undefined, note: note || undefined });
        setNotice('Запись сохранена.');
      }}>
        <div className="journey-fields">
          {wellbeingFields.map(field => <Scale key={field.key} name={field.key} label={field.label} value={existing?.[field.key]} />)}
        </div>
        <label className="field">Болезненные ощущения<textarea name="pain" maxLength={1000} defaultValue={existing?.pain} /></label>
        <label className="field">Заметка<textarea name="note" maxLength={2000} defaultValue={existing?.note} /></label>
      </JournalForm>
      {notice && <p role="status" className="muted">{notice}</p>}
    </Section>
    <Section title="История самочувствия">
      {!records.length && <Empty>Добавленные оценки появятся здесь.</Empty>}
      {records.map(entry => <div className="journey-list-row" key={entry.id}>
        <div className="stack"><strong>{formatDate(entry.date)}</strong>
          <div className="journey-macros">{wellbeingFields.filter(field => entry[field.key] !== undefined).map(field =>
            <span key={field.key}>{field.label} {entry[field.key]}/5</span>)}</div>
          {entry.pain && <p className="journey-note">{entry.pain}</p>}
          {entry.note && <small className="muted">{entry.note}</small>}
        </div>
        <div className="journey-actions"><button className="btn" onClick={() => { setDate(entry.date); setNotice(''); }}>Изменить</button><Remove collection="wellbeing" id={entry.id} onRemove={() => setNotice('')} /></div>
      </div>)}
    </Section>
    {profile?.interface === 'female' && <Cycle />}
  </div>;
}

export function CycleDashboard({ initialDate }: { initialDate?: string }) {
  const profile = useCollection<JournalProfile>('profile')[0];
  return <div className="stack journey">{profile?.interface === 'female'
    ? <Cycle initialDate={initialDate} />
    : <Section title="Дневник цикла"><Empty>Доступен в женском варианте профиля.</Empty></Section>}</div>;
}

function Cycle({ initialDate }: { initialDate?: string }) {
  const { settings, setSettings } = useJournalSettings();
  const entries = descending(useCollection<CycleEntry>('cycle'));
  const [date, setDate] = useState(initialDate ?? today());
  const [notice, setNotice] = useState('');
  const entry = entries.find(item => item.date === date);
  return <Section title="Дневник менструального цикла">
    <JournalForm save={values => setSettings({ cycleEnabled: values.get('enabled') === 'on' })}>
      <label className="journey-check"><input name="enabled" type="checkbox" defaultChecked={settings.cycleEnabled ?? false} /> Включить ведение цикла</label>
    </JournalForm>
    {settings.cycleEnabled && <>
      <DateField value={date} onChange={value => { setDate(value); setNotice(''); }} />
      <JournalForm key={date + (entry?.id ?? '')} submit="Сохранить запись цикла" save={async values => {
        const flow = stringValue(values, 'flow');
        const symptoms = stringValue(values, 'symptoms');
        const note = stringValue(values, 'note');
        if (!flow && !symptoms && !note) throw new Error('Укажите течение менструации, симптомы или заметку.');
        await putRecord<CycleEntry>('cycle', { id: entry?.id ?? newId(), date, flow, symptoms, note });
        setNotice('Запись сохранена.');
      }}>
        <label className="field">Выделения<select name="flow" defaultValue={entry?.flow ?? ''}>
          <option value="">Не указано</option><option value="Нет">Нет</option><option value="Слабые">Слабые</option><option value="Умеренные">Умеренные</option><option value="Обильные">Обильные</option>
        </select></label>
        <label className="field">Симптомы и самочувствие<textarea name="symptoms" maxLength={1000} defaultValue={entry?.symptoms} /></label>
        <label className="field">Заметка<textarea name="note" maxLength={2000} defaultValue={entry?.note} /></label>
      </JournalForm>
      {notice && <p role="status" className="muted">{notice}</p>}
      {entries.map(item => <div className="journey-list-row" key={item.id}>
        <div className="stack"><strong>{formatDate(item.date)}</strong>{item.flow && <span>{item.flow}</span>}{item.symptoms && <small>{item.symptoms}</small>}{item.note && <small className="muted">{item.note}</small>}</div>
        <div className="journey-actions"><button className="btn" onClick={() => setDate(item.date)}>Изменить</button><Remove collection="cycle" id={item.id} /></div>
      </div>)}
    </>}
  </Section>;
}

type Metric = typeof metrics[number];

function units(metric: Metric, imperial: boolean) {
  if (!imperial || metric.unit === '%') return { unit: metric.unit, factor: 1 };
  if (metric.unit === 'кг') return { unit: 'фунт.', factor: 2.2046226218 };
  return { unit: 'дюйм.', factor: 1 / 2.54 };
}

export function BodyMeasurements({ initialDate }: { initialDate?: string }) {
  const rows = descending(useCollection<BodyEntry>('bodyMeasurements'));
  const profile = useCollection<JournalProfile>('profile')[0];
  const imperial = profile?.units === 'imperial';
  const { settings, setSettings } = useJournalSettings();
  const hidden = privateChart(profile, settings.hideBodyCharts);
  const [editing, setEditing] = useState<BodyEntry | true | null>(null);
  const [metric, setMetric] = useState<BodyMetric>('weight');
  const [leftPhoto, setLeftPhoto] = useState('');
  const [rightPhoto, setRightPhoto] = useState('');
  const [photoReview,setPhotoReview]=useState(false);
  const [period,setPeriod]=useState(90);
  const [historyDate, setHistoryDate] = useState(initialDate);
  const photos = rows.filter(row => row.photo);
  const metricUnit = units(metrics.find(item => item.key === metric)!, imperial);
  const points = hidden?[]:measurementSeries(rows,metric,{start:period===0?'0000-01-01':daysAgo(period-1),end:today()}).map(p=>({...p,value:p.value*metricUnit.factor}));
  return <div className="stack journey">
    <Section title="Замеры тела" actions={<button className="btn primary" onClick={() => setEditing(true)}>Добавить замер</button>}>
      {editing && <BodyEditor key={editing === true ? 'new' : editing.id} entry={editing === true ? undefined : editing} initialDate={historyDate} imperial={imperial} close={() => setEditing(null)} />}
      {!rows.length && !editing && <Empty>Добавляйте измерения с удобной вам периодичностью.</Empty>}
      {historyDate && <div className="journey-actions"><span>{formatDate(historyDate)}</span><button className="btn" onClick={() => setHistoryDate(undefined)}>Вся история</button></div>}
      {rows.filter(entry => !historyDate || entry.date === historyDate).map(entry => <div className="journey-list-row" key={entry.id}>
        <div className="stack">
          <strong>{formatDate(entry.date)}</strong>
          <div className="journey-macros">{metrics.flatMap(item => {
            const value = entry[item.key];
            const display = units(item, imperial);
            return value === undefined ? [] : <span key={item.key}>{item.label} {num.format(value * display.factor)} {display.unit}</span>;
          })}
            {entry.customName && entry.customValue !== undefined && <span>{entry.customName} {num.format(entry.customValue)}</span>}
          </div>
          {entry.note && <small className="muted">{entry.note}</small>}
          <SafePhoto src={entry.photo} alt="Фото замера" />
        </div>
        <div className="journey-actions"><button className="btn" onClick={() => setEditing(entry)}>Изменить</button><Remove collection="bodyMeasurements" id={entry.id} /></div>
      </div>)}
    </Section>
    {!hidden && <Section title="Динамика замеров">
      <label className="field journey-fit">Показатель<select value={metric} onChange={event => setMetric(event.target.value as BodyMetric)}>
        {metrics.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
      </select></label>
      <div className="pill-list">{[30,90,365,0].map(n=><button type="button" className={'chip'+(period===n?' selected':'')} key={n} aria-pressed={period===n} onClick={()=>setPeriod(n)}>{n===0?'Вся история':n+' дней'}</button>)}</div>
      <ProgressLine points={points} unit={metricUnit.unit}/>
    </Section>}
    {!hidden && photos.length >= 2 && <Section title="Личный просмотр фотографий">
      <p className="muted">Фотографии не анализируются и не оцениваются. Просмотр необязателен; снимки остаются на устройстве.</p>
      <button type="button" className="btn align-start" onClick={()=>setPhotoReview(v=>!v)}>{photoReview?'Закрыть фотографии':'Открыть две фотографии'}</button>
      {photoReview&&<>
      <div className="journey-fields">
        {[{ id: 'left', value: leftPhoto, change: setLeftPhoto }, { id: 'right', value: rightPhoto, change: setRightPhoto }].map((choice, index) =>
          <div className="stack" key={choice.id}>
            <label className="field">{index === 0 ? 'Первое фото' : 'Второе фото'}<select value={choice.value} onChange={event => choice.change(event.target.value)}>
              <option value="">Выбрать дату</option>{photos.map((item, position) => <option value={item.id} key={item.id}>{formatDate(item.date)} {item.date.slice(0, 4)} · {position + 1}</option>)}
            </select></label>
            <SafePhoto src={photos.find(item => item.id === choice.value)?.photo} alt={index === 0 ? 'Первое фото для сравнения' : 'Второе фото для сравнения'} />
          </div>)}
      </div>
      {leftPhoto&&leftPhoto===rightPhoto&&<p className="muted">Выбрана одна и та же фотография.</p>}
      </>}
    </Section>}
    <Section title="Отображение замеров">
      {profile?.age===undefined||profile.age<18?<p className="muted">Графики параметров тела и сравнение фотографий отключены для подростков и при неизвестном возрасте. Обычный журнал записей остаётся доступен.</p>:<JournalForm save={values => setSettings({ hideBodyCharts: values.get('hide') === 'on' })}>
        <label className="journey-check"><input name="hide" type="checkbox" defaultChecked={hidden} /> Скрыть графики параметров тела и сравнение фотографий</label>
      </JournalForm>}
    </Section>
  </div>;
}

function BodyEditor({ entry, initialDate, imperial, close }: { entry?: BodyEntry; initialDate?: string; imperial: boolean; close: () => void }) {
  const [date, setDate] = useState(entry?.date ?? initialDate ?? today());
  const [photo, setPhoto] = useState(entry?.photo);
  return <div className="journey-inset stack">
    <h3>{entry ? 'Изменить замер' : 'Новый замер'}</h3>
    <JournalForm submit="Сохранить замер" onClose={close} save={async values => {
      const measures = Object.fromEntries(metrics.flatMap(metric => {
        const value = numberValue(values, metric.key);
        return value === undefined ? [] : [[metric.key, Math.round(value / units(metric, imperial).factor * 10000) / 10000]];
      }));
      const customName = stringValue(values, 'customName');
      const customValue = numberValue(values, 'customValue');
      const note = stringValue(values, 'note');
      if (!Object.keys(measures).length && !photo && !note && customValue === undefined) throw new Error('Укажите хотя бы один параметр, фото или заметку.');
      if (Boolean(customName) !== (customValue !== undefined)) throw new Error('Для своего параметра запишите название и значение.');
      await putRecord<BodyEntry>('bodyMeasurements', {
        id: entry?.id ?? newId(), date, ...measures, customName: customName || undefined, customValue, photo, note: note || undefined,
      });
      close();
    }}>
      <DateField value={date} onChange={setDate} />
      <div className="journey-fields">
        {metrics.map(metric => {
          const display = units(metric, imperial);
          const initial = entry?.[metric.key];
          return <label className="field" key={metric.key}>{metric.label}, {display.unit}
            <input name={metric.key} type="number" step="any" min={Math.floor(metric.low * display.factor * 10) / 10}
              max={Math.ceil(metric.high * display.factor * 10) / 10} defaultValue={initial === undefined ? undefined : Math.round(initial * display.factor * 10000) / 10000} />
          </label>;
        })}
        <label className="field">Свой параметр и единица<input name="customName" maxLength={80} defaultValue={entry?.customName} /></label>
        <label className="field">Значение<input name="customValue" type="number" step="any" min="-1000000" max="1000000" defaultValue={entry?.customValue} /></label>
      </div>
      <label className="field">Заметка<textarea name="note" maxLength={2000} defaultValue={entry?.note} /></label>
      <PhotoField image={photo} onChange={setPhoto} label="Фото замера" />
    </JournalForm>
  </div>;
}

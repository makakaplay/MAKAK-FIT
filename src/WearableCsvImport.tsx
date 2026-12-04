import {useRef,useState} from 'react';
import {csvColumns,mappedMetrics,mapWearableRows,type Mapping} from './wearableCsv';
import {reviewHealth} from './healthImport';
import {exportRecords,importRecords} from './store';
import type {HealthRecord} from './devices';
export function WearableCsvImport(){
  const [table,setTable]=useState<ReturnType<typeof csvColumns>>();
  const [map,setMap]=useState<Mapping>({key:'weight',unit:'kg',start:0,end:-1,value:1,offset:'',origin:'',source:'scale-file'});
  const [preview,setPreview]=useState<{records:HealthRecord[];skipped:number;issues:string[];duplicates:number;conflicts:number}>();
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const guard=useRef(false);
  function patch(change:Partial<Mapping>){setMap(old=>({...old,...change}));setPreview(undefined);setStatus('')}
  async function run(action:()=>Promise<void>){
    if(guard.current)return;guard.current=true;setBusy(true);setStatus('');
    try{await action()}catch(error){setStatus(error instanceof Error?error.message:'Операция не выполнена.')}
    finally{guard.current=false;setBusy(false)}
  }
  const metric=mappedMetrics.find(m=>m.key===map.key)!;
  return <section className="panel stack">
    <h2>Мастер сопоставления CSV</h2>
    <p className="muted">Для таблиц Mi Fitness, Huawei Health, весов и других источников: выберите колонки одного показателя и его единицы. Фирменные JSON/ZIP не распознаются автоматически. Файл остаётся на устройстве.</p>
    <label className="field">Таблица CSV с заголовками<input type="file" accept=".csv,text/csv" disabled={busy} onChange={event=>{
      const file=event.target.files?.[0];event.target.value='';setTable(undefined);setPreview(undefined);
      if(file)void run(async()=>{if(file.size>5*1024*1024)throw Error('CSV до 5 МБ.');const parsed=csvColumns(await file.text());setTable(parsed);patch({start:0,end:-1,value:1})});
    }}/></label>
    {table&&<>
      <p className="muted">{table.rows.length} строк · {table.headers.length} колонок</p>
      <div className="grid">
        <label className="field">Источник таблицы<select disabled={busy} value={map.source} onChange={e=>patch({source:e.target.value})}><option value="scale-file">Умные весы</option><option value="mi-file">Mi Fitness</option><option value="huawei-file">Huawei Health</option><option value="file">Другой источник</option></select></label>
        <label className="field">Название устройства<input disabled={busy} maxLength={160} value={map.origin} onChange={e=>patch({origin:e.target.value})}/></label>
        <label className="field">Показатель таблицы<select disabled={busy} value={map.key} onChange={e=>{const m=mappedMetrics.find(m=>m.key===e.target.value)!;patch({key:m.key,unit:m.units[0]})}}>{mappedMetrics.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
        <label className="field">Единица в таблице<select disabled={busy} value={map.unit} onChange={e=>patch({unit:e.target.value})}>{metric.units.map(u=><option key={u}>{u}</option>)}</select></label>
        {(['start','end','value'] as const).map(key=><label key={key} className="field">{key==='start'?'Колонка начала':key==='end'?'Колонка окончания':'Колонка значения'}<select disabled={busy} value={map[key]} onChange={e=>patch({[key]:Number(e.target.value)})}>{key==='end'&&<option value={-1}>Один момент (вес, пульс)</option>}{table.headers.map((h,i)=><option key={i} value={i}>{i+1}. {h}</option>)}</select></label>)}
        <label className="field">UTC-сдвиг для локального времени<input disabled={busy} placeholder="+03:00" maxLength={6} value={map.offset} onChange={e=>patch({offset:e.target.value.trim()})}/></label>
      </div>
      <small className="muted">Даты: YYYY-MM-DD HH:mm или ISO 8601. Если смещение уже присутствует, его сохраняем. Для смены часового пояса или летнего времени используйте ISO с индивидуальными смещениями. Для сна, шагов, дистанции и тренировок нужны интервалы начала и окончания.</small>
      <button className="btn align-start" type="button" disabled={busy||!map.origin.trim()} onClick={()=>void run(async()=>{
        setPreview(undefined);
        const result=await mapWearableRows(table,map);
        const current=((await exportRecords()).healthRecords??[]) as HealthRecord[];
        const review=reviewHealth(current,result.records);
        setPreview({...result,records:review.rows,duplicates:review.duplicates,conflicts:review.conflicts});
      })}>Проверить сопоставление</button>
    </>}
    {preview&&<div className="journey-inset stack"><p>Новых: {preview.records.length} · повторов: {preview.duplicates} · конфликтов: {preview.conflicts} · пропущено: {preview.skipped}</p>
      {preview.issues.map(i=><small className="muted" key={i}>{i}</small>)}
      <p className="muted">Проверьте выбранный показатель и единицы. Записи не заменяются; данные разных устройств не суммируются мастером.</p>
      <button type="button" className="btn primary align-start" disabled={busy||!preview.records.length} onClick={()=>void run(async()=>{
        const snapshot=await exportRecords();
        const review=reviewHealth((snapshot.healthRecords??[]) as HealthRecord[],preview.records);
        // No undefined fields in archive validator. Snapshot comparison makes
        // the deduplication and insertion atomic against other tab writes.
        if(review.rows.length)await importRecords({healthRecords:JSON.parse(JSON.stringify(review.rows))},'update',snapshot);
        setPreview(undefined);setStatus('Сохранено новых записей: '+review.rows.length+'.');
      })}>Сохранить сопоставленные записи</button>
    </div>}
    {status&&<p role="status">{status}</p>}
  </section>;
}

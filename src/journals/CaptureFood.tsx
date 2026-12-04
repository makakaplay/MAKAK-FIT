import { useRef, useState } from 'react';
import { newId } from '../store';
import { JournalForm, message, stringValue } from './common';
import { coreMacros, labelDraft, labelPer100 } from './foodCapture';
import { lookupFood, normalizeBarcode } from './foodLookup';
import type { Food } from './model';

const macroNames = { kcal: 'Калории, ккал', protein: 'Белки, г', fat: 'Жиры, г', carbs: 'Углеводы, г' };
const maxPhoto = 12 * 1024 * 1024;
const canonical = (code: string) => code.padStart(14, '0');
const productWithBarcode = (catalog: Food[], code: string) => catalog.find(item => item.barcode && canonical(item.barcode) === canonical(code));

async function barcodePhoto(file: File) {
  const { BrowserMultiFormatReader } = await import('@zxing/browser');
  const url = URL.createObjectURL(file);
  try { return (await new BrowserMultiFormatReader().decodeFromImageUrl(url)).getText(); }
  catch { throw new Error('Штрихкод не прочитан. Сделайте снимок одного кода крупным планом или введите цифры вручную.'); }
  finally { URL.revokeObjectURL(url); }
}

export function CaptureFood({ catalog, select }: { catalog: Food[]; select: (food: Food) => void }) {
  const [mode, setMode] = useState<'barcode' | 'label'>();
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<ReturnType<typeof labelDraft>>({});
  const working = useRef(false);

  async function find(raw: string) {
    const barcode = normalizeBarcode(raw);
    if (!barcode) throw new Error('Введите полный штрихкод с правильной контрольной цифрой.');
    setCode(barcode);
    const local = productWithBarcode(catalog, barcode);
    const food = local ?? await lookupFood(barcode);
    select(food);
    setCode('');
    setMode(undefined);
    setStatus('Найден продукт «' + food.name + '». Укажите порцию и сохраните запись.');
  }

  async function run(task: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setStatus('');
    try { await task(); }
    catch (error) { setStatus(message(error)); }
    finally { working.current = false; setBusy(false); }
  }

  return <div className="stack">
    <div className="journey-actions">
      <button className="btn" type="button" disabled={busy} aria-expanded={mode === 'barcode'} onClick={() => setMode(mode === 'barcode' ? undefined : 'barcode')}>Штрихкод</button>
      <button className="btn" type="button" disabled={busy} aria-expanded={mode === 'label'} onClick={() => setMode(mode === 'label' ? undefined : 'label')}>Этикетка</button>
    </div>
    {mode && <label className="field">{mode === 'barcode' ? 'Камера или фото штрихкода' : 'Камера или фото этикетки'}
      <input type="file" capture="environment" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file) return;
        void run(async () => {
          if (file.size > maxPhoto) throw new Error('Выберите фото размером до 12 МБ.');
          if (mode === 'barcode') await find(await barcodePhoto(file));
          else {
            const { readLabelPhoto } = await import('./foodOcr');
            setDraft(labelDraft(await readLabelPhoto(file)));
            setStatus('Проверьте цифры и массу по упаковке. Пустые поля заполните вручную.');
          }
        });
      }}/>
    </label>}
    {mode === 'barcode' && <form className="journey-actions" onSubmit={event => { event.preventDefault(); void run(() => find(code)); }}>
      <label className="field">Номер штрихкода<input inputMode="numeric" maxLength={14} value={code} disabled={busy} onChange={event => setCode(event.target.value)}/></label>
      <button className="btn" disabled={busy}>Найти продукт</button>
    </form>}
    {mode === 'label' && <JournalForm submit="Использовать данные этикетки" save={async form => {
      if (working.current) throw new Error('Дождитесь чтения этикетки.');
      const basis = stringValue(form, 'basis');
      if (!basis) throw new Error('Выберите, для какой массы указаны данные на упаковке.');
      const grams = basis === '100g' ? 100 : Number(stringValue(form, 'basisGrams').replace(',', '.'));
      const values = labelPer100(draft, grams);
      const name = stringValue(form, 'name');
      if (!name) throw new Error('Введите название продукта.');
      const barcode = normalizeBarcode(code);
      if (code.trim() && !barcode) throw new Error('Проверьте штрихкод или оставьте поле пустым.');
      const id = barcode ? productWithBarcode(catalog, barcode)?.id ?? 'label:' + canonical(barcode) : newId();
      select({ id, name, barcode, source: 'Этикетка · подтверждено вручную', ...values });
      setCode('');
      setDraft({});
      setMode(undefined);
      setStatus('Продукт подготовлен. Укажите съеденную порцию.');
    }}>
      <div className="journey-fields">
        <label className="field">Название продукта<input name="name" required maxLength={100}/></label>
        <label className="field">Штрихкод (необязательно)<input inputMode="numeric" maxLength={14} value={code} disabled={busy} onChange={event => setCode(event.target.value)}/></label>
        <label className="field">Значения на упаковке<select name="basis">
          <option value="">Выберите после сверки</option><option value="100g">На 100 г</option><option value="serving">На порцию</option><option value="100ml">На 100 мл</option>
        </select></label>
        <label className="field">Масса порции или 100 мл, г<input name="basisGrams" type="number" min="0.1" max="20000" step="any"/></label>
        {coreMacros.map(key => <label key={key} className="field">{macroNames[key]}<input type="number" min="0" step="any" required
          value={draft[key] ?? ''} disabled={busy} onChange={event => {
            const value = event.currentTarget.valueAsNumber;
            setDraft(previous => ({ ...previous, [key]: Number.isFinite(value) ? value : undefined }));
          }}/></label>)}
      </div>
    </JournalForm>}
    {(busy || status) && <p role="status">{busy ? 'Читаем данные…' : status}</p>}
  </div>;
}

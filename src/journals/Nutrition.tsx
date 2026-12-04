import { useState } from 'react';
import { deleteRecord, newId, putRecord, today, useCollection, writeRecords, type Row } from '../store';
import { DateField, Empty, JournalForm, PhotoField, Remove, SafePhoto, Section, Spark, message, num, numberValue, stringValue, useJournalSettings } from './common';
import { foods, foodSources } from './foods';
import { lookupFood, normalizeBarcode } from './foodLookup';
import { micronutrients, foodDays, knownMicros } from './nutritionPro';
import { MenuPlanner } from './MenuPlanner';
import { matchesFood } from './menuPlan';
import { CaptureFood } from './CaptureFood';
import { latestPortion } from './foodCapture';
import { PlateEditor } from './PlateEditor';
import {
  descending, foodPortion, formatDate, groupDates, hideEnergy, recipeFood, totals,
  type Food, type JournalProfile, type MealEntry, type NutritionValues,
  type Recipe, type RecipeIngredient, type WaterEntry,
} from './model';

const standardMeals = ['Завтрак', 'Обед', 'Ужин', 'Перекус'];
const fields = [
  { key: 'kcal', label: 'Калории, ккал', max: 1000 },
  { key: 'protein', label: 'Белки, г', max: 100 },
  { key: 'fat', label: 'Жиры, г', max: 100 },
  { key: 'carbs', label: 'Углеводы, г', max: 100 },
  { key: 'fiber', label: 'Клетчатка, г', max: 100 },
] as const;
const views = [['diary', 'Дневник'], ['water', 'Вода'], ['products', 'Продукты'], ['recipes', 'Рецепты'], ['menu', 'Меню и покупки'], ['trends', 'История питания']] as const;
type View = typeof views[number][0];

export function Nutrition({ initial = 'diary', initialDate }: { initial?: View; initialDate?: string }) {
  const [view, setView] = useState<View>(initial);
  const [date, setDate] = useState(initialDate ?? today());
  const { settings, setSettings } = useJournalSettings();
  const profile = useCollection<JournalProfile>('profile')[0];
  const hidden = hideEnergy(profile, settings.hideCalories);
  const protectedMode = profile?.age === undefined || profile.age < 18;
  const products = useCollection<Food>('products');
  const meals = useCollection<MealEntry>('nutrition');
  const recipes = useCollection<Recipe>('recipes');
  const favorites = useCollection<Row>('foodFavorites');
  const catalog = [...products, ...foods];
  return <div className="stack journey">
    <div className="journey-tabs" role="group" aria-label="Разделы питания">
      {views.map(([key, label]) => <button key={key} type="button" className="btn" aria-pressed={key === view} onClick={() => setView(key)}>{label}</button>)}
    </div>
    {(view === 'diary' || view === 'water') && <div className="journey-date"><DateField value={date} onChange={setDate} /></div>}
    {view === 'diary' && <FoodDiary key={date} date={date} meals={meals} catalog={catalog} recipes={recipes} favorites={favorites} hideCalories={hidden} onProducts={() => setView('products')} />}
    {view === 'water' && <WaterDiary key={date} date={date} />}
    {view === 'products' && <ProductCatalog products={products} catalog={catalog} meals={meals} favorites={favorites} hideCalories={hidden} />}
    {view === 'recipes' && <RecipeBook catalog={catalog} recipes={recipes} hideCalories={hidden} />}
    {view === 'menu' && <MenuPlanner catalog={catalog} recipes={recipes} mealNames={settings.mealNames}/>}
    {view === 'trends' && <NutritionTrends meals={meals} hideCalories={hidden}/>}
    {view === 'diary' && <Section title="Отображение">
      {protectedMode ? <p className="muted">Калории скрыты для подростков и при неизвестном возрасте. Дневник не назначает энергетические цели.</p> :
      <JournalForm save={values => setSettings({ hideCalories: values.get('hide') === 'on' })}>
        <label className="journey-check"><input type="checkbox" name="hide" defaultChecked={hidden} /> Скрыть калории</label>
      </JournalForm>}
    </Section>}
  </div>;
}

function MacroLine({ value, hideCalories }: { value: NutritionValues; hideCalories: boolean }) {
  return <div className="journey-macros">
    {!hideCalories && <span><strong>{num.format(value.kcal)}</strong> ккал</span>}
    <span>Б <strong>{num.format(value.protein)}</strong> г</span>
    <span>Ж <strong>{num.format(value.fat)}</strong> г</span>
    <span>У <strong>{num.format(value.carbs)}</strong> г</span>
    {value.fiber !== undefined && <span>Клетчатка <strong>{num.format(value.fiber)}</strong> г</span>}
    {micronutrients.map(item => value[item.key] !== undefined && <span key={item.key}>{item.label} <strong>{num.format(value[item.key]!)}</strong> мг</span>)}
  </div>;
}

function FoodDiary({ date, meals, catalog, recipes, favorites, hideCalories, onProducts }: {
  date: string; meals: MealEntry[]; catalog: Food[]; recipes: Recipe[]; favorites: Row[]; hideCalories: boolean; onProducts: () => void;
}) {
  const [draft, setDraft] = useState<MealEntry | string | null>(null);
  const [plate, setPlate] = useState(false);
  const { settings, setSettings } = useJournalSettings();
  const entries = meals.filter(row => row.date === date);
  const categories = [...new Set([...standardMeals, ...(settings.mealNames ?? []), ...entries.map(entry => entry.meal)])];
  const priorDays = [...new Set(descending(meals).filter(entry => entry.date < date).map(entry => entry.date))].slice(0, 30);
  const [copied, setCopied] = useState('');
  const [copyBusy, setCopyBusy] = useState(false);
  async function copyDay() {
    if (copyBusy || !priorDays.length) return;
    if (entries.length && !window.confirm('Добавить записи из предыдущего дня к существующим?')) return;
    setCopyBusy(true);
    try {
      const selected = meals.filter(row => row.date === priorDays[0]);
      await writeRecords(selected.map(row => ({ collection: 'nutrition', row: { ...row, id: newId(), date } })));
      setCopied('Скопировано записей — ' + selected.length + '.');
    } catch (failure) { setCopied(message(failure)); } finally { setCopyBusy(false); }
  }
  const allFoods = [...recipes.map(recipeFood), ...catalog];
  const recent = [...new Set(descending(meals).map(row => row.productId).filter(Boolean))].slice(0, 8);
  return <>
    <Section title="Питание за день" actions={<>
      <button className="btn primary" type="button" onClick={() => { setPlate(false); setDraft(standardMeals[0]); }}>Добавить еду</button>
      <button className="btn" type="button" onClick={() => { setDraft(null); setPlate(true); }}>Фото блюда</button>
    </>}>
      {entries.length ? <><MacroLine value={totals(entries)} hideCalories={hideCalories} />
        {entries.some(row => row.estimated) && <p className="muted">В итог входят порции, внесённые приблизительно.</p>}
      </> : <Empty>Выберите продукт или блюдо, чтобы начать дневник.</Empty>}
      {priorDays.length > 0 && <button className="btn align-start" type="button" disabled={copyBusy} onClick={() => void copyDay()}>Повторить последний день · {formatDate(priorDays[0])}</button>}
      {copied && <p role="status" className="muted">{copied}</p>}
      {plate && draft === null && <PlateEditor catalog={allFoods} date={date} meals={categories} close={() => setPlate(false)}/>}
      {draft !== null && <MealEditor
        key={typeof draft === 'string' ? draft : draft.id}
        entry={typeof draft === 'string' ? undefined : draft} date={date}
        initialMeal={typeof draft === 'string' ? draft : draft.meal}
        categories={categories} catalog={allFoods} recent={recent} favorites={favorites} history={meals}
        hideCalories={hideCalories} onProducts={onProducts} close={() => setDraft(null)}
      />}
    </Section>
    {categories.map(category => {
      const portions = entries.filter(row => row.meal === category);
      return <Section key={category} title={category} actions={<button className="btn" type="button" onClick={() => setDraft(category)} aria-label={`Добавить еду · ${category}`}>Добавить</button>}>
        {portions.length === 0 && <p className="muted journey-note">Нет записей за этот день.</p>}
        {portions.map(entry => <div className="journey-list-row" key={entry.id}>
          <div className="stack">
            <strong>{entry.name} · {entry.estimated ? '≈ ' : ''}{num.format(entry.grams)} г</strong>
            {(entry.brand || entry.source) && <small className="muted">{[entry.brand, entry.source].filter(Boolean).join(' · ')}</small>}
            <MacroLine value={entry} hideCalories={hideCalories} />
            <SafePhoto src={entry.photo} alt="Фото блюда" />
          </div>
          <div className="journey-actions">
            <button type="button" className="btn" onClick={() => setDraft(entry)}>Изменить</button>
            <button type="button" className="btn" onClick={() => setDraft({ ...entry, id: newId() })}>Повторить запись</button>
            <Remove collection="nutrition" id={entry.id} />
          </div>
        </div>)}
      </Section>;
    })}
    {priorDays.length > 0 && <Section title="Повторить приём пищи">
      <JournalForm submit="Скопировать в выбранный день" save={async values => {
        const selected = meals.filter(entry => entry.date === stringValue(values, 'from') && entry.meal === stringValue(values, 'category'));
        if (!selected.length) throw new Error('В выбранном приёме пищи за эту дату нет записей.');
        await writeRecords(selected.map(entry => ({ collection: 'nutrition', row: { ...entry, id: newId(), date } })));
        setCopied(`Скопировано записей — ${selected.length}.`);
      }}>
        <div className="journey-fields">
          <label className="field">День из истории<select name="from">{priorDays.map(day => <option value={day} key={day}>{formatDate(day)} {day.slice(0, 4)}</option>)}</select></label>
          <label className="field">Приём пищи<select name="category">{[...new Set(meals.map(entry => entry.meal))].map(category => <option key={category}>{category}</option>)}</select></label>
        </div>
        {copied && <p className="muted" role="status">{copied}</p>}
      </JournalForm>
    </Section>}
    <Section title="Своя категория">
      <JournalForm submit="Добавить категорию" save={async values => {
        const name = stringValue(values, 'name');
        if (!name) throw new Error('Введите название категории.');
        if (categories.some(category => category.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'))) throw new Error('Такая категория уже есть.');
        await setSettings({ mealNames: [...(settings.mealNames ?? []), name] });
      }}>
        <label className="field">Название приёма пищи<input name="name" required maxLength={40} /></label>
      </JournalForm>
    </Section>
  </>;
}

function MealEditor({ entry, date, initialMeal, categories, catalog, recent, favorites, history, hideCalories, onProducts, close }: {
  entry?: MealEntry; date: string; initialMeal: string; categories: string[]; catalog: Food[]; recent: (string | undefined)[];
  favorites: Row[]; history: MealEntry[]; hideCalories: boolean; onProducts: () => void; close: () => void;
}) {
  const [valueDate, setValueDate] = useState(entry?.date ?? date);
  const [query, setQuery] = useState('');
  const [grams, setGrams] = useState(entry?.grams ?? 100);
  const [photo, setPhoto] = useState(entry?.photo);
  const [captured, setCaptured] = useState(false);
  const [estimated, setEstimated] = useState(entry?.estimated ?? false);
  const [food, setFood] = useState<Food | undefined>(entry ? {
    id: entry.productId || entry.id, name: entry.name, brand: entry.brand, source: entry.source, ...foodPortion(entry, entry.grams > 0 ? 10000 / entry.grams : 0),
  } : undefined);
  function choose(next: Food | undefined, fromCapture = false) {
    setFood(next);
    setCaptured(fromCapture);
    setGrams(next ? latestPortion(history, next.id, valueDate) ?? 100 : 100);
  }
  const choices = catalog.map(item => captured && food?.id === item.id ? food : item).filter(item => matchesFood(item,query));
  choices.sort((a, b) => productRank(b.id, recent, favorites) - productRank(a.id, recent, favorites));
  return <div className="journey-inset stack">
    <h3>{entry ? 'Изменить запись о питании' : 'Записать еду'}</h3>
    {!entry && <CaptureFood catalog={catalog} select={next => choose(next, true)}/>}
    <JournalForm submit={entry ? 'Сохранить запись' : 'Добавить в дневник'} onClose={close} save={async values => {
      if (!food || !Number.isFinite(grams) || grams <= 0 || grams > 20000) throw new Error('Выберите продукт и укажите массу порции.');
      const row: MealEntry = {
        id: entry?.id ?? newId(), date: valueDate, meal: stringValue(values, 'meal'), name: food.name,
        productId: food.id, brand: food.brand, source: food.source, grams, photo, estimated, loggedAt: entry?.loggedAt ?? Date.now(), ...foodPortion(food, grams),
      };
      if (captured && !catalog.some(item => item === food)) await writeRecords([{ collection: 'products', row: food }, { collection: 'nutrition', row }]);
      else await putRecord('nutrition', row);
      close();
    }}>
      {!entry && <div className="pill-list">{choices.filter(item => productRank(item.id, recent, favorites) > 0).slice(0, 6).map(item => <button key={item.id} type="button" className={'chip' + (food?.id === item.id ? ' selected' : '')} onClick={() => choose(item)}>{item.name}</button>)}</div>}
      {!entry && <label className="field">Поиск по продуктам, рецептам и штрихкодам
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
      </label>}
      {!entry && <label className="field">Продукт
        <select required value={food?.id ?? ''} onChange={event => choose(catalog.find(item => item.id === event.target.value))}>
          <option value="">Выбрать продукт</option>
          {food && !choices.slice(0, 25).some(item => item.id === food.id) && <option value={food.id}>{food.name}</option>}
          {choices.slice(0, 25).map(item => <option value={item.id} key={item.id}>{item.name}{item.brand ? ' · ' + item.brand : ''}</option>)}
        </select>
      </label>}
      {!entry && !choices.length && <button className="btn journey-fit" type="button" onClick={onProducts}>Создать свой продукт</button>}
      {entry && <p>{entry.name}</p>}
      <div className="journey-fields">
        <DateField value={valueDate} onChange={setValueDate} />
        <label className="field">Приём пищи<select name="meal" defaultValue={initialMeal}>{categories.map(category => <option key={category}>{category}</option>)}</select></label>
        <label className="field">Масса порции, г<input type="number" step="0.1" min="0.1" max="20000" required value={grams || ''} onChange={event => setGrams(event.currentTarget.valueAsNumber || 0)} /></label>
      </div>
      {food && grams > 0 && <MacroLine value={foodPortion(food, grams)} hideCalories={hideCalories} />}
      <label className="journey-check"><input type="checkbox" checked={estimated} onChange={event => setEstimated(event.target.checked)}/>Масса указана приблизительно</label>
      <PhotoField image={photo} onChange={setPhoto} label="Фото блюда" capture />
    </JournalForm>
  </div>;
}

function productRank(id: string, recent: (string | undefined)[], favorites: Row[]) {
  return Number(favorites.some(row => row.id === id)) * 100 + (recent.includes(id) ? 20 - recent.indexOf(id) : 0);
}

function ProductCatalog({ products, catalog, meals, favorites, hideCalories }: { products: Food[]; catalog: Food[]; meals: MealEntry[]; favorites: Row[]; hideCalories: boolean }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState<Food | true | null>(null);
  const [notice, setNotice] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [preview, setPreview] = useState<Food | null>(null);
  const [limit, setLimit] = useState(30);
  async function onlineLookup() {
    if (lookupBusy) return;
    const barcode = normalizeBarcode(query);
    if (!barcode) { setNotice('Введите полный штрихкод с правильной контрольной цифрой.'); return; }
    setLookupBusy(true); setPreview(null); setNotice('');
    try { setPreview(await lookupFood(barcode)); }
    catch (failure) { setNotice(failure instanceof TypeError ? 'Не удалось связаться с открытым каталогом. Проверьте интернет или внесите продукт вручную.' : message(failure)); }
    finally { setLookupBusy(false); }
  }
  const recent = [...new Set(descending(meals).map(row => row.productId).filter(Boolean))].slice(0, 20);
  const matches = catalog.filter(item => {
    return matchesFood(item,query) &&
      (filter !== 'favorite' || favorites.some(row => row.id === item.id)) &&
      (filter !== 'recent' || recent.includes(item.id)) &&
      (filter !== 'mine' || products.some(row => row.id === item.id));
  });
  if (filter === 'recent') matches.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id));
  const availableDetector = (globalThis as typeof globalThis & {
    BarcodeDetector?: new (options: { formats: string[] }) => { detect(image: ImageBitmap): Promise<{ rawValue: string }[]> };
  }).BarcodeDetector;
  return <Section title="Каталог продуктов" actions={<button className="btn primary" onClick={() => setEditing(true)}>Свой продукт</button>}>
    {editing && <ProductEditor key={editing === true ? 'new' : editing.id} item={editing === true ? undefined : editing} catalog={catalog} close={() => setEditing(null)} initialBarcode={editing === true && /^\d{8,14}$/.test(query) ? query : undefined} />}
    <div className="journey-fields">
      <label className="field">Название или штрихкод<input type="search" disabled={lookupBusy || scanBusy} value={query} onChange={event => { setQuery(event.target.value); setLimit(30); setPreview(null); }} /></label>
      <label className="field">Показать<select value={filter} onChange={event => { setFilter(event.target.value); setLimit(30); }}>
        <option value="all">Все продукты</option><option value="favorite">Избранное</option><option value="recent">Недавние</option><option value="mine">Мои продукты</option>
      </select></label>
    </div>
    {availableDetector && <label className="field">Сканировать штрихкод с фото
      <input type="file" accept="image/*" capture="environment" disabled={scanBusy || lookupBusy} onChange={async event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file) return;
        setScanBusy(true);
        setNotice('');
        try {
          if (file.size > 12 * 1024 * 1024) throw new Error('Фото слишком большое. Попробуйте снимок до 12 МБ.');
          const bitmap = await createImageBitmap(file);
          try {
            const results = await new availableDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] }).detect(bitmap);
            const codes=[...new Set(results.map(r=>normalizeBarcode(r.rawValue)).filter((code):code is string=>!!code))];
            if (codes.length!==1) throw new Error(codes.length?'В кадре несколько штрихкодов. Сфотографируйте один.':'Не найден штрихкод с правильной контрольной цифрой. Попробуйте другое фото или введите цифры вручную.');
            setQuery(codes[0]);
            setFilter('all'); setLimit(30); setPreview(null);
            setNotice('Штрихкод распознан. Проверьте локальный результат или нажмите поиск онлайн.');
          } finally { bitmap.close(); }
        } catch (failure) { setNotice(message(failure)); }
        finally { setScanBusy(false); }
      }} />
    </label>}
    {!availableDetector && <p className="muted">Камера для распознавания недоступна на этом устройстве. Введите штрихкод вручную.</p>}
    <div className="journey-inset stack">
      <h3>Открытый каталог по штрихкоду</h3>
      <p className="muted">Поиск необязателен. Только после нажатия кнопки штрихкод отправляется Open Food Facts; сервис видит сетевой IP. Дневник, профиль и фотографии не отправляются.</p>
      <button className="btn align-start" type="button" disabled={scanBusy || lookupBusy || !normalizeBarcode(query)} onClick={() => void onlineLookup()}>{lookupBusy ? 'Поиск…' : 'Найти в Open Food Facts'}</button>
      {preview && <div className="stack"><strong>{preview.name}</strong><p className="muted">{preview.brand} · {preview.barcode} · на 100 г</p>
        <MacroLine value={preview} hideCalories={hideCalories}/>
        <p>Проверьте значения и единицы по этикетке. Записи открытого каталога могут быть неполными или неточными.</p>
        <a href={'https://world.openfoodfacts.org/product/' + preview.barcode} target="_blank" rel="noreferrer">Источник: Open Food Facts (ODbL)</a>
        <button className="btn primary align-start" type="button" onClick={() => {
          const existing = products.find(item => item.barcode?.padStart(14, '0') === preview.barcode?.padStart(14, '0'));
          setEditing(existing ?? preview); setPreview(null);
        }}>Проверить и сохранить локально</button>
      </div>}
    </div>
    {notice && <p aria-live="polite" className="muted">{notice}</p>}
    {!matches.length && <Empty>Нет совпадений. Можно создать свой продукт по этикетке.</Empty>}
    <p className="muted">Найдено: {matches.length} · Локальная база: {catalog.length}</p>
    {matches.slice(0, limit).map(item => {
      const marked = favorites.some(row => row.id === item.id);
      const custom = products.some(row => row.id === item.id);
      return <div className="journey-list-row" key={item.id}>
        <div className="stack">
          <strong>{item.name}</strong>
          <small className="muted">{[item.brand, item.barcode, item.source, 'на 100 г'].filter(Boolean).join(' · ')}</small>
          <MacroLine value={item} hideCalories={hideCalories} />
          {item.id.startsWith('fdc:')&&<a href={'https://fdc.nal.usda.gov/food-details/'+item.id.slice(4)+'/nutrients'} target="_blank" rel="noreferrer">Запись USDA FDC</a>}
        </div>
        <div className="journey-actions">
          <button type="button" className="btn" aria-pressed={marked} onClick={async () => {
            try {
              if (marked) await deleteRecord('foodFavorites', item.id);
              else await putRecord('foodFavorites', { id: item.id });
            } catch (failure) { setNotice(message(failure)); }
          }}>{marked ? 'В избранном' : 'В избранное'}</button>
          {custom && <><button type="button" className="btn" onClick={() => setEditing(item)}>Изменить</button><Remove collection="products" id={item.id} /></>}
        </div>
      </div>;
    })}
    {matches.length > limit && <button type="button" className="btn" onClick={() => setLimit(old => old + 30)}>Показать ещё</button>}
    <details className="journey-details">
      <summary>Источники справочных данных</summary>
      <p className="muted">Данные FDA округлены в исходной таблице и пересчитаны на 100 г. Новые записи FDC — исторические справочные образцы USDA, а не характеристики конкретной упаковки. Сухой и приготовленный вес не взаимозаменяемы. Для упакованных продуктов используйте этикетку.</p>
      <ul>{foodSources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.name}</a></li>)}</ul>
    </details>
  </Section>;
}

function ProductEditor({ item, catalog, close, initialBarcode }: { item?: Food; catalog: Food[]; close: () => void; initialBarcode?: string }) {
  return <div className="journey-inset stack">
    <h3>{item ? 'Изменить продукт' : 'Новый продукт'}</h3>
    <JournalForm onClose={close} save={async values => {
      const name = stringValue(values, 'name');
      const barcode = stringValue(values, 'barcode');
      if (!name) throw new Error('Введите название продукта.');
      if (barcode && catalog.some(food => food.id !== item?.id && food.barcode && (food.barcode === barcode || (normalizeBarcode(barcode) && normalizeBarcode(food.barcode) && food.barcode.padStart(14, '0') === barcode.padStart(14, '0'))))) throw new Error('В каталоге уже есть продукт с этим штрихкодом.');
      const kcal = numberValue(values, 'kcal');
      const protein = numberValue(values, 'protein');
      const fat = numberValue(values, 'fat');
      const carbs = numberValue(values, 'carbs');
      if (kcal === undefined || protein === undefined || fat === undefined || carbs === undefined) throw new Error('Укажите калории, белки, жиры и углеводы с этикетки.');
      await putRecord<Food>('products', {
        id: item?.id ?? newId(), name, brand: stringValue(values, 'brand') || undefined,
        barcode: barcode || undefined, source: item?.source, kcal, protein, fat, carbs, fiber: numberValue(values, 'fiber'),
        calciumMg: numberValue(values, 'calciumMg'), ironMg: numberValue(values, 'ironMg'),
      });
      close();
    }}>
      <div className="journey-fields">
        <label className="field">Название продукта<input name="name" required maxLength={100} defaultValue={item?.name} /></label>
        <label className="field">Производитель<input name="brand" maxLength={100} defaultValue={item?.brand} /></label>
        <label className="field">Штрихкод<input name="barcode" inputMode="numeric" pattern="[0-9]{8,14}" defaultValue={item?.barcode ?? initialBarcode} maxLength={14} /></label>
      </div>
      <p className="muted journey-note">Пищевая ценность на 100 г. {item?.source && 'Источник: ' + item.source + '. Сверьте с упаковкой.'}</p>
      <div className="journey-fields">
        {fields.map(field => <label className="field" key={field.key}>{field.label}
          <input name={field.key} type="number" step="any" min="0" max={field.max} required={field.key !== 'fiber'} defaultValue={item?.[field.key]} />
        </label>)}
        {micronutrients.map(field => <label className="field" key={field.key}>{field.label}, мг (если известен)<input name={field.key} type="number" step="any" min="0" max={field.max} defaultValue={item?.[field.key]}/></label>)}
      </div>
    </JournalForm>
  </div>;
}

function RecipeBook({ catalog, recipes, hideCalories }: { catalog: Food[]; recipes: Recipe[]; hideCalories: boolean }) {
  const [editing, setEditing] = useState<Recipe | true | null>(null);
  return <Section title="Мои рецепты" actions={<button className="btn primary" onClick={() => setEditing(true)}>Создать рецепт</button>}>
    {editing && <RecipeEditor key={editing === true ? 'new' : editing.id} recipe={editing === true ? undefined : editing} catalog={catalog} close={() => setEditing(null)} />}
    {!recipes.length && !editing && <Empty>Добавьте ингредиенты и укажите массу готового блюда для расчёта порций.</Empty>}
    {recipes.map(recipe => <div className="journey-list-row" key={recipe.id}>
      <div className="stack">
        <strong>{recipe.name} · {num.format(recipe.yieldGrams)} г</strong>
        <small className="muted">На 100 г готового блюда</small>
        <MacroLine value={recipeFood(recipe)} hideCalories={hideCalories} />
        <details className="journey-details">
          <summary>Состав</summary>
          <ul>{recipe.ingredients.map(({ food, grams }, index) => <li key={food.id + index}>{food.name} — {num.format(grams)} г</li>)}</ul>
          {recipe.notes && <p>{recipe.notes}</p>}
        </details>
      </div>
      <div className="journey-actions"><button className="btn" onClick={() => setEditing(recipe)}>Изменить</button><Remove collection="recipes" id={recipe.id} /></div>
    </div>)}
  </Section>;
}

function RecipeEditor({ recipe, catalog, close }: { recipe?: Recipe; catalog: Food[]; close: () => void }) {
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>(recipe?.ingredients ?? []);
  const [product, setProduct] = useState('');
  const [grams, setGrams] = useState(100);
  const [ingredientQuery,setIngredientQuery]=useState('');
  const weight = ingredients.reduce((sum, item) => sum + item.grams, 0);
  function addIngredient() {
    const food = catalog.find(item => item.id === product);
    if (!food || !Number.isFinite(grams) || grams <= 0 || grams > 20000 || ingredients.length>=100) return;
    setIngredients(current => [...current, { food, grams }]);
    setProduct('');
    setGrams(100);
  }
  return <div className="journey-inset stack">
    <h3>{recipe ? 'Изменить рецепт' : 'Новый рецепт'}</h3>
    <JournalForm onClose={close} save={async values => {
      const name = stringValue(values, 'name');
      if (!name || !ingredients.length) throw new Error('Название и хотя бы один ингредиент обязательны.');
      const yieldGrams=numberValue(values,'yield')??weight;
      if(!Number.isFinite(yieldGrams)||yieldGrams<.1||yieldGrams>100000)throw new Error('Проверьте итоговую массу блюда.');
      await putRecord<Recipe>('recipes', { id: recipe?.id ?? newId(), name, yieldGrams, notes: stringValue(values, 'notes'), ingredients });
      close();
    }}>
      <label className="field">Название блюда<input name="name" required maxLength={100} defaultValue={recipe?.name} /></label>
      <label className="field">Поиск ингредиентов<input type="search" value={ingredientQuery} onChange={e=>setIngredientQuery(e.target.value)}/></label>
      <div className="journey-fields">
        <label className="field">Ингредиент<select value={product} onChange={event => setProduct(event.target.value)}>
          <option value="">Выбрать продукт</option>
          {catalog.filter(item => item.id===product||matchesFood(item,ingredientQuery)).map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select></label>
        <label className="field">Масса ингредиента, г<input type="number" min="0.1" max="20000" step="0.1" value={grams || ''} onChange={event => setGrams(event.currentTarget.valueAsNumber || 0)} /></label>
      </div>
      <button className="btn journey-fit" disabled={!product || grams <= 0 || grams > 20000 || ingredients.length >= 100} type="button" onClick={addIngredient}>Добавить ингредиент</button>
      {ingredients.map(({ food, grams: amount }, index) => <div className="journey-list-row" key={food.id + index}>
        <span>{food.name} · {num.format(amount)} г</span>
        <button className="btn" type="button" onClick={() => setIngredients(current => current.filter((_, position) => position !== index))}>Убрать</button>
      </div>)}
      <label className="field">Итоговая масса готового блюда, г<input name="yield" type="number" min="0.1" max="100000" step="0.1" placeholder={weight ? String(weight) : undefined} defaultValue={recipe?.yieldGrams} /></label>
      <label className="field">Заметки к рецепту<textarea name="notes" maxLength={2000} defaultValue={recipe?.notes} /></label>
    </JournalForm>
  </div>;
}

function WaterDiary({ date }: { date: string }) {
  const water = useCollection<WaterEntry>('water');
  const { settings, setSettings } = useJournalSettings();
  const [editing, setEditing] = useState<WaterEntry | true | null>(null);
  const [notice, setNotice] = useState('');
  const entries = water.filter(entry => entry.date === date);
  const dailyTotal = entries.reduce((sum, entry) => sum + entry.ml, 0);
  const points = [...groupDates(descending(water)).entries()].reverse().map(([day, rows]) => ({ date: day, value: rows.reduce((sum, row) => sum + row.ml, 0) }));
  async function add(ml: number) {
    try { await putRecord<WaterEntry>('water', { id: newId(), date, ml }); setNotice(`Добавлено ${ml} мл.`); }
    catch (failure) { setNotice(message(failure)); }
  }
  return <>
    <Section title="Вода за день" actions={<button className="btn" onClick={() => setEditing(true)}>Свой объём</button>}>
      <div className="journey-water-value">{entries.length ? num.format(dailyTotal) + ' мл' : 'Нет записей'}</div>
      {!!settings.waterGoal && <div className="stack">
        <span className="muted">Моя цель · {num.format(settings.waterGoal)} мл</span>
        <progress className="journey-progress" aria-label="Вода к личной цели" value={Math.min(settings.waterGoal, dailyTotal)} max={settings.waterGoal} />
      </div>}
      <div className="journey-actions">{[150, 250, 500].map(amount => <button className="btn" key={amount} onClick={() => void add(amount)}>+{amount} мл</button>)}</div>
      {notice && <p className="muted" role="status">{notice}</p>}
      {editing && <JournalForm key={editing === true ? 'new' : editing.id} onClose={() => setEditing(null)} save={async values => {
        const ml = numberValue(values, 'ml');
        if (!ml || ml < 1 || ml > 5000) throw new Error('Укажите объём порции от 1 до 5000 мл.');
        await putRecord<WaterEntry>('water', { id: editing === true ? newId() : editing.id, date, ml });
        setEditing(null);
      }}>
        <label className="field">Объём, мл<input name="ml" type="number" min="1" max="5000" step="1" required defaultValue={editing === true ? undefined : editing.ml} /></label>
      </JournalForm>}
      {entries.map(entry => <div className="journey-list-row" key={entry.id}>
        <strong>{num.format(entry.ml)} мл</strong>
        <div className="journey-actions"><button className="btn" onClick={() => setEditing(entry)}>Изменить</button><Remove collection="water" id={entry.id} /></div>
      </div>)}
    </Section>
    <Section title="Динамика воды"><Spark points={points} label="Объём за день" format={value => num.format(value) + ' мл'} /></Section>
    <Section title="Личная цель">
      <JournalForm save={values => setSettings({ waterGoal: numberValue(values, 'goal') })}>
        <label className="field">Цель, мл в день<input name="goal" type="number" min="1" max="15000" step="1" placeholder="По желанию" defaultValue={settings.waterGoal} /></label>
        <small className="muted">Оставьте поле пустым, чтобы убрать цель.</small>
      </JournalForm>
    </Section>
  </>;
}


function NutritionTrends({ meals, hideCalories }: { meals: MealEntry[]; hideCalories: boolean }) {
  const [period, setPeriod] = useState(7);
  const days = foodDays(meals, today(), period);
  const logged = days.filter(day => day.entries.length);
  const rows = logged.flatMap(day => day.entries);
  return <Section title="История питания">
    <div className="pill-list">{[7, 14, 30].map(count => <button type="button" key={count} className={'chip' + (period === count ? ' selected' : '')} aria-pressed={period === count} onClick={() => setPeriod(count)}>{count} дней</button>)}</div>
    <p>Дней с записями: {logged.length} из {period}. Отсутствие записи не означает отсутствие еды.</p>
    <div className="nutrition-calendar" aria-label="Дни с записями">{days.map(day => <span className={day.entries.length ? 'logged' : ''} key={day.date} title={day.date + ' · ' + (day.entries.length ? day.meals + ' категорий' : 'нет записей')} aria-label={day.date + ': ' + (day.entries.length ? 'есть записи' : 'нет записей')}>{day.date.slice(-2)}</span>)}</div>
    {logged.length > 0 && <>
      <Spark points={logged.map(day => ({ date: day.date, value: day.meals }))} label="Категории приёмов пищи с записями"/>
      {!hideCalories && <Spark points={logged.map(day => ({ date: day.date, value: totals(day.entries).kcal }))} label="Записанная энергия, ккал"/>}
      <h3>Микроэлементы по известным значениям</h3>
      {knownMicros(rows).map(item => <div key={item.key} className="journey-inset"><strong>{item.label}</strong><p>{item.known ? num.format(item.total) + ' мг · известно для ' + item.known + ' из ' + item.entries + ' записей' : 'Данных нет'}</p></div>)}
      <p className="muted">Суммы относятся только к внесённым продуктам и не оценивают достаточность питания. Пропущенные значения не считаются нулём.</p>
    </>}
  </Section>;
}

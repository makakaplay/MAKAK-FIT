import { useState } from 'react';
import { newId, writeRecords } from '../store';
import { JournalForm, PhotoField, stringValue } from './common';
import { matchesFood } from './menuPlan';
import { foodPortion } from './model';
import type { Food, MealEntry } from './model';

type Ingredient = { id: string; query: string; food?: Food; grams: string };
const ingredient = (): Ingredient => ({ id: newId(), query: '', grams: '' });

export function PlateEditor({ catalog, date, meals, close }: { catalog: Food[]; date: string; meals: string[]; close: () => void }) {
  const [photo, setPhoto] = useState<string>();
  const [ingredients, setIngredients] = useState(() => [ingredient()]);
  const [estimated, setEstimated] = useState(true);
  const update = (id: string, patch: Partial<Ingredient>) => setIngredients(previous => previous.map(item => item.id === id ? { ...item, ...patch } : item));

  return <div className="journey-inset stack">
    <h3>Состав блюда</h3>
    <PhotoField image={photo} onChange={setPhoto} label="Снять или выбрать фото блюда" capture/>
    <p className="muted">Укажите продукты с фото и массу каждой порции. Добавьте масло, соус и напиток, если они были.</p>
    <JournalForm submit="Записать блюдо" onClose={close} save={async form => {
      const loggedAt = Date.now();
      const meal = stringValue(form, 'meal');
      const rows = ingredients.map(({ food, grams }, index): MealEntry => {
        const mass = Number(grams);
        if (!food || !Number.isFinite(mass) || mass <= 0 || mass > 20000) throw new Error('Проверьте продукт и массу каждой позиции.');
        return { id: newId(), date, meal, name: food.name, grams: mass, productId: food.id, brand: food.brand,
          source: food.source, loggedAt, estimated, photo: index === 0 ? photo : undefined, ...foodPortion(food, mass) };
      });
      await writeRecords(rows.map(row => ({ collection: 'nutrition', row })));
      close();
    }}>
      <label className="field">Приём пищи<select name="meal">{meals.map(meal => <option key={meal}>{meal}</option>)}</select></label>
      {ingredients.map((item, index) => {
        const choices = catalog.filter(food => matchesFood(food, item.query)).slice(0, 25);
        return <fieldset className="journey-inset stack" key={item.id}>
          <legend>Ингредиент {index + 1}</legend>
          <label className="field">Поиск ингредиента<input type="search" value={item.query} onChange={event => update(item.id, { query: event.target.value })}/></label>
          <label className="field">Продукт<select required value={item.food?.id ?? ''} onChange={event => update(item.id, { food: catalog.find(food => food.id === event.target.value) })}>
            <option value="">Выберите</option>
            {item.food && !choices.some(food => food.id === item.food?.id) && <option value={item.food.id}>{item.food.name}</option>}
            {choices.map(food => <option value={food.id} key={food.id}>{food.name}</option>)}
          </select></label>
          <label className="field">Масса ингредиента, г<input type="number" step="any" min="0.1" max="20000" required value={item.grams}
            onChange={event => update(item.id, { grams: event.target.value })}/></label>
          {ingredients.length > 1 && <button className="btn" type="button" onClick={() => setIngredients(previous => previous.filter(row => row.id !== item.id))}>Убрать ингредиент</button>}
        </fieldset>;
      })}
      <button className="btn" type="button" disabled={ingredients.length >= 30} onClick={() => setIngredients(previous => [...previous, ingredient()])}>Добавить ингредиент</button>
      <label className="journey-check"><input type="checkbox" checked={estimated} onChange={event => setEstimated(event.target.checked)}/>Масса указана приблизительно</label>
    </JournalForm>
  </div>;
}

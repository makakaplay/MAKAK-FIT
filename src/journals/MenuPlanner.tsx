import {useMemo,useRef,useState} from 'react';
import {deleteRecord,newId,patchRecord,putRecord,today,useCollection,writeRecords} from '../store';
import {Empty,JournalForm,Section,message,stringValue} from './common';
import {formatDate,recipeFood,type Food,type Recipe} from './model';
import {isMealPlan,isShoppingItem,mealPlanSchema,shoppingSchema,matchesFood,normalText,shiftDate,shoppingNames,type MealPlan,type ShoppingItem} from './menuPlan';

const meals=['Завтрак','Обед','Ужин','Перекус'];
export function MenuPlanner({catalog,recipes,mealNames=[]}:{catalog:Food[];recipes:Recipe[];mealNames?:string[]}){
  const rows=useCollection('recommendations');
  const plans=rows.filter(isMealPlan);
  const items=rows.filter(isShoppingItem);
  const [start,setStart]=useState(today());
  const [draft,setDraft]=useState<MealPlan|true|null>(null);
  const [query,setQuery]=useState('');
  const [foodId,setFoodId]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const op=useRef(false);
  const dates=useMemo(()=>Array.from({length:7},(_,i)=>shiftDate(start,i)),[start]);
  const planned=plans.filter(p=>p.date>=start&&p.date<=dates[6]);
  const allFoods=[...recipes.map(recipeFood),...catalog];
  const options=allFoods.filter(food=>matchesFood(food,query)).slice(0,40);
  const selected=allFoods.find(f=>f.id===foodId);
  const categories=[...new Set([...meals,...mealNames,...plans.map(p=>p.meal)])];
  async function run(action:()=>Promise<void>){
    if(op.current)return;
    op.current=true;setBusy(true);setNotice('');
    try{await action()}catch(error){setNotice(message(error))}
    finally{op.current=false;setBusy(false)}
  }
  function edit(entry:MealPlan|true){
    setDraft(entry);setQuery('');setFoodId(entry===true?'':entry.foodId??'');
  }
  const editing=draft===true?undefined:draft??undefined;
  const suggestions=shoppingNames(planned,recipes,items);
  return <>
    <Section title="Меню на неделю" actions={<button className="btn primary" type="button" onClick={()=>edit(true)}>Добавить блюдо в план</button>}>
      <p className="muted">Планируйте обычные блюда и продукты. Это идеи для будущих приёмов пищи, а не ограничения, расчёт калорий или записи о том, что уже съедено.</p>
      <div className="row menu-week-nav"><button type="button" className="btn" aria-label="Предыдущая неделя меню" onClick={()=>setStart(shiftDate(start,-7))}>←</button><label className="field">Начало недели<input type="date" value={start} onChange={e=>{if(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))setStart(e.target.value)}}/></label><button type="button" className="btn" aria-label="Следующая неделя меню" onClick={()=>setStart(shiftDate(start,7))}>→</button><button type="button" className="btn" onClick={()=>setStart(today())}>Сегодня</button></div>
      {draft&&<div className="journey-inset stack"><h3>{editing?'Редактировать блюдо':'Новое блюдо'}</h3>
        <JournalForm key={editing?.id??'new'} submit="Сохранить в меню" onClose={()=>setDraft(null)} save={async values=>{
          const row=mealPlanSchema.parse({id:editing?.id??newId(),kind:'meal-plan',date:stringValue(values,'date'),meal:stringValue(values,'meal'),name:selected?.name??stringValue(values,'name'),foodId:selected?.id,note:stringValue(values,'note')});
          await putRecord('recommendations',row);setDraft(null);
          if(row.date<start||row.date>dates[6])setStart(row.date);
        }}>
          <div className="journey-fields">
            <label className="field">Дата блюда<input name="date" type="date" required defaultValue={editing?.date??start}/></label>
            <label className="field">Приём пищи в плане<select name="meal" defaultValue={editing?.meal??meals[0]}>{categories.map(m=><option key={m}>{m}</option>)}</select></label>
          </div>
          <label className="field">Поиск блюда или продукта<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
          <label className="field">Из каталога (необязательно)<select value={selected?.id??''} onChange={e=>setFoodId(e.target.value)}><option value="">Ввести название вручную</option>{selected&&!options.some(f=>f.id===selected.id)&&<option value={selected.id}>{selected.name}</option>}{options.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
          {!selected&&<label className="field">Название блюда<input name="name" required maxLength={100} defaultValue={editing?.name}/></label>}
          <label className="field">Заметка<textarea name="note" maxLength={500} defaultValue={editing?.note}/></label>
        </JournalForm></div>}
      <div className="menu-week-grid">{dates.map(date=><article className="menu-day stack" key={date}><h3>{formatDate(date)}{date===today()?' · Сегодня':''}</h3>
        {planned.filter(p=>p.date===date).length===0?<small className="muted">Без запланированных блюд</small>:planned.filter(p=>p.date===date).map(p=><div className="menu-meal" key={p.id}><small className="muted">{p.meal}</small><strong>{p.name}</strong>{p.note&&<p>{p.note}</p>}<div className="row"><button type="button" className="btn" onClick={()=>edit(p)}>Изменить</button><button type="button" className="btn danger" disabled={busy} onClick={()=>{if(window.confirm('Удалить блюдо из плана?'))void run(()=>deleteRecord('recommendations',p.id))}}>Убрать</button></div></div>)}
      </article>)}</div>
    </Section>
    <Section title="Список покупок">
      <p className="muted">Из меню можно добавить продукты и состав сохранённых рецептов. Количество покупок укажите самостоятельно. Повторный импорт не дублирует уже существующие позиции.</p>
      <button type="button" className="btn primary align-start" disabled={busy||!suggestions.length} onClick={()=>void run(async()=>{
        const added=suggestions.map(name=>({collection:'recommendations',row:shoppingSchema.parse({id:newId(),kind:'shopping-item',name,quantity:'',checked:false})}));
        await writeRecords(added);setNotice('Добавлено позиций: '+added.length+'.');
      })}>Добавить из меню · {suggestions.length}</button>
      <JournalForm submit="Добавить покупку" save={async values=>{
        const row=shoppingSchema.parse({id:newId(),kind:'shopping-item',name:stringValue(values,'name'),quantity:stringValue(values,'quantity'),checked:false});
        if(items.some(i=>normalText(i.name)===normalText(row.name)))throw new Error('Такая позиция уже есть. Уточните количество в списке.');
        await putRecord('recommendations',row);setNotice('Позиция добавлена.');
      }}>
        <div className="journey-fields"><label className="field">Продукт для покупки<input name="name" required maxLength={100}/></label><label className="field">Количество (по желанию)<input name="quantity" maxLength={80} placeholder="Например, 1 упаковка"/></label></div>
      </JournalForm>
      {!items.length&&<Empty>Список пока пуст.</Empty>}
      <p className="muted">Куплено: {items.filter(i=>i.checked).length} из {items.length}</p>
      {[...items].sort((a,b)=>Number(a.checked)-Number(b.checked)||a.name.localeCompare(b.name,'ru')).map(item=><ShoppingRow key={item.id} item={item} busy={busy} run={run}/>)}
      <button type="button" className="btn align-start" disabled={busy||!items.some(i=>i.checked)} onClick={()=>{if(window.confirm('Убрать отмеченные покупки из списка?'))void run(()=>writeRecords([],items.filter(i=>i.checked).map(i=>({collection:'recommendations',id:i.id}))))}}>Убрать купленное</button>
      {notice&&<p role="status">{notice}</p>}
      <small className="muted">Меню и покупки хранятся локально и входят в полный архив данных. Они не добавляются в дневник автоматически.</small>
    </Section>
  </>;
}
function ShoppingRow({item,busy,run}:{item:ShoppingItem;busy:boolean;run:(action:()=>Promise<void>)=>Promise<void>}){
  const [quantity,setQuantity]=useState(item.quantity);
  const [pending,setPending]=useState(false);
  return <div className={'shopping-row'+(item.checked?' purchased':'')} aria-busy={pending||busy}>
    <label className="check"><input type="checkbox" checked={item.checked} disabled={busy||pending} onChange={e=>{const checked=e.target.checked;setPending(true);void run(()=>patchRecord<ShoppingItem>('recommendations',item.id,{checked})).finally(()=>setPending(false))}}/><strong>{item.name}</strong></label>
    {pending&&<small role="status" className="muted">Сохраняем отметку…</small>}
    <div className="row"><label className="field">Количество<input value={quantity} maxLength={80} onChange={e=>setQuantity(e.target.value)}/></label><button className="btn" type="button" disabled={busy||quantity.trim()===item.quantity} onClick={()=>void run(()=>patchRecord<ShoppingItem>('recommendations',item.id,{quantity:quantity.trim()}))}>Сохранить</button><button type="button" className="btn danger" aria-label={'Удалить покупку: '+item.name} disabled={busy} onClick={()=>void run(()=>deleteRecord('recommendations',item.id))}>×</button></div>
  </div>;
}

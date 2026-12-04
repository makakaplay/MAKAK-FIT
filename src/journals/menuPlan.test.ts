import {describe,it,expect} from 'vitest';
import {shoppingNames,matchesFood,mealPlanSchema,shoppingSchema,shiftDate} from './menuPlan';
import {foods} from './foods';
import type {MealPlan} from './menuPlan';
import type {Food,Recipe} from './model';
const food:Food={id:'a',name:'Зернёный творог',barcode:'4006381333931',protein:10,fat:2,carbs:4,kcal:80};
const recipe:Recipe={id:'r',name:'Блюдо',yieldGrams:100,ingredients:[{food,grams:100}]};
const plan:MealPlan={id:'p',kind:'meal-plan',date:'2026-03-05',meal:'Обед',name:'Блюдо',foodId:'recipe:r'};
describe('Nutrition planning',()=>{
  it('searches words and equivalent validated GTINs',()=>{
    expect(matchesFood(food,'творог зерненый')).toBe(true);
    expect(matchesFood(food,'04006381333931')).toBe(true);
    expect(matchesFood(food,'яблоко')).toBe(false);
  });
  it('expands recipe names without duplicate items or inferred quantities',()=>{
    expect(shoppingNames([plan,plan],[recipe],[])).toEqual([food.name]);
    expect(shoppingNames([plan],[recipe],[{id:'s',kind:'shopping-item',name:'зерненый  творог',quantity:'1 упаковка',checked:false}])).toEqual([]);
  });
  it('checks dates and stored row shapes',()=>{
    expect(shiftDate('2026-12-30',6)).toBe('2027-01-05');
    expect(mealPlanSchema.safeParse({...plan,date:'2026-02-31'}).success).toBe(false);
    expect(shoppingSchema.safeParse({id:'s',kind:'shopping-item',name:' ',quantity:'',checked:false}).success).toBe(false);
    expect(new Set(foods.map(f=>f.id)).size).toBe(foods.length);
    expect(foods.filter(f=>f.id.startsWith('fdc:'))).toHaveLength(32);
  });
});

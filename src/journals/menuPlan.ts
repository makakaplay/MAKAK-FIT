import {z} from 'zod';
import type { Food,Recipe } from './model';
import { normalizeBarcode } from './foodLookup';
export const mealPlanSchema=z.object({
  id:z.string().min(1).max(170),kind:z.literal('meal-plan'),date:z.iso.date(),
  meal:z.string().trim().min(1).max(40),name:z.string().trim().min(1).max(100),
  foodId:z.string().min(1).max(170).optional(),note:z.string().max(500).optional(),
});
export const shoppingSchema=z.object({
  id:z.string().min(1).max(170),kind:z.literal('shopping-item'),
  name:z.string().trim().min(1).max(100),quantity:z.string().max(80),checked:z.boolean(),
});
export type MealPlan=z.infer<typeof mealPlanSchema>;
export type ShoppingItem=z.infer<typeof shoppingSchema>;
export const isMealPlan=(value:unknown):value is MealPlan=>mealPlanSchema.safeParse(value).success;
export const isShoppingItem=(value:unknown):value is ShoppingItem=>shoppingSchema.safeParse(value).success;
export function normalText(text:string){return text.normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g,'е').trim().replace(/\s+/g,' ')}
export function matchesFood(food:Food,query:string){
  const q=normalText(query);
  if(!q)return true;
  const barcode=normalizeBarcode(query);
  if(barcode&&food.barcode&&normalizeBarcode(food.barcode)&&barcode.padStart(14,'0')===food.barcode.padStart(14,'0'))return true;
  const text=normalText([food.name,food.brand,food.barcode].filter(Boolean).join(' '));
  return q.split(' ').every(word=>text.includes(word));
}
export function shiftDate(date:string,days:number){
  const value=new Date(date+'T12:00:00Z');
  value.setUTCDate(value.getUTCDate()+days);
  return value.toISOString().slice(0,10);
}
// This is a household shopping aid, not a prescribed menu or portion target.
// Expand known recipe ingredients by name; never invent shopping quantities.
export function shoppingNames(plans:readonly MealPlan[],recipes:readonly Recipe[],existing:readonly ShoppingItem[]){
  const seen=new Set(existing.map(item=>normalText(item.name)));
  const result:string[]=[];
  for(const plan of plans){
    const recipe=recipes.find(r=>'recipe:'+r.id===plan.foodId);
    const names=recipe?recipe.ingredients.map(i=>i.food.name):[plan.name];
    for(const name of names){
      const label=name.trim().slice(0,100), key=normalText(label);
      if(!key||seen.has(key))continue;
      seen.add(key);result.push(label);
    }
  }
  return result;
}

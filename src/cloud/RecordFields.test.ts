import { expect, test } from 'vitest';
import type { Saved } from '../../supabase/functions/health/schema';
import { editData, editedDate } from './RecordFields';
import { localDateTime } from '../journals/model';

test('corrects meal macros, preserves provenance, and clears optional fields', () => {
  const form=new FormData();
  for (const [key,value] of Object.entries({
    name:'Овсянка',kcal:'240',protein:'8.5',fat:'0',carbs:'42',photo_estimate:'on',
    nutrition_source:'Этикетка',note:'Завтрак',sugar:'',
  })) form.set(key,value);
  const row={type:'meal',data:{name:'Круассан',kcal:360,sugar:25,photo_estimate:true}} as Saved;
  expect(editData(form,row)).toEqual({
    name:'Овсянка',kcal:240,protein:8.5,fat:0,carbs:42,photo_estimate:true,nutrition_source:'Этикетка',note:'Завтрак',
  });
});

test('preserves the original timestamp when the date input is untouched', () => {
  const original='2026-12-05T07:15:32+03:00';
  expect(editedDate(localDateTime(new Date(original)),original)).toBe(original);
});

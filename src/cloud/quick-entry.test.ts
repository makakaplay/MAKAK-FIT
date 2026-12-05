import { describe, expect, it } from 'vitest';
import { previewEntries, wallClock } from './quick-entry';

const profile={id:'88c0e0fc-01fd-45c5-882b-50c0d95ec16b',timezone:'Europe/Minsk',
  write:['body_weight','measurement','meal','water','sleep','workout','recovery','activity']};
const wall='2026-12-05T13:00';
const parse=(text:string, owner=profile)=>{
  let seq=0;
  return previewEntries(text,wall,owner,()=>'quick-test-'+ ++seq);
};

describe('Quick entry',()=>{
  it('converts comma decimals and litres, assigns all records to the selected profile',()=>{
    const result=parse('Вес 73,4 кг\nВыпил 0,5 л воды\nШаги 7 500');
    expect(result.map(row=>[row.type,row.data])).toEqual([
      ['body_weight',{value:73.4,unit:'kg'}],
      ['water',{ml:500,drink:'воды'}],
      ['activity',{steps:7500}],
    ]);
    expect(result.every(row=>row.profile_id===profile.id&&row.source==='manual'&&row.recorded_at==='2026-12-05T10:00:00.000Z')).toBe(true);
    expect(new Set(result.map(row=>row.idempotency_key)).size).toBe(3);
  });
  it('attributes overnight sleep to the selected wake-up date in the profile timezone',()=>{
    expect(parse('Сон с 23:30 до 07:15')[0]).toMatchObject({
      type:'sleep',recorded_at:'2026-12-05T04:15:00.000Z',
      data:{start:'2026-12-04T20:30:00.000Z',end:'2026-12-05T04:15:00.000Z',minutes:465},
    });
    expect(wallClock(new Date('2026-12-05T10:00:00Z'),'Europe/Minsk')).toBe(wall);
  });
  it('stores only nutrition values supplied and preserves approximate status',()=>{
    const rows=parse('Примерно завтрак: овсянка; 250 г; 310 ккал\nЕда: два яйца');
    expect(rows[0]).toMatchObject({confidence:'estimated',data:{name:'овсянка',grams:250,kcal:310}});
    expect(rows[1].data).toEqual({name:'два яйца',meal:'еда'});
  });
  it('preserves individual workout sets with the declared equipment and decimal weights',()=>{
    const [row]=parse('Жим лёжа (штанга): 62,5 кг на 12, 65 кг на 10');
    expect(row).toMatchObject({type:'workout',data:{exercises:[{equipment:'barbell',sets:[{load_kg:62.5,reps:12},{load_kg:65,reps:10}]}]}});
  });
  it('rejects unauthorized categories, incomplete lines and ambiguous reports before saving',()=>{
    expect(()=>parse('Выпил 500 мл воды',{...profile,write:[]})).toThrow('нет права записи');
    expect(()=>parse('Вес 73 кг\nВыпил 500 мл воды и 250 мл чая')).toThrow('Строка 2');
    expect(()=>parse('Выпил 12 л')).toThrow('Проверьте значения');
    expect(()=>parse('Сон 07:15–07:15')).toThrow('разные');
    expect(()=>parse('Вес -73 кг')).toThrow('не распознан');
  });
});

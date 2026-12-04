import {describe,it,expect} from 'vitest';
import {csvColumns,mappedTime,mapWearableRows,sourceOverview} from './wearableCsv';
describe('Mapped wearable CSV',()=>{
  it('requires an explicit offset for local time',()=>{
    expect(mappedTime('2026-03-05 08:00','+03:00')).toBe('2026-03-05T05:00:00.000Z');
    expect(()=>mappedTime('2026-03-05 08:00','')).toThrow();
  });
  it('converts selected units and keeps stable sample identities',async()=>{
    const table=csvColumns('time;mass\n2026-03-05 08:00;160\ninvalid;170');
    const config={key:'weight',unit:'lb',start:0,end:-1,value:1,offset:'+03:00',origin:'Test scale',source:'scale-file'};
    const result=await mapWearableRows(table,config);
    expect(result.records[0].value).toBeCloseTo(72.5747792);
    expect(result.skipped).toBe(1);
    expect((await mapWearableRows(table,config)).records[0].id).toBe(result.records[0].id);
    expect(sourceOverview(result.records)[0]).toMatchObject({source:'scale-file',origin:'Test scale',count:1});
  });
  it('does not turn a timestamp into a sleep interval',async()=>{
    const table=csvColumns('time;hours\n2026-03-05 08:00;8');
    await expect(mapWearableRows(table,{key:'sleep',unit:'h',start:0,end:-1,value:1,offset:'Z',origin:'Band',source:'mi-file'})).rejects.toThrow();
  });
});

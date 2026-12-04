import {describe,it,expect} from 'vitest';
import {csvHealth,jsonHealth,reviewHealth,appleDate,normalizeHealth,cleanAppleXml} from './healthImport';
const csv='id,category,start,end,value,unit,origin\n1,weight,2026-03-05T07:00:00Z,2026-03-05T07:00:00Z,72.5,kg,"Scale, Living room"';
describe('Wearable Connect',()=>{
  it('removes only the DOCTYPE, rejecting declared entities',()=>{
    expect(cleanAppleXml('<?xml version="1.0"?><!DOCTYPE HealthData><HealthData/>')).toBe('<?xml version="1.0"?><HealthData/>');
    expect(cleanAppleXml('<!DOCTYPE HealthData [<!ELEMENT HealthData ANY>]><HealthData/>')).toBe('<HealthData/>');
    expect(()=>cleanAppleXml('<!DOCTYPE HealthData [<!ENTITY x SYSTEM "file:///etc/passwd">]><HealthData/>')).toThrow();
  });
  it('handles quoted CSV and semicolon/decimal comma',()=>{
    expect(csvHealth(csv)[0]).toMatchObject({value:72.5,origin:'Scale, Living room'});
    expect(csvHealth('id;category;start;end;value;unit;origin\n1;weight;2026-03-05T07:00:00Z;2026-03-05T07:00:00Z;72,5;kg;Scale','scale-file')[0]).toMatchObject({source:'scale-file',value:72.5});
  });
  it('accepts JSON and validates units, bounds and dates',()=>{
    const r=csvHealth(csv)[0];
    expect(jsonHealth(JSON.stringify({records:[r]}),'huawei-file')[0].value).toBe(72.5);
    expect(()=>normalizeHealth('file',{...r,unit:'lb'})).toThrow();
    expect(()=>normalizeHealth('file',{...r,value:0})).toThrow();
    expect(appleDate('2026-03-05 07:00:00 +0300')).toBe('2026-03-05T04:00:00.000Z');
  });
  it('skips exact repeated samples, reports ID conflicts, preserves other origins',()=>{
    const r=csvHealth(csv)[0], different={...r,id:'file:weight:2',recordId:'2'}, conflict={...r,value:73};
    const other={...different,id:'file:weight:3',recordId:'3',origin:'Other scale'};
    const result=reviewHealth([r],[r,different,conflict,other]);
    expect(result).toMatchObject({duplicates:2,conflicts:1,rows:[other]});
  });
});

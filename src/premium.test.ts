import {describe,it,expect} from 'vitest';
import {presetOrder,restSound} from './premium';
import {contrast} from './design';
describe('Premium design',()=>{
  it('presets keep all known cards, without duplicates',()=>{
    expect(presetOrder('training',['weight','workouts','custom','workouts'])).toEqual(['workouts','weight','custom']);
    expect(presetOrder('recovery',['workouts','sleep','wellbeing'])).toEqual(['sleep','wellbeing','workouts']);
  });
  it('keeps new theme text and primary action contrast',()=>{
    for(const [bg,accent] of [['#192a35','#75e4c3'],['#33251f','#ffbb94']]){
      expect(contrast('#f8fafc',bg)).toBeGreaterThan(4.5);
      expect(contrast(accent,bg)).toBeGreaterThan(4.5);
      expect(contrast(accent,'#11101c')).toBeGreaterThan(4.5);
    }
  });
  it('uses a bounded sound preset and defaults safely',()=>{
    expect(restSound('soft')).toEqual({frequency:440,seconds:.18});
    expect(restSound('constructor')).toEqual(restSound(undefined));
  });
});

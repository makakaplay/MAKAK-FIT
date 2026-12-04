// Explicit per-exercise demonstrations; never substitute a generic movement
// for an exercise whose technique is not represented.
export type Point = readonly [number,number];
export type Pose = { shoulder:Point; hip:Point; elbow:Point; hand:Point; knee:Point; ankle:Point };
type Gear = 'none'|'bar-curl'|'bar-squat'|'goblet'|'dumbbell'|'hammer'|'bench'|'pullup'|'bar-floor'|'bar-row'|'db-bench'|'cable-high'|'rope-press';
type Region = 'chest'|'back'|'shoulder'|'biceps'|'triceps'|'core'|'glutes'|'quad'|'hamstrings'|'calf';
export type Demo = { id:string; view:'side'|'front'; start:Pose; end:Pose; gear:Gear; region:Region; secondary:Region[];
  moving:'hand'|'hip'|'shoulder'|'ankle'; cue:[string,string]; error:string; hold?:boolean };
const pose=(shoulder:Point,hip:Point,elbow:Point,hand:Point,knee:Point,ankle:Point):Pose=>({shoulder,hip,elbow,hand,knee,ankle});
const upright=pose([140,77],[160,142],[129,112],[126,146],[140,182],[140,222]);
const curlStart=pose([150,77],[150,142],[152,112],[152,146],[150,182],[150,222]);
const curlTop=pose([150,77],[150,142],[152,112],[164,80],[150,182],[150,222]);
const squatStart=pose([153,76],[150,142],[180,99],[212,100],[150,181],[150,220]);
const squatEnd=pose([159,119],[130,174],[190,127],[221,123],[168,184],[150,220]);
const dbCurl=(id:string,gear:Gear):Demo=>({id,view:'side',start:curlStart,end:curlTop,gear,region:'biceps',secondary:[],moving:'hand',
  cue:['Устойчивое положение, локти рядом с корпусом.','Согните локти, сохраняя неподвижными плечи.'],error:'Раскачивание туловища вместо сгибания локтей.'});
const squat=(id:string,gear:Gear):Demo=>{
  let start=squatStart,end=squatEnd;
  if(gear==='bar-squat'){
    start={...start,elbow:[125,98],hand:[145,71]};
    end={...end,elbow:[130,141],hand:[151,114]};
  }else if(gear==='goblet'){
    start={...start,elbow:[172,105],hand:[174,80]};
    end={...end,elbow:[178,145],hand:[181,119]};
  }
  return {id,view:'side',start,end,gear,region:'quad',secondary:['glutes','core'],moving:'hip',
    cue:['Стопы устойчивы, колени направлены по линии носков.','Сгибайте таз и колени одновременно; глубина индивидуальна.'],error:'Отрыв пяток или потеря контроля коленей.'};
};
export const demonstrations: Demo[]=[
  squat('body-squat','none'),squat('bar-squat','bar-squat'),squat('goblet-squat','goblet'),
  dbCurl('bar-curl','bar-curl'),dbCurl('db-curl','dumbbell'),dbCurl('hammer-curl','hammer'),
  {id:'db-lateral',view:'front',start:upright,end:pose([140,77],[160,142],[105,82],[72,83],[140,182],[140,222]),gear:'dumbbell',
    region:'shoulder',secondary:[],moving:'hand',cue:['Руки возле корпуса, локти слегка согнуты.','Поднимите руки в стороны до комфортной высоты.'],error:'Рывок корпусом и подъём плеч к ушам.'},
  {id:'push-up',view:'side',start:pose([205,146],[145,176],[207,182],[208,218],[105,193],[66,210]),
    end:pose([208,186],[144,195],[177,197],[208,218],[104,203],[66,210]),gear:'none',region:'chest',secondary:['triceps','core'],moving:'shoulder',
    cue:['Ладони под плечевым поясом, корпус устойчив.','Согните локти, опустите грудь в комфортной амплитуде.'],error:'Провисание таза и неконтролируемое падение вниз.'},
  {id:'bench-press',view:'side',start:pose([201,153],[137,153],[197,118],[193,83],[110,182],[111,220]),
    end:pose([201,153],[137,153],[171,171],[185,137],[110,182],[111,220]),gear:'bench',region:'chest',secondary:['triceps','shoulder'],moving:'hand',
    cue:['Лопатки и стопы устойчивы, гриф над плечевым поясом.','Опускайте гриф контролируемо к нижней части груди; пользуйтесь страховкой.'],error:'Отрыв таза от скамьи, резкое отбивание грифа от груди.'},
  {id:'bar-rdl',view:'side',start:pose([150,76],[150,142],[160,112],[165,147],[151,181],[151,220]),
    end:pose([188,119],[128,142],[185,155],[177,190],[155,181],[151,220]),gear:'bar-floor',region:'hamstrings',secondary:['glutes','core'],moving:'hand',
    cue:['Начните стоя, колени мягко согнуты.','Отведите таз назад, ведите гриф вдоль ног, остановитесь до потери контроля.'],error:'Округление спины ради большей глубины.'},
  {id:'bar-row',view:'side',start:pose([190,119],[130,143],[184,155],[181,190],[157,182],[152,220]),
    end:pose([190,119],[130,143],[156,115],[170,145],[157,182],[152,220]),gear:'bar-row',region:'back',secondary:['biceps','core'],moving:'hand',
    cue:['Наклон за счёт таза, корпус устойчив, руки вниз.','Ведите локти назад, тяните гриф к нижним рёбрам.'],error:'Разгибание корпуса на каждом повторении.'},
  {id:'pull-up',view:'front',start:pose([140,104],[160,169],[121,71],[105,38],[140,201],[140,235]),
    end:pose([140,57],[160,122],[106,68],[105,38],[140,163],[140,202]),gear:'pullup',region:'back',secondary:['biceps'],moving:'shoulder',
    cue:['Контролируемый вис, хват за перекладину.','Направьте локти вниз, поднимите корпус без маха.'],error:'Раскачивание ногами и резкое падение из верхней позиции.'},
  {id:'plank',view:'side',start:pose([207,177],[144,190],[207,212],[242,212],[104,200],[64,211]),
    end:pose([207,177],[144,190],[207,212],[242,212],[104,200],[64,211]),gear:'none',region:'core',secondary:['glutes'],moving:'hip',hold:true,
    cue:['Локти под плечами, опора на предплечья и носки.','Статическое положение: дышите свободно, сохраняйте линию корпуса.'],error:'Провисание поясницы, чрезмерный подъём таза или задержка дыхания.'},
  {id:'glute-bridge',view:'side',start:pose([216,205],[151,205],[184,217],[149,220],[108,172],[82,220]),
    end:pose([216,205],[157,175],[184,217],[149,220],[111,174],[82,220]),gear:'none',region:'glutes',secondary:['hamstrings'],moving:'hip',
    cue:['Стопы на полу, плечи и верх спины опираются на пол.','Поднимите таз, не переразгибая поясницу.'],error:'Переразгибание поясницы вместо разгибания таза.'},
  {id:'standing-calf',view:'side',start:pose([150,76],[150,142],[156,111],[158,145],[150,181],[150,220]),
    end:pose([161,65],[161,131],[167,100],[169,134],[161,171],[161,209]),gear:'none',region:'calf',secondary:[],moving:'ankle',
    cue:['Устойчивая опора, вес распределён по стопам.','Поднимите пятки контролируемо; сохраняйте опору передней частью стопы.'],error:'Пружинящие движения и завал стоп внутрь.'},
  {id:'db-standing-press',view:'front',start:pose([138,86],[160,148],[104,110],[101,73],[139,187],[139,225]),
    end:pose([138,86],[160,148],[132,50],[132,15],[139,187],[139,225]),gear:'dumbbell',region:'shoulder',secondary:['triceps','core'],moving:'hand',
    cue:['Гантели рядом с плечами, колени мягкие, рёбра над тазом.','Выжмите гантели вверх, сохраняя устойчивое положение туловища.'],error:'Усилие за счёт прогиба поясницы.'},
  {id:'dumbbell-bench',view:'side',start:pose([201,153],[137,153],[199,118],[196,82],[110,182],[111,220]),
    end:pose([201,153],[137,153],[179,181],[183,145],[110,182],[111,220]),gear:'db-bench',region:'chest',secondary:['triceps','shoulder'],moving:'hand',
    cue:['Лягте на скамью, устойчиво поставьте стопы, поднимите гантели над плечами.','Опускайте гантели по сторонам груди, сохраняя предплечья близкими к вертикали.'],error:'Опускание плеч ниже контролируемой амплитуды.'},
  {id:'db-rdl',view:'side',start:pose([151,76],[151,141],[162,111],[171,146],[152,181],[152,220]),
    end:pose([187,117],[127,142],[186,153],[180,189],[154,181],[152,220]),gear:'dumbbell',region:'hamstrings',secondary:['glutes','core'],moving:'hip',
    cue:['Гантели у бёдер, колени слегка согнуты.','Отведите таз назад, ведите гантели вдоль ног, затем выпрямитесь.'],error:'Приседание вместо движения таза назад.'},
  {id:'rope-pushdown',view:'side',start:pose([147,76],[143,143],[154,109],[185,95],[148,183],[148,222]),
    end:pose([147,76],[143,143],[154,109],[165,144],[148,183],[148,222]),gear:'rope-press',region:'triceps',secondary:[],moving:'hand',
    cue:['Держите локти рядом с корпусом, канат натянут.','Разогните локти, контролируя положение плеч, и плавно вернитесь.'],error:'Движение плечами вместо разгибания локтей.'},
  {id:'scapular-pullup',view:'front',start:pose([137,103],[160,166],[119,71],[105,38],[139,199],[139,233]),
    end:pose([137,98],[160,157],[118,69],[105,38],[139,190],[139,224]),gear:'pullup',region:'back',secondary:['shoulder'],moving:'shoulder',
    cue:['Повисните с прямыми локтями на устойчивой перекладине.','Опустите лопатки, немного приподняв корпус с прямыми руками.'],error:'Сгибание локтей или раскачивание корпуса.'},
  {id:'cable-high-row',view:'side',start:pose([133,79],[125,143],[168,81],[205,78],[136,182],[136,220]),
    end:pose([133,79],[125,143],[105,100],[139,98],[136,182],[136,220]),gear:'cable-high',region:'back',secondary:['shoulder','biceps'],moving:'hand',
    cue:['Установите блок чуть выше груди, вытяните руки вперёд.','Проведите локти назад, удерживая корпус устойчивым.'],error:'Рывок корпусом и подъём плеч к ушам.'},
  {id:'reverse-plank',view:'side',start:pose([113,155],[168,176],[104,188],[95,220],[202,194],[240,211]),
    end:pose([113,155],[168,176],[104,188],[95,220],[202,194],[240,211]),gear:'none',region:'core',secondary:['glutes','shoulder'],moving:'hip',hold:true,
    cue:['Ладони за корпусом, пятки на полу.','Поднимите таз, удерживайте корпус ровным и дышите свободно.'],error:'Запрокидывание головы и провисание таза.'},
  {id:'bear-plank',view:'side',start:pose([189,144],[126,147],[194,179],[196,217],[135,183],[108,214]),
    end:pose([189,144],[126,147],[194,179],[196,217],[135,183],[108,214]),gear:'none',region:'core',secondary:['shoulder','quad'],moving:'hip',hold:true,
    cue:['Кисти под плечами, колени согнуты, носки на полу.','Удерживайте колени приподнятыми и дышите ровно.'],error:'Раскачивание таза или задержка дыхания.'},
];
const byId=new Map(demonstrations.map(d=>[d.id,d]));
export function getDemo(id:string) { return byId.get(id); }
export const hasDemo=(id:string)=>byId.has(id);
export function samplePose(demo:Demo,phase:number):Pose {
  const t=Number.isFinite(phase)?Math.max(0,Math.min(1,phase)):0;
  const smooth=(1-Math.cos(Math.PI*t))/2;
  const at=(key:keyof Pose):Point=>[demo.start[key][0]+(demo.end[key][0]-demo.start[key][0])*smooth,demo.start[key][1]+(demo.end[key][1]-demo.start[key][1])*smooth];
  // Interpolate angle and segment length for rotational movements rather
  // than passing the wrist through the elbow along a straight chord.
  const orbit=(origin:Point,a:Point,b:Point):Point=>{
    if(smooth===0)return a;
    if(smooth===1)return b;
    const ax=a[0]-origin[0], ay=a[1]-origin[1], bx=b[0]-origin[0], by=b[1]-origin[1];
    const start=Math.atan2(ay,ax), finish=Math.atan2(by,bx);
    const delta=Math.atan2(Math.sin(finish-start),Math.cos(finish-start));
    const r=Math.hypot(ax,ay)+(Math.hypot(bx,by)-Math.hypot(ax,ay))*smooth;
    const angle=start+delta*smooth;
    return [origin[0]+r*Math.cos(angle),origin[1]+r*Math.sin(angle)];
  };
  const result={shoulder:at('shoulder'),hip:at('hip'),elbow:at('elbow'),hand:at('hand'),knee:at('knee'),ankle:at('ankle')};
  if(['bar-curl','db-curl','hammer-curl','rope-pushdown'].includes(demo.id))result.hand=orbit(result.elbow,demo.start.hand,demo.end.hand);
  if(demo.id==='db-lateral'){
    result.elbow=orbit(result.shoulder,demo.start.elbow,demo.end.elbow);
    const a=demo.start.hand.map((v,i)=>v-demo.start.elbow[i]+result.elbow[i]) as unknown as Point;
    const b=demo.end.hand.map((v,i)=>v-demo.end.elbow[i]+result.elbow[i]) as unknown as Point;
    result.hand=orbit(result.elbow,a,b);
  }
  return result;
}

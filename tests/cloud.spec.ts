import { test, expect, type Page } from '@playwright/test';
import { analyze, dayIn, recoveryScore, shiftDay } from '../supabase/functions/health/analytics';
import type { Input, Saved } from '../supabase/functions/health/schema';

const zone='Europe/Moscow';
const now=new Date('2026-12-06T10:00:00Z');
const owner='11111111-1111-4111-8111-111111111111';
const partner='22222222-2222-4222-8222-222222222222';
const categories=['body_weight','measurement','workout','meal','water','sleep','recovery','activity'];
const profiles=[
  {id:owner,name:'Алексей',own:true,timezone:zone,birth_date:null,read:categories,write:categories},
  {id:partner,name:'Марина',own:false,timezone:zone,birth_date:null,read:['water'],write:[]},
];
let sequence = 0;
const record = <K extends Input['type']>(type:K,data:Extract<Input,{type:K}>['data'],date:string, profile_id=owner):Saved => ({
  id:'00000000-0000-4000-8000-'+String(++sequence).padStart(12,'0'),
  type,data,profile_id,source:'chatgpt',confidence:'measured',idempotency_key:'seed-'+sequence,
  revision:1,recorded_at:date,created_at:date,updated_at:date,deleted_at:null,
}) as Saved;
function seeds() {
  const press=(load:number)=>({exercise_id:'bench',name:'Жим лёжа',equipment:'barbell' as const,mode:'load' as const,muscles:['грудь','трицепс','передняя дельта'],
    sets:[{kind:'warmup' as const,load_kg:35,reps:10},{kind:'work' as const,load_kg:load,reps:6,rpe:7,rir:2},{kind:'work' as const,load_kg:load,reps:6,rest_seconds:100}]});
  const data:Saved[]=[];
  for(let offset=0;offset<7;offset++){
    const date=shiftDay('2026-12-06',-offset);
    data.push(record('body_weight',{value:75.8+offset*.13,unit:'kg'},date+'T06:00:00Z'));
    data.push(record('sleep',{kind:'night',start:shiftDay(date,-1)+'T20:45:00Z',end:date+'T04:40:00Z',minutes:465-offset*11,quality:7},date+'T04:40:00Z'));
    data.push(record('meal',{name:'Завтрак с овсянкой',meal:'Завтрак',grams:310,kcal:525+offset*11,protein:24,fat:18,carbs:64,fiber:7,nutrition_source:'Этикетка'},date+'T07:00:00Z'));
    data.push(record('water',{ml:860-offset*45},date+'T08:30:00Z'));
    data.push(record('recovery',{fatigue:6-offset*.1,soreness:4,stress:5,mood:7,resting_bpm:63+offset},date+'T09:30:00Z'));
  }
  data.push(record('workout',{title:'Силовая · верх',status:'finished',duration_seconds:3480,exercises:[press(62.5)]},'2026-12-06T08:20:00Z'));
  data.push(record('workout',{title:'Жим и спина',status:'finished',duration_seconds:2860,exercises:[press(57.5)]},'2026-12-03T08:20:00Z'));
  data.push(record('workout',{title:'План · верх тела',status:'open',exercises:[]},'2026-12-08T15:00:00Z'));
  data.push(record('measurement',{metric:'waist',value:79,unit:'cm'},'2026-12-05T05:30:00Z'));
  data.push(record('water',{ml:333,drink:'Чай партнёра'},'2026-12-06T08:45:00Z',partner));
  return data;
}

async function fixture(page:Page) {
  const data=seeds();
  const managed='33333333-3333-4333-8333-333333333333';
  const visibleProfiles=[...profiles] as (typeof profiles[number] & {managed?:boolean;chat_allowed?:boolean})[];
  const mutations=new Map<string,Saved>();
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.clock.setFixedTime(now);
  await page.route('https://bahrnsuakvfcqfeyvyxp.supabase.co/**',async route=>{
    const url=new URL(route.request().url()), name=url.pathname.split('/health/')[1];
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS',
      'access-control-allow-headers':'apikey,authorization,content-type','cache-control':'private,no-store'};
    if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(url.pathname==='/auth/v1/token')return route.fulfill({headers,json:{access_token:'synthetic-browser-credential',refresh_token:'synthetic-refresh',expires_at:now.getTime()/1000+3600}});
    if(name==='export')return route.fulfill({headers:{...headers,'content-type':'application/json'},body:JSON.stringify(data.filter(row=>row.profile_id===owner))});
    const args=route.request().postDataJSON()??{};
    const rows=data.filter(row=>row.profile_id===args.profile_id).sort((a,b)=>b.recorded_at.localeCompare(a.recorded_at)||b.id.localeCompare(a.id));
    const selected=rows.filter(row=>!row.deleted_at);
    const success=(result:unknown)=>route.fulfill({headers,json:{data:result}});
    switch(name){
      case 'profiles/list':return success(visibleProfiles);
      case 'profile/managed/revoke-chat': {
        const profile=visibleProfiles.find(p=>p.id===managed);
        if(profile)profile.chat_allowed=false;
        return success({revoked:true});
      }
      case 'profile/managed/save': {
        expect(args.consent).toEqual(true);
        const next={id:managed,name:args.name,own:false,managed:true,chat_allowed:args.chat_allowed,timezone:args.timezone,
          birth_date:null,read:categories,write:categories};
        const i=visibleProfiles.findIndex(p=>p.id===managed);
        if(i===-1)visibleProfiles.push(next);else visibleProfiles[i]=next;
        return success({id:managed});
      }
      case 'tokens':case 'oauth/connections':return success([]);
      case 'pair/status':return success(null);
      case 'history':return success({records:rows.filter(row=>{
        const date=dayIn(row.recorded_at,zone);
        return (args.type===undefined||args.type===row.type)&&(!args.from||date>=args.from)&&(!args.to||date<=args.to)
          && (!!row.deleted_at===!!args.deleted)&&(!args.q||JSON.stringify(row.data).toLocaleLowerCase('ru').includes(String(args.q).toLocaleLowerCase('ru')));
      }).slice(0,args.limit??40),next:null});
      case 'analytics':case 'daily':{
        const from=args.date??args.from, to=args.date??args.to;
        const latest=(type:string)=>selected.find(row=>row.type===type&&(!to||dayIn(row.recorded_at,zone)<=to))??null;
        const report=analyze(selected,zone,from,to);
        return success({...report,latest:{weight:latest('body_weight'),sleep:latest('sleep'),workout:latest('workout')},
          synced_at:now.toISOString(),recovery:recoveryScore(selected,zone,'2026-12-06',null),
          recent:selected.filter(row=>{const day=dayIn(row.recorded_at,zone);return (!from||day>=from)&&(!to||day<=to);}).slice(0,6)});
      }
      case 'records/get':return success(rows.find(row=>row.id===args.record_id));
      case 'records/create': {
        const previous=mutations.get(args.idempotency_key);
        if(previous)return success(previous);
        const row=record(args.type,args.data,args.recorded_at,args.profile_id);
        data.push(row);mutations.set(args.idempotency_key,row);
        return success(row);
      }
      case 'records/update':case 'records/delete':case 'records/restore':{
        const row=rows.find(item=>item.id===args.record_id)!;
        if(name==='records/update')Object.assign(row,args.record);
        else row.deleted_at=name==='records/delete'?now.toISOString():null;
        row.revision++;row.updated_at=now.toISOString();
        return success(row);
      }
      default:return route.fulfill({headers,status:404,json:{error:{message:'Unexpected fixture route '+name}}});
    }
  });
  return {data,errors,managed};
}

async function login(page:Page) {
  await page.goto('/');
  await page.getByLabel('Электронная почта').fill('qa@example.test');
  await page.getByLabel('Пароль').fill('test-data-only');
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Главная',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Привет, Алексей'})).toBeVisible();
}
async function navigate(page:Page,hash:string,title:string) {
  await page.evaluate(value=>{location.hash=value;},hash);
  await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
}

test('signs in on a mobile browser without newer AbortSignal helpers', async ({page})=>{
  await page.setViewportSize({width:360,height:800});
  await page.addInitScript(()=>{
    Object.defineProperty(AbortSignal,'timeout',{value:undefined,configurable:true});
    Object.defineProperty(AbortSignal,'any',{value:undefined,configurable:true});
  });
  const {errors}=await fixture(page);
  await login(page);
  expect(errors).toEqual([]);
});

test('reports an unreachable login service without blaming the internet connection', async ({page})=>{
  await page.route('https://bahrnsuakvfcqfeyvyxp.supabase.co/auth/v1/token**', route=>route.abort('connectionfailed'));
  await page.goto('/');
  await page.getByLabel('Электронная почта').fill('qa@example.test');
  await page.getByLabel('Пароль').fill('test-data-only');
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  await expect(page.getByText('Не удалось связаться с сервером входа.',{exact:false})).toBeVisible();
  await expect(page.getByText('Проверьте интернет',{exact:false})).toHaveCount(0);
});

test('views and edits a workout, switches authorized profiles and follows a chart point',async({page})=>{
  const {data,errors}=await fixture(page);
  await login(page);
  await expect(page.getByRole('link',{name:/Калории сегодня/})).toContainText('525');
  await expect(page.getByRole('heading',{name:'План тренировок'})).toBeVisible();
  await expect(page.getByText('План · верх тела',{exact:true})).toBeVisible();
  const workout=data.find(row=>row.type==='workout'&&row.data.status==='finished')!;
  await navigate(page,'workout?id='+workout.id,'Тренировка');
  await expect(page.getByText('Разминка · 35 кг · 10 повт.')).toBeVisible();
  await page.getByRole('button',{name:'Редактировать',exact:true}).click();
  await page.getByRole('button',{name:'Добавить подход',exact:true}).click();
  await page.getByLabel('Вес, кг',{exact:true}).last().fill('65');
  await page.getByLabel('Повторения',{exact:true}).last().fill('5');
  await page.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect(page.getByText('Рабочий · 65 кг · 5 повт.')).toBeVisible();
  await navigate(page,'analytics','Расширенная аналитика');
  await page.getByLabel('Вид графика').selectOption('scatter');
  await expect(page.getByRole('img',{name:'Тоннаж'})).toBeVisible();
  await page.getByRole('link',{name:'Записи для выбранной точки'}).click();
  await expect(page.getByRole('heading',{name:'Календарь',exact:true})).toBeVisible();
  await page.getByLabel('Активный профиль').selectOption(partner);
  await navigate(page,'water','Вода');
  await expect(page.getByText(/333 мл/).first()).toBeVisible();
  await navigate(page,'history','История записей');
  await expect(page.getByRole('button',{name:'Добавить запись'})).toHaveCount(0);
  await expect(page.getByText(/Завтрак с овсянкой/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('updates on foreground, remembers widget visibility and preserves meal macros through edits',async({page})=>{
  const {data,errors}=await fixture(page);
  await login(page);
  await page.getByRole('button',{name:'Виджеты',exact:true}).click();
  await page.getByRole('checkbox',{name:'Последние записи',exact:true}).uncheck();
  await expect(page.getByRole('heading',{name:'Последние записи'})).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Привет, Алексей'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Последние записи'})).toHaveCount(0);
  data.push(record('meal',{name:'Запись из ChatGPT',meal:'Обед',kcal:340,protein:20,fat:5,carbs:45},'2026-12-06T09:54:00Z'));
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByRole('link',{name:/Калории сегодня/})).toContainText('865');
  await navigate(page,'nutrition','Питание');
  await page.getByText('Запись из ChatGPT · 340 ккал',{exact:true}).first().click();
  await page.getByRole('button',{name:'Редактировать',exact:true}).click();
  await page.getByLabel('Жиры, г',{exact:true}).fill('0');
  await page.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect.poll(()=>data.find(row=>row.type==='meal'&&row.data.name==='Запись из ChatGPT')?.data).toMatchObject({kcal:340,protein:20,fat:0,carbs:45});
  await page.getByRole('button',{name:'В корзину',exact:true}).first().click();
  await page.getByRole('button',{name:'Подтвердить',exact:true}).click();
  await navigate(page,'history','История записей');
  await page.getByRole('checkbox',{name:'Корзина',exact:true}).check();
  await expect(page.locator('.cf-record').first()).toBeVisible();
  expect(errors).toEqual([]);
});

for (const viewport of [{width:320,height:695},{width:360,height:800},{width:430,height:932},{width:768,height:1024},{width:1024,height:768},{width:1440,height:1000}]) {
  test('renders key pages at '+viewport.width,async({page},info)=>{
    await page.setViewportSize(viewport);
    const {errors}=await fixture(page);
    await login(page);
    for(const [hash,title,landmark] of [
      ['home','Главная','Привет, Алексей'],['workouts','Тренировочный центр','Карта нагрузки'],
      ['nutrition','Питание','Дневной отчёт'],['body','Параметры тела','История веса'],
      ['recovery','Восстановление','Средний сон'],['analytics','Расширенная аналитика','Конструктор графиков'],
      ['calendar?date=2026-12-06','Календарь','6 декабря 2026 г.'],
    ]) {
      await navigate(page,hash,title);
      await expect(page.getByText(landmark,{exact:true}).first()).toBeVisible();
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width+1);
      if(viewport.width===360||viewport.width===1440)await page.screenshot({path:info.outputPath(hash.split('?')[0]+'.png'),fullPage:true,animations:'disabled'});
    }
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('dashboard shows chat guidance and separates chart metrics by profile access',async({page})=>{
  const {errors}=await fixture(page);
  await login(page);
  await page.getByText('Как добавить из чата',{exact:true}).click();
  await expect(page.getByText(/Сегодня съел 200 г творога/)).toBeVisible();
  const metrics=page.getByRole('group',{name:'Показатель главного графика'});
  await expect(page.getByRole('img',{name:'Калорийность по дням'})).toBeVisible();
  await metrics.getByRole('button',{name:'Сон',exact:true}).click();
  await expect(page.getByRole('img',{name:'Продолжительность сна'})).toBeVisible();
  await metrics.getByRole('button',{name:'Тренировки',exact:true}).click();
  await expect(page.getByRole('img',{name:'Тренировочный объём'})).toBeVisible();
  await page.getByLabel('Активный профиль').selectOption(partner);
  await expect(page.getByRole('heading',{name:'Марина',exact:true})).toBeVisible();
  await expect(metrics.getByRole('button')).toHaveCount(1);
  await expect(page.getByRole('img',{name:'Жидкость по дням'})).toBeVisible();
  await expect(page.getByRole('link',{name:/Вода сегодня/})).toContainText('333');
  await expect(page.getByRole('link',{name:/Калории сегодня/})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Вручную'})).toHaveCount(0);
  expect(errors).toEqual([]);
});


test('creates an isolated second diary without signup, then shows its own records only',async({page})=>{
  const {data,errors,managed}=await fixture(page);
  await login(page);
  await navigate(page,'profile','Профиль и настройки');
  const diary=page.locator('form').filter({has:page.getByRole('heading',{name:'Второй дневник без аккаунта'})});
  await diary.getByLabel('Имя второго профиля').fill('Второй профиль');
  await diary.getByRole('checkbox',{name:/Человек согласен/}).check();
  await diary.getByRole('checkbox',{name:/Разрешить подключённому ChatGPT/}).check();
  await diary.getByRole('button',{name:'Добавить второй дневник'}).click();
  await expect(page.getByText('Второй дневник сохранён. Переключиться можно вверху страницы.')).toBeVisible();
  await page.getByLabel('Активный профиль').selectOption(managed);
  data.push(record('meal',{name:'Обед второго профиля',meal:'Обед',kcal:275},'2026-12-06T09:10:00Z',managed));
  await navigate(page,'home','Главная');
  await expect(page.getByRole('heading',{name:'Второй профиль',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:/Калории сегодня/})).toContainText('275');
  await expect(page.getByText(/Завтрак с овсянкой/)).toHaveCount(0);
  await page.getByLabel('Активный профиль').selectOption(owner);
  await expect(page.getByRole('link',{name:/Калории сегодня/})).toContainText('525');
  await expect(page.getByText(/Обед второго профиля/)).toHaveCount(0);
  await navigate(page,'profile','Профиль и настройки');
  await diary.getByRole('button',{name:'Отключить доступ ChatGPT',exact:true}).click();
  await expect(page.getByText('Доступ ChatGPT ко второму дневнику отключён.')).toBeVisible();
  await expect(diary.getByRole('checkbox',{name:/Разрешить подключённому ChatGPT/})).not.toBeChecked();
  await expect(page.getByLabel('Активный профиль').locator('option',{hasText:'Второй профиль'})).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('switches with a mobile swipe and compares the same dates for two private diaries',async({browser},info)=>{
  const context=await browser.newContext({viewport:{width:360,height:800},hasTouch:true,isMobile:true});
  const page=await context.newPage();
  const {data,errors,managed}=await fixture(page);
  await login(page);
  await navigate(page,'profile','Профиль и настройки');
  const diary=page.locator('form').filter({has:page.getByRole('heading',{name:'Второй дневник без аккаунта'})});
  await diary.getByLabel('Имя второго профиля').fill('Второй профиль');
  await diary.getByRole('checkbox',{name:/Человек согласен/}).check();
  await diary.getByRole('button',{name:'Добавить второй дневник'}).click();
  await expect(page.getByText('Второй дневник сохранён. Переключиться можно вверху страницы.')).toBeVisible();
  for(let offset=0;offset<7;offset++){
    const date=shiftDay('2026-12-06',-offset);
    if(offset!==1)data.push(record('meal',{name:'Запись второго профиля',meal:'Обед',kcal:275+offset*63,protein:24,fat:18,carbs:64},date+'T09:10:00Z',managed));
    data.push(record('sleep',{kind:'night',start:shiftDay(date,-1)+'T21:15:00Z',end:date+'T05:30:00Z',minutes:380+offset*24,quality:7},date+'T05:30:00Z',managed));
  }
  data.push(record('workout',{title:'Тренировка второго профиля',status:'finished',duration_seconds:3200,exercises:[]},'2026-12-06T08:20:00Z',managed));
  await navigate(page,'home','Главная');
  const keys=page.getByRole('group',{name:'Переключение дневников'});
  const box=await keys.boundingBox();
  expect(box).not.toBeNull();
  const {x,y,width,height}=box!;
  const cdp=await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width*.8,y:y+height*.5}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+width*.45,y:y+height*.5}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+width*.18,y:y+height*.5}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(page.getByRole('heading',{name:'Второй профиль',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:/Калории сегодня/})).toContainText('275');
  await expect(keys.getByRole('button',{name:/Второй профиль/})).toHaveAttribute('aria-pressed','true');
  await keys.getByRole('button',{name:/Второй профиль/}).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading',{name:'Привет, Алексей',exact:true})).toBeVisible();
  await expect(keys.getByRole('button',{name:/Алексей/})).toBeFocused();
  await page.getByRole('link',{name:'Сравнить',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Сравнение профилей',exact:true}).first()).toBeVisible();
  await expect(page.getByRole('button',{name:'Калории',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Тренировки',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Сон',exact:true})).toBeVisible();
  await expect(page.getByText('30.11.2026 – 06.12.2026',{exact:true}).first()).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(361);
  const coverage=page.getByRole('region',{name:'Записи по дням'});
  await expect(coverage).toContainText('У обоих: 6');
  await expect(coverage).toContainText('Только у одного: 1');
  await expect(coverage).toContainText('Без записей: 0');
  await expect(page.getByText('Разница: 250 ккал. Больше у профиля «Алексей».')).toBeVisible();
  await page.getByRole('button',{name:'Предыдущий день',exact:true}).tap();
  await expect(page.getByText('Разницу не считаем: есть запись только у одного.')).toBeVisible();
  await expect(page.getByLabel('Дата на графике сравнения')).toHaveValue('2026-12-05');
  await page.getByRole('button',{name:'Следующий день',exact:true}).tap();
  await expect(page.getByLabel('Дата на графике сравнения')).toHaveValue('2026-12-06');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:info.outputPath('comparison-mobile.png'),fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Сон',exact:true}).click();
  await page.getByRole('button',{name:'30 дней',exact:true}).click();
  await expect(page.getByText('07.11.2026 – 06.12.2026',{exact:true}).first()).toBeVisible();
  await expect(page.getByRole('button',{name:'Тренировки',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Тренировки',exact:true}).click();
  await page.getByRole('button',{name:'Свои даты',exact:true}).click();
  await page.getByLabel('С даты',{exact:true}).fill('2026-12-07');
  await expect(page.getByRole('alert')).toContainText('правильном порядке');
  expect(errors).toEqual([]);
  await context.close();
});

test('comparison without shared metrics gives a helpful private empty state',async({page})=>{
  const {errors}=await fixture(page);
  await login(page);
  await page.getByRole('link',{name:'Сравнить',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Нет общих доступных показателей'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Калории',exact:true})).toHaveCount(0);
  expect(errors).toEqual([]);
});


test('comparison renders on desktop without motion when reduced motion is requested',async({page},info)=>{
  await page.setViewportSize({width:1440,height:1000});
  await page.emulateMedia({reducedMotion:'reduce'});
  const {data,errors,managed}=await fixture(page);
  await login(page);
  await navigate(page,'profile','Профиль и настройки');
  const diary=page.locator('form').filter({has:page.getByRole('heading',{name:'Второй дневник без аккаунта'})});
  await diary.getByLabel('Имя второго профиля').fill('Второй профиль');
  await diary.getByRole('checkbox',{name:/Человек согласен/}).check();
  await diary.getByRole('button',{name:'Добавить второй дневник'}).click();
  await expect(page.getByText('Второй дневник сохранён. Переключиться можно вверху страницы.')).toBeVisible();
  for(let offset=0;offset<7;offset++){
    const date=shiftDay('2026-12-06',-offset);
    data.push(record('sleep',{kind:'night',start:shiftDay(date,-1)+'T21:15:00Z',end:date+'T05:30:00Z',minutes:380+offset*24,quality:7},date+'T05:30:00Z',managed));
  }
  await navigate(page,'compare','Сравнение профилей');
  await page.getByRole('button',{name:'Сон',exact:true}).click();
  await expect(page.getByRole('group',{name:'График по датам: Сон'})).toBeVisible();
  const plot=page.getByRole('group',{name:'График по датам: Сон'});
  await plot.getByRole('button').last().focus();
  await page.keyboard.press('ArrowLeft');
  await expect(plot.getByRole('button').nth(5)).toBeFocused();
  await expect(page.getByLabel('Дата на графике сравнения')).toHaveValue('2026-12-05');
  const animations=await page.locator('.cf-duo-column').evaluateAll(elements=>elements.map(node=>getComputedStyle(node).animationName));
  expect(animations.length).toBeGreaterThan(0);
  expect(animations.every(name=>name==='none')).toBe(true);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(1441);
  await page.screenshot({path:info.outputPath('comparison-desktop.png'),fullPage:true,animations:'disabled'});
  expect(errors).toEqual([]);
});

test('cold start offline gives a local diary fallback and recovers when connected', async ({page})=>{
  const {errors}=await fixture(page);
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'onLine',{value:false,configurable:true});
    sessionStorage.setItem('makak-fit-cloud-session-v1',JSON.stringify({access_token:'synthetic-browser-credential',refresh_token:'synthetic-refresh',expires_at:Date.now()/1000+3600}));
  });
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Облако недоступно без интернета'})).toBeVisible({timeout:4000});
  await expect(page.getByRole('link',{name:'Открыть локальный дневник'})).toHaveAttribute('href','?local=1#home');
  await expect(page.getByRole('status',{name:'Загрузка профилей'})).toHaveCount(0);
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'onLine',{value:true,configurable:true});
    dispatchEvent(new Event('online'));
  });
  await expect(page.getByRole('heading',{name:'Привет, Алексей'})).toBeVisible();
  expect(errors).toEqual([]);
});

test('a connected account with no profiles can retry or sign out',async({page})=>{
  const {errors}=await fixture(page);
  await page.route('https://bahrnsuakvfcqfeyvyxp.supabase.co/**/profiles/list', route=>{
    return route.fulfill({headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':'authorization,content-type'},status:route.request().method()==='OPTIONS'?204:200,body:route.request().method()==='OPTIONS'?'':JSON.stringify({data:[]})});
  });
  await page.goto('/');
  await page.getByLabel('Электронная почта').fill('qa@example.test');
  await page.getByLabel('Пароль').fill('test-data-only');
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Профили не найдены'})).toBeVisible({timeout:4000});
  await expect(page.getByRole('button',{name:'Повторить'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Выйти'})).toBeVisible();
  expect(errors).toEqual([]);
});

test('a profile server failure can be retried without signing out', async ({page})=>{
  const {errors}=await fixture(page);
  let fixed=false,failed=0;
  await page.route('https://bahrnsuakvfcqfeyvyxp.supabase.co/**/profiles/list', route=>{
    if(fixed||route.request().method()==='OPTIONS')return route.fallback();
    failed++;
    return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},json:{error:{message:'Сервис временно недоступен.'}}});
  });
  await page.goto('/');
  await page.getByLabel('Электронная почта').fill('qa@example.test');
  await page.getByLabel('Пароль').fill('test-data-only');
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  const panel=page.getByRole('region',{name:'Профили недоступны'});
  await expect(panel).toBeVisible();
  expect(failed).toBeGreaterThan(0);
  fixed=true;
  await panel.getByRole('button',{name:'Повторить'}).click();
  await expect(page.getByRole('heading',{name:'Привет, Алексей'})).toBeVisible();
  expect(errors.filter(e=>!/Failed to load resource.*503/.test(e))).toEqual([]);
});

test('the cached web app opens the local diary when running completely offline', async ({page,context})=>{
  const {errors}=await fixture(page);
  await login(page);
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Облако недоступно без интернета'})).toBeVisible();
  await page.getByRole('link',{name:'Открыть локальный дневник'}).click();
  await expect(page).toHaveURL(/\?local=1#home$/);
  await expect(page.getByRole('button',{name:'Начать',exact:true})).toBeVisible();
  expect(errors.filter(e=>!/ERR_INTERNET_DISCONNECTED/.test(e))).toEqual([]);
});

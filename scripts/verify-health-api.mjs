import process from 'node:process';
import console from 'node:console';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const root = process.env.MAKAK_QA_SUPABASE_URL;
const key = process.env.MAKAK_QA_PUBLISHABLE_KEY;
const accounts = process.env.MAKAK_QA_ACCOUNT_FILE;
if (!root || !key || !accounts) throw Error('Set MAKAK_QA_SUPABASE_URL, MAKAK_QA_PUBLISHABLE_KEY and MAKAK_QA_ACCOUNT_FILE for two disposable accounts.');
const api = root + '/functions/v1/health';
const [owner, partner] = JSON.parse(await readFile(accounts, 'utf8'));
const id = () => randomUUID();
const runDate = new Date();
const date = runDate.toISOString().slice(0,10);
const at = date + 'T08:30:00+03:00';
const yesterday = new Date(Date.parse(date)-86400000).toISOString().slice(0,10);
const saved = [];
async function request(path, body, token, status=200) {
  const response = await globalThis.fetch(api+'/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),signal:globalThis.AbortSignal.timeout(25000)});
  assert.equal(response.status,status,path+' '+response.status+' '+(response.ok?'':(await response.clone().json().catch(()=>({})))?.error?.code));
  if(!response.headers.get('Content-Type')?.includes('application/json'))return response;
  const json=await response.json();
  return path==='mcp'?json:response.ok?json.data:json.error;
}
async function auth(account) {
  const response=await globalThis.fetch(root+'/auth/v1/token?grant_type=password',{method:'POST',headers:{'Content-Type':'application/json',apikey:key},body:JSON.stringify({email:account.email,password:account.password})});
  assert.equal(response.status,200,'Password sign-in of disposable QA account');
  return (await response.json()).access_token;
}
const a=await auth(owner), b=await auth(partner);
console.log('PASS authenticated two independent accounts');
assert.equal((await request('profiles/list',{},undefined,401)).code,'AUTH_REQUIRED');
const profiles=await request('profiles/list',{},a);
const p=profiles.find(row=>row.own);
assert.equal(p.id,owner.id);
const who={profile_id:p.id};
const other={profile_id:partner.id};
await request('profile/save',{name:'Health QA owner',timezone:'Europe/Minsk',birth_date:'2009-01-01'},a);
await request('profile/save',{name:'Health QA partner',timezone:'Europe/Minsk'},b);
await request('history',other,a,403);
console.log('PASS profile permissions and unauthenticated rejection');
const base={...who,recorded_at:at,confidence:'user_reported'};
const weightInput={...base,idempotency_key:id(),data:{value:73.4,unit:'kg'}};
const weight=await request('log/body_weight',weightInput,a);
assert.equal(weight.data.value,73.4);
assert.equal((await request('log/body_weight',weightInput,a)).id,weight.id);
await request('log/body_weight',{...weightInput,data:{value:72,unit:'kg'}},a,409);
saved.push(weight);
const rows=await request('records/batch',{...who,records:[
  {...base,idempotency_key:id(),type:'meal',source:'chatgpt',data:{name:'QA breakfast',kcal:425,protein:24,fat:14,carbs:50,photo_estimate:true}},
  {...base,idempotency_key:id(),type:'water',source:'chatgpt',data:{ml:500,drink:'Вода'}},
  {...base,idempotency_key:id(),type:'sleep',source:'chatgpt',data:{start:yesterday+'T23:30:00+03:00',end:date+'T07:15:00+03:00'}},
  {...base,idempotency_key:id(),type:'recovery',source:'chatgpt',data:{fatigue:6,readiness:7,mood:6}},
  {...base,idempotency_key:id(),type:'activity',source:'device',data:{steps:4200}},
]},a);
assert.equal(rows.length,5);
assert.equal(rows[0].confidence,'estimated');
assert.equal(rows[2].data.minutes,465);
saved.push(...rows);
console.log('PASS weight, idempotency, mixed batch, estimated meal, water, sleep crossing midnight, recovery and activity');
const workout=await request('log/workout',{...base,idempotency_key:id(),data:{title:'QA силовая',status:'open'}},a);
const exercise=(exercise_id,name,equipment,load_kg)=>({exercise_id,name,equipment,mode:'load',muscles:['Грудь'],sets:[{load_kg,reps:8,rest_seconds:100,rpe:7,rir:2}]});
const append={...who,record_id:workout.id,revision:workout.revision,idempotency_key:id(),exercises:[
  exercise('bench-barbell','Жим лёжа','barbell',65),exercise('bench-dumbbells','Жим лёжа','dumbbells',21),
]};
const appended=await request('workouts/append',append,a);
assert.equal(appended.data.exercises.length,2);
assert.equal((await request('workouts/append',append,a)).revision,appended.revision);
const next=await request('workouts/append',{...append,idempotency_key:id(),revision:appended.revision,exercises:[exercise('bench-barbell','Жим лёжа','barbell',70)]},a);
assert.equal(next.data.exercises[0].sets.length,2);
const finished=await request('workouts/finish',{...who,record_id:workout.id,revision:next.revision,idempotency_key:id(),ended_at:date+'T09:15:00+03:00'},a);
assert.equal(finished.data.status,'finished');
assert.equal(finished.data.duration_seconds,2700);
const daily=await request('daily',{...who,date},a);
assert.equal(daily.totals.water,500);
assert.equal(daily.averages.sleep,465);
assert.equal(daily.exercises.length,2);
assert.equal(daily.totals.volume,1248);
console.log('PASS open workout, append/retry/finish, per-variant analytics and daily summary');
const editKey=id();
const updated=await request('records/update',{...who,record_id:weight.id,revision:weight.revision,idempotency_key:editKey,
  record:{...base,type:'body_weight',source:'chatgpt',idempotency_key:editKey,data:{value:73.5,unit:'kg'}}},a);
assert.equal(updated.data.value,73.5);
const removed=await request('records/delete',{...who,record_id:weight.id,revision:updated.revision,idempotency_key:id(),confirm:true},a);
assert.ok(removed.deleted_at);
const restored=await request('records/restore',{...who,record_id:weight.id,revision:removed.revision,idempotency_key:id(),confirm:true},a);
assert.equal(restored.deleted_at,null);
assert.equal((await request('records/events',{...who,record_id:weight.id},a)).length,4);
const archive=await request('export',{...who,format:'json'},a);
assert.equal(archive.records.length,7);
for(const format of ['csv','zip']){
  const response=await request('export',{...who,format},a);
  assert.ok((await response.arrayBuffer()).byteLength>100);
}
const returning=archive.records.map(({profile_id,type,recorded_at,source,confidence,data})=>({profile_id,type,recorded_at,source,confidence,data,idempotency_key:id()}));
await request('records/batch',{...who,records:returning,restore:true},a);
assert.equal((await request('export',{...who},a)).records.length,7);
console.log('PASS edit, trash, restore, audit, JSON/CSV/ZIP export, duplicate-free restore');
const invite=(await request('pair/invite',{},a)).token;
const pair=(await request('pair/claim',{token:invite},b)).pair_id;
await request('pair/confirm',{pair,expected_recipient:partner.id},a);
assert.equal((await request('profiles/list',{},b)).length,1);
await request('pair/grants',{permissions:[{type:'body_weight',read:true,write:false}]},a);
assert.equal((await request('profiles/list',{},b)).length,2);
assert.equal((await request('history',who,b)).records.length,1);
await request('log/body_weight',{...weightInput,idempotency_key:id()},b,403);
await request('pair/grants',{permissions:[{type:'body_weight',read:true,write:true}]},a);
const partnerWrite=await request('log/body_weight',{...weightInput,idempotency_key:id(),data:{value:74,unit:'kg'}},b);
assert.equal(partnerWrite.profile_id,owner.id);
await request('pair/end',{pair},a);
await request('history',who,b,403);
assert.equal((await request('profiles/list',{},b)).length,1);
console.log('PASS invitation, bilateral consent, separate read/write grants and revocation');
const token=await request('tokens/create',{label:'QA MCP',can_write:true},a);
const rpc=(method,params)=>request('mcp',{jsonrpc:'2.0',id:1,method,params},token.token);
assert.equal((await rpc('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'qa',version:'1'}})).result.protocolVersion,'2025-11-25');
const tools=(await rpc('tools/list',{})).result.tools;
assert.ok(tools.some(tool=>tool.name==='log_water'));
const mcpWater=(await rpc('tools/call',{name:'log_water',arguments:{...base,idempotency_key:id(),data:{ml:150}}})).result.structuredContent.data;
assert.equal(mcpWater.data.ml,150);
assert.equal((await request('records/get',{...who,record_id:mcpWater.id},a)).data.ml,150);
await request('tokens/revoke',{token_id:token.id},a);
await request('mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},token.token,401);
console.log('PASS MCP discovery, tool write, server readback and credential revocation');

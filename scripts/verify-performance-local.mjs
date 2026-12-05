import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, URL, URLSearchParams } from 'node:url';

const modulePath=process.env.MAKAK_QA_PGLITE;
if(!modulePath)throw new Error('Set MAKAK_QA_PGLITE to the standalone PGlite dist/index.js path.');
const { PGlite }=await import(pathToFileURL(resolve(modulePath)).href);
const db=new PGlite();
const actualFetch=globalThis.fetch;
const person='10000000-0000-4000-8000-000000000001';
const partner='10000000-0000-4000-8000-000000000002';
const session='isolated-session-owner-123456789';
const partnerSession='isolated-session-partner-1234567';
const base='https://makak-fixture.test/functions/v1/health';
const Response=globalThis.Response;
const Request=globalThis.Request;
let handler;

async function query(sql, params) {
  return (await db.query(sql,params)).rows;
}
const post=(path,args,token=session)=>handler(new Request(base+'/'+path,{method:'POST',
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(args)}));
async function success(path,args,token=session) {
  const response=await post(path,args,token);
  const decoded=await response.json();
  assert.equal(response.status,200,JSON.stringify(decoded));
  return decoded.data;
}
async function invoke(name,args,token) {
  const response=await post('mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},token);
  return (await response.json()).result;
}

try {
  await db.exec([
    'create role anon; create role authenticated; create role service_role;',
    'create schema auth; create table auth.users(id uuid primary key);',
    "create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;",
    'grant usage on schema auth to authenticated;',
    'create schema storage; grant usage on schema storage to authenticated, anon;',
    'create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);',
    'create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets, name text,owner_id text);',
    'alter table storage.objects enable row level security; grant select,insert,delete on storage.objects to authenticated,anon;',
    "create function storage.foldername(path text) returns text[] language sql immutable as $$ select string_to_array(path,'/') $$;",
  ].join('\n'));
  await query('insert into auth.users values ($1),($2)',[person,partner]);
  for(const name of (await readdir('supabase/migrations')).filter(name=>name.endsWith('.sql')).sort()) {
    await db.exec(await readFile('supabase/migrations/'+name,'utf8'));
  }
  const ddl=await query("select public,file_size_limit from storage.buckets where id='makak-progress-private'");
  assert.equal(ddl[0].public,false);
  await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+person+"',false)");
  await query("insert into storage.objects(bucket_id,name,owner_id) values ('makak-progress-private',$1,$2)",[person+'/test.webp',person]);
  assert.equal((await query('select name from storage.objects')).length,1);
  await assert.rejects(query("insert into storage.objects(bucket_id,name,owner_id) values ('makak-progress-private',$1,$2)",[partner+'/test.webp',person]),error=>error.code==='42501');
  await db.exec("select set_config('request.jwt.claim.sub','"+partner+"',false)");
  assert.equal((await query('select name from storage.objects')).length,0);
  assert.equal((await query('delete from storage.objects returning name')).length,0);
  await db.exec('reset role; set role anon');
  assert.equal((await query('select name from storage.objects')).length,0);
  await db.exec('reset role');
  console.log('PASS private photo bucket and owner, partner, anonymous access');

  const backendParams={
    health_rate_limit:['actor_id','uuid'],
    health_dispatch:['actor_id','uuid','operation','text','args','jsonb'],
    health_oauth:['action','text','args','jsonb'],
    health_oauth_records:['token_digest','text','operation','text','args','jsonb'],
  };
  globalThis.Deno={env:{get:key=>({SUPABASE_URL:'https://makak-fixture.test',SUPABASE_SERVICE_ROLE_KEY:'isolated-service',
    SUPABASE_ANON_KEY:'isolated-anon',MAKAK_API_URL:base})[key]},serve:callback=>{handler=callback;}};
  globalThis.fetch=async (input,init)=>{
    const target=new URL(input);
    assert.equal(target.origin,'https://makak-fixture.test');
    const header=init?.headers?.Authorization;
    if(target.pathname==='/auth/v1/user') {
      const id=header==='Bearer '+session?person:header==='Bearer '+partnerSession?partner:null;
      return id?Response.json({id}):Response.json({}, {status:401});
    }
    const name=target.pathname.split('/').at(-1);
    const signature=backendParams[name];
    assert.ok(signature,'Unexpected database procedure '+name);
    assert.equal(header,'Bearer isolated-service');
    const args=JSON.parse(init.body);
    const values=signature.filter((_,index)=>index%2===0).map(key=>args[key]);
    const sql='select public.'+name+'('+signature.filter((_,index)=>index%2).map((type,index)=>'$'+(index+1)+'::'+type).join(',')+') as data';
    try { return Response.json((await query(sql,values))[0].data); }
    catch(error) { return Response.json({code:error.code,message:error.message},{status:400}); }
  };
  await import(new URL('../supabase/functions/health/index.ts',import.meta.url));

  const discovery=await handler(new Request(base+'/.well-known/oauth-protected-resource/mcp'));
  assert.equal((await discovery.json()).resource,base+'/mcp');
  const publicTools=await handler(new Request(base+'/mcp',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})}));
  const names=(await publicTools.json()).result.tools.map(tool=>tool.name);
  assert.ok(['log_meal','patch_record','restore_record','append_workout_sets','get_exercise_analytics'].every(name=>names.includes(name)));

  async function connect(allowEdits) {
    const client='https://chatgpt.com/oauth/client.json';
    const callback='https://chatgpt.com/connector_platform_oauth_redirect';
    const verifier=randomBytes(32).toString('base64url');
    const state=randomBytes(15).toString('base64url');
    const response=await handler(new Request(base+'/oauth/authorize?'+new URLSearchParams({client_id:client,redirect_uri:callback,
      state,scope:'health.read health.write',response_type:'code',resource:base+'/mcp',code_challenge_method:'S256',
      code_challenge:createHash('sha256').update(verifier).digest('base64url')})));
    assert.equal(response.status,303);
    const request_id=new URL(response.headers.get('Location')).searchParams.get('authorize');
    const decision=await success('oauth/decision',{request_id,approve:true,allow_edits:allowEdits});
    const redirect=new URL(decision.redirect_to);
    assert.equal(redirect.searchParams.get('state'),state);
    const payload={client_id:client,redirect_uri:callback,code:redirect.searchParams.get('code'),grant_type:'authorization_code',resource:base+'/mcp'};
    const requestToken=proof=>handler(new Request(base+'/oauth/token',{method:'POST',body:new URLSearchParams({...payload,code_verifier:proof})}));
    assert.equal((await requestToken(randomBytes(32).toString('base64url'))).status,400);
    const token=await requestToken(verifier);
    assert.equal(token.status,200);
    assert.equal((await requestToken(verifier)).status,400);
    return (await token.json()).access_token;
  }

  const loggedAt='2026-12-05T13:00:00Z';
  const baseArgs={profile_id:person,recorded_at:loggedAt,confidence:'measured'};
  const write=await connect(false);
  assert.equal((await invoke('patch_record',{},write)).structuredContent.error.code,'EDIT_CONSENT_REQUIRED');
  assert.equal((await invoke('restore_record',{},write)).structuredContent.error.code,'EDIT_CONSENT_REQUIRED');
  const allowed=await connect(true);
  const args={...baseArgs,idempotency_key:'fixture-meal-create',data:{name:'Synthetic meal',kcal:380,protein:24,fat:0,carbs:73,quantity:1}};
  const meal=(await invoke('log_meal',args,allowed)).structuredContent.data;
  assert.equal(meal.source,'chatgpt');
  assert.equal((await invoke('log_meal',args,allowed)).structuredContent.data.id,meal.id);
  assert.equal((await invoke('log_meal',{...args,profile_id:partner},allowed)).structuredContent.error.code,'FORBIDDEN');
  const patch={profile_id:person,record_id:meal.id,revision:meal.revision,idempotency_key:'fixture-meal-update',data:{kcal:400}};
  const corrected=(await invoke('patch_record',patch,allowed)).structuredContent.data;
  assert.deepEqual(corrected.data,{...args.data,kcal:400});
  assert.equal(corrected.revision,2);
  assert.equal((await invoke('patch_record',patch,allowed)).structuredContent.data.revision,2);
  const stale=await invoke('patch_record',{...patch,idempotency_key:'stale-meal-update',data:{carbs:45}},allowed);
  assert.equal(stale.structuredContent.error.code,'REVISION_CONFLICT');
  assert.equal((await post('records/get',{profile_id:person,record_id:meal.id},partnerSession)).status,403);
  const remove={profile_id:person,record_id:meal.id,revision:corrected.revision,idempotency_key:'fixture-meal-delete',confirm:true};
  const trashed=(await invoke('delete_record',remove,allowed)).structuredContent.data;
  assert.ok(trashed.deleted_at);
  const restored=(await invoke('restore_record',{...remove,revision:trashed.revision,idempotency_key:'fixture-meal-restore'},allowed)).structuredContent.data;
  assert.equal(restored.deleted_at,null);
  assert.equal(restored.data.fat,0);
  const workoutArgs={...baseArgs,idempotency_key:'fixture-workout-create',data:{title:'Synthetic active session',status:'open',exercises:[]}};
  const workout=(await invoke('log_workout',workoutArgs,allowed)).structuredContent.data;
  const exercise={exercise_id:'bench',name:'Bench',equipment:'barbell',mode:'load',muscles:['chest'],
    sets:[{kind:'warmup',load_kg:35,reps:15},{kind:'work',load_kg:55,reps:6},{kind:'work',load_kg:59,reps:5}]};
  const appended=(await invoke('append_workout_sets',{profile_id:person,record_id:workout.id,revision:1,idempotency_key:'fixture-workout-append',exercises:[exercise]},allowed)).structuredContent.data;
  assert.equal(appended.data.exercises[0].sets.length,3);
  const finished=(await invoke('finish_workout',{profile_id:person,record_id:workout.id,revision:2,idempotency_key:'fixture-workout-finish',ended_at:'2026-12-05T14:00:00Z'},allowed)).structuredContent.data;
  assert.equal(finished.data.duration_seconds,3600);
  const totals=(await success('analytics',{profile_id:person,from:'2026-12-05',to:'2026-12-05'})).totals;
  assert.equal(totals.volume,625);
  assert.equal(totals.kcal,400);
  assert.equal(totals.protein,24);
  const bench=(await invoke('get_exercise_analytics',{profile_id:person,exercise_id:'bench'},allowed)).structuredContent.data[0];
  assert.equal(bench.points[0].sets,2);
  assert.equal(bench.points[0].load_by_reps[6],55);
  const exported=await success('export',{profile_id:person,format:'json'});
  assert.equal(exported.records.length,2);
  await success('oauth/disconnect',{});
  assert.equal((await post('mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_profiles'}},allowed)).status,401);
  console.log('PASS Edge + PostgreSQL: OAuth PKCE, edit consent, profile isolation, macros, retries, stale revisions, trash, workout sets, analytics, export and revoke');

  await query("delete from storage.objects where bucket_id='makak-progress-private'");
  await db.exec(await readFile('supabase/rollback/progress_photos.sql','utf8'));
  await db.exec(await readFile('supabase/rollback/oauth_workout_restore.sql','utf8'));
  assert.equal((await query("select id from storage.buckets where id='makak-progress-private'")).length,0);
  assert.equal((await query('select id from duo_private.health_records')).length,2);
  console.log('PASS rollback with intact historical records');
} finally {
  globalThis.fetch=actualFetch;
  delete globalThis.Deno;
  await db.close();
}

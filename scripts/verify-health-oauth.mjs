import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import { URL, URLSearchParams } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

const root=process.env.MAKAK_QA_SUPABASE_URL;
const key=process.env.MAKAK_QA_PUBLISHABLE_KEY;
const accounts=process.env.MAKAK_QA_ACCOUNT_FILE;
if(!root||!key||!accounts)throw Error('Set the Supabase QA URL, publishable key and disposable account file.');
const [account,partner]=JSON.parse(await readFile(accounts,'utf8'));
const base=root+'/functions/v1/health';
const fetch=globalThis.fetch;
const client_id='https://chatgpt.com/oauth/client.json';
const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect';
const resource=base+'/mcp';
const issuer=base+'/oauth';
const request=async (path,options={},status=200)=>{
  const response=await fetch(base+'/'+path,{redirect:'manual',signal:globalThis.AbortSignal.timeout(20000),...options});
  assert.equal(response.status,status,path.split('?')[0]);
  return response;
};
const post=(path,payload,credential,status=200)=>request(path,{method:'POST',
  headers:{'Content-Type':'application/json',...(credential?{Authorization:'Bearer '+credential}:{})},body:JSON.stringify(payload)},status);
const invoke=(name,args,credential,status=200)=>post('mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},credential,status);
const tokenRequest=(payload,status=200)=>request('oauth/token',{method:'POST',body:new URLSearchParams(payload)},status);
const login=await fetch(root+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},
  body:JSON.stringify({email:account.email,password:account.password})});
assert.equal(login.status,200);
const {access_token:session}=await login.json();
const challenged=await invoke('get_profiles',{},undefined,401);
assert.ok(challenged.headers.get('www-authenticate')?.includes('resource_metadata='));
assert.ok((await challenged.json()).result._meta['mcp/www_authenticate'][0].includes('invalid_token'));
const metadata=await (await request('.well-known/oauth-protected-resource/mcp')).json();
assert.equal(metadata.resource,resource);
assert.deepEqual(metadata.authorization_servers,[issuer]);
const config=await (await request('oauth/.well-known/openid-configuration')).json();
assert.equal(config.issuer,issuer);
assert.ok(config.code_challenge_methods_supported.includes('S256'));
const catalog=await (await post('mcp',{jsonrpc:'2.0',id:1,method:'tools/list'})).json();
assert.ok(catalog.result.tools.some(tool=>tool.name==='log_water'&&tool._meta.securitySchemes[0].scopes.includes('health.write')));
assert.ok(['delete_record','update_record'].every(name=>catalog.result.tools.some(tool=>tool.name===name)));
assert.equal(catalog.result.tools.some(tool=>tool.name==='export_data'),false);
console.log('PASS OAuth discovery, scope metadata and authentication challenge');

async function authorization(scope,approval) {
  const verifier=randomBytes(32).toString('base64url');
  const state=randomBytes(24).toString('base64url');
  const parameters={client_id,redirect_uri,response_type:'code',resource,scope,state,
    code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')};
  await request('oauth/authorize?'+new URLSearchParams({...parameters,redirect_uri:'https://example.test/'}),{},400);
  const started=await request('oauth/authorize?'+new URLSearchParams(parameters),{},303);
  const page=new URL(started.headers.get('location'));
  assert.equal(page.origin,'https://makakaplay.github.io');
  const request_id=page.searchParams.get('authorize');
  assert.equal((await (await post('oauth/request',{request_id},session)).json()).data.can_write,scope.includes('health.write'));
  const consent=await (await post('oauth/decision',{request_id,approve:approval},session)).json();
  const callback=new URL(consent.data.redirect_to);
  assert.equal(callback.origin+callback.pathname,redirect_uri);
  assert.equal(callback.searchParams.get('state'),state);
  assert.equal(callback.searchParams.get('iss'),issuer);
  if(!approval){ assert.equal(callback.searchParams.get('error'),'access_denied');return null; }
  const grant={client_id,redirect_uri,resource,grant_type:'authorization_code',code:callback.searchParams.get('code'),code_verifier:verifier};
  await tokenRequest({...grant,code_verifier:randomBytes(32).toString('base64url')},400);
  const tokens=await (await tokenRequest(grant)).json();
  await tokenRequest(grant,400);
  return tokens;
}
await authorization('health.read',false);
const read=await authorization('health.read',true);
const item={profile_id:account.id,recorded_at:new Date().toISOString(),idempotency_key:'oauth:'+randomUUID(),
  confidence:'user_reported',data:{ml:325,drink:'Вода'}};
const blocked=await (await invoke('log_water',item,read.access_token)).json();
assert.equal(blocked.result.isError,true);
assert.ok(blocked.result._meta['mcp/www_authenticate'][0].includes('insufficient_scope'));
const write=await authorization('health.read health.write',true);
const scopedProfiles=(await (await invoke('get_profiles',{},write.access_token)).json()).result.structuredContent.data;
assert.deepEqual(scopedProfiles.map(profile=>profile.id),[account.id]);
assert.ok(!('birth_date' in scopedProfiles[0]));
if(partner) {
  const crossProfile=await (await invoke('log_water',{...item,profile_id:partner.id},write.access_token)).json();
  assert.equal(crossProfile.result.structuredContent.error.code,'FORBIDDEN');
}
const deleteDenied=await (await invoke('delete_record',{},write.access_token)).json();
assert.equal(deleteDenied.result.structuredContent.error.code,'EDIT_CONSENT_REQUIRED');
await post('profiles/list',{},write.access_token,403);
const saved=await (await invoke('log_water',item,write.access_token)).json();
assert.equal(saved.result.structuredContent.data.data.ml,325);
const updated=await (await tokenRequest({client_id,resource,grant_type:'refresh_token',refresh_token:write.refresh_token})).json();
await tokenRequest({client_id,resource,grant_type:'refresh_token',refresh_token:write.refresh_token},400);
await invoke('get_profiles',{},write.access_token,401);
const verified=await (await invoke('get_record',{profile_id:account.id,record_id:saved.result.structuredContent.data.id},updated.access_token)).json();
assert.equal(verified.result.structuredContent.data.data.ml,325);
await post('oauth/disconnect',{},session);
await invoke('get_profiles',{},updated.access_token,401);
console.log('PASS denied consent, PKCE verifier, code replay, read-only scope, write and readback, token rotation, disconnect');

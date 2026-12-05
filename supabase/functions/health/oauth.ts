import { z } from 'zod';

// ChatGPT Work's web configuration additionally supports a user-defined
// public client. Each client is bound to an exact registered callback.
const callbacks = new Map([
  ['https://chatgpt.com/oauth/client.json','https://chatgpt.com/connector_platform_oauth_redirect'],
  ['makak-fit-chatgpt-work','https://chatgpt.com/connector/oauth/ATVI7KWovzws'],
]);
const readScope = 'health.read';
const writeScope = 'health.write';
const scopes = [readScope, writeScope];
const portal = 'https://makakaplay.github.io/MAKAK-FIT/';
const proof = z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/);
const tokenShape = /^(mfac|mfat|mfrt)_[a-f0-9]{64}$/;
export const oauthAccess = (value: string) => value.startsWith('mfat_') && tokenShape.test(value);
const idSchema = z.strictObject({ request_id: z.uuid() });

type DB = <T>(action: string,args?: object)=>Promise<T>;
type Grant = {can_write:boolean};
export const oauthScopes = (write: boolean) => write ? [readScope,writeScope] : [readScope];

export async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function pkce(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
function secret(prefix: string) {
  return prefix+'_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export function oauthServer(publicBase: string, database: DB) {
  // Supabase's gateway routes prefix paths to the Edge Function. Advertise the
  // issuer-path OpenID discovery URL in addition to the RFC 8414 route aliases.
  const issuer = publicBase + '/oauth';
  const resource = publicBase + '/mcp';
  const resourceMetadata = publicBase + '/.well-known/oauth-protected-resource/mcp';

  function bounce(redirect: string, state: string, query: Record<string,string>) {
    const target = new URL(redirect);
    target.search = new URLSearchParams({state,iss:issuer,...query}).toString();
    return target.href;
  }
  async function consent(actor: string, route: string, body: unknown) {
    if(route==='oauth/connections') return database('list',{actor});
    if(route==='oauth/disconnect') return database('disconnect',{actor});
    if(route==='oauth/request') {
      const args=idSchema.parse(body);
      return database<Grant|null>('details',args);
    }
    const args=idSchema.extend({approve:z.boolean(),allow_edits:z.boolean().optional()}).parse(body);
    const code=secret('mfac');
    const req=await database<{state:string;redirect_uri:string}|null>(args.approve?'approve':'deny',
      {...args,actor,code_digest:await digest(code)});
    return req && Array.from(callbacks.values()).includes(req.redirect_uri) ? { redirect_to:bounce(req.redirect_uri,req.state,args.approve?{code}:{error:'access_denied'}) } : null;
  }
  function answer(body: unknown,status=200) {
    return Response.json(body,{status,headers:{'Cache-Control':'no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff'}});
  }
  const error = (code: string) => answer({error:code},400);
  async function publicRequest(request: Request,route: string): Promise<Response|null> {
    const path = new URL(request.url);
    if(request.method==='GET'&&(route==='.well-known/oauth-protected-resource/mcp'||route==='.well-known/oauth-protected-resource')) {
      return answer({resource,authorization_servers:[issuer],scopes_supported:scopes,bearer_methods_supported:['header'],resource_name:'MAKAK FIT'});
    }
    if(request.method==='GET'&&['oauth/.well-known/openid-configuration','oauth/.well-known/oauth-authorization-server','.well-known/oauth-authorization-server/oauth'].includes(route)) {
      return answer({ issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',revocation_endpoint:issuer+'/revoke',
        authorization_response_iss_parameter_supported:true,client_id_metadata_document_supported:true,
        token_endpoint_auth_methods_supported:['none'],revocation_endpoint_auth_methods_supported:['none'],
        response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],
        code_challenge_methods_supported:['S256'],scopes_supported:scopes });
    }
    if(request.method==='GET'&&route==='oauth/authorize') {
      const params=path.searchParams;
      const state=params.get('state')??'';
      const clientId=params.get('client_id')??'';
      const redirect=callbacks.get(clientId);
      if(!redirect||params.get('redirect_uri')!==redirect||!state||state.length>2048) return error('invalid_request');
      const challenge=params.get('code_challenge')??'';
      const requested=(params.get('scope') || readScope).split(/\s+/);
      const invalid = params.get('response_type')!=='code' || params.get('code_challenge_method')!=='S256'
        || !/^[A-Za-z0-9_-]{43}$/.test(challenge) || params.getAll('resource').some(value=>value!==resource);
      const failure = invalid?'invalid_request':requested.some(value=>!scopes.includes(value))?'invalid_scope':null;
      if(failure) return Response.redirect(bounce(redirect,state,{error:failure}),303);
      const created=await database<{id:string}>('begin',{client_id:clientId,redirect_uri:redirect,state,challenge,can_write:requested.includes(writeScope)});
      const target=new URL(portal);
      target.searchParams.set('authorize',created.id);
      return new Response(null,{status:303,headers:{Location:target.href,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
    }
    if(request.method!=='POST'||!['oauth/token','oauth/revoke'].includes(route)) return null;
    if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/x-www-form-urlencoded')) return error('invalid_request');
    const reader=request.body?.getReader();
    if(!reader) return error('invalid_request');
    const decoder=new TextDecoder();
    let form='', size=0;
    try {
      while(true) {
        const part=await reader.read();
        if(part.done)break;
        size+=part.value.byteLength;
        if(size>8192) { await reader.cancel(); return error('invalid_request'); }
        form+=decoder.decode(part.value,{stream:true});
      }
      form+=decoder.decode();
    } finally { reader.releaseLock(); }
    const fields=new URLSearchParams(form);
    const clientId=fields.get('client_id')??'';
    const redirect=callbacks.get(clientId);
    if(!redirect||request.headers.has('Authorization')||fields.has('client_secret')||fields.has('client_assertion')) return error('invalid_client');
    if(fields.getAll('resource').some(value=>value!==resource)) return error('invalid_target');
    if(route==='oauth/revoke') {
      const token=fields.get('token')??'';
      if(tokenShape.test(token)) await database('revoke',{client_id:clientId,digest:await digest(token)});
      return answer({});
    }
    const access_token=secret('mfat'),refresh_token=secret('mfrt');
    const base={client_id:clientId,access_digest:await digest(access_token),refresh_digest:await digest(refresh_token)};
    let grant:Grant|null;
    if(fields.get('grant_type')==='authorization_code') {
      const verifier=proof.safeParse(fields.get('code_verifier'));
      const code=fields.get('code')??'';
      if(!verifier.success||!code.startsWith('mfac_')||!tokenShape.test(code)||fields.get('redirect_uri')!==redirect) return error('invalid_grant');
      grant=await database<Grant|null>('exchange',{...base,code_digest:await digest(code),redirect_uri:redirect,challenge:await pkce(verifier.data)});
    } else if(fields.get('grant_type')==='refresh_token') {
      const old=fields.get('refresh_token')??'';
      if(!old.startsWith('mfrt_')||!tokenShape.test(old)||fields.has('scope')) return error('invalid_grant');
      grant=await database<Grant|null>('refresh',{...base,old_digest:await digest(old)});
    } else return error('unsupported_grant_type');
    return grant?answer({access_token,refresh_token,token_type:'Bearer',expires_in:900,scope:oauthScopes(grant.can_write).join(' ')}):error('invalid_grant');
  }
  return { publicRequest,consent,challenge:'Bearer resource_metadata="'+resourceMetadata+'", scope="'+scopes.join(' ')+'"' };
}

const supabase = import.meta.env.VITE_MAKAK_SUPABASE_URL || 'https://bahrnsuakvfcqfeyvyxp.supabase.co';
// Supabase publishable key. Authorization is enforced by the Edge Function and Postgres.
const publishable = import.meta.env.VITE_MAKAK_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_HOo06UZ1Pveistg9muNPxw_W4DGY2jj';
export const apiUrl = import.meta.env.VITE_MAKAK_HEALTH_API || supabase + '/functions/v1/health';
type Session = { access_token: string; refresh_token: string; expires_at: number };
export type CloudProfile = { id: string; name: string; timezone: string; own: boolean; managed?: boolean; chat_allowed?: boolean | null; birth_date: string | null; read: string[]; write: string[] };
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const sessionKey = 'makak-fit-cloud-session-v1';
function readSession(): Session | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null');
    return value?.access_token && value?.refresh_token && Number.isFinite(value?.expires_at) ? value : null;
  } catch { return null; }
}
let session: Session | null = readSession();
let refreshing: Promise<Session> | undefined;
export const isSignedIn = () => session !== null;
export function saveSession(value: Session | null) {
  session = value;
  try {
    if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value));
    else sessionStorage.removeItem(sessionKey);
  } catch { /* The in-memory session remains available. */ }
}
// Use AbortController rather than the newer AbortSignal.timeout/any helpers:
// some mobile browsers have fetch and AbortController without those helpers.
async function withDeadline<T>(ms: number, run: (signal: AbortSignal) => Promise<T>, parent?: AbortSignal | null) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (parent?.aborted) abort();
  parent?.addEventListener('abort',abort,{ once:true });
  const timer = globalThis.setTimeout(abort,ms);
  try { return await run(controller.signal); }
  finally {
    globalThis.clearTimeout(timer);
    parent?.removeEventListener('abort',abort);
  }
}
async function auth(path: string, body: object) {
  const response = await withDeadline(15000,async signal => {
    try {
      return await fetch(supabase + '/auth/v1/' + path,{
        method:'POST',headers:{apikey:publishable,'Content-Type':'application/json'},
        body:JSON.stringify(body),cache:'no-store',signal,
      });
    } catch (error) {
      if (signal.aborted) throw new ApiError(0,'AUTH_TIMEOUT','Сервер входа не ответил вовремя. Попробуйте ещё раз.');
      if (error instanceof TypeError) throw new ApiError(0,'AUTH_UNREACHABLE','Не удалось связаться с сервером входа. Попробуйте открыть MAKAK FIT в другом браузере или сменить сеть.');
      throw error;
    }
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const message = result?.error_code === 'email_not_confirmed' ? 'Подтвердите адрес почты перед входом.'
      : response.status >= 500 ? 'Сервер входа временно недоступен. Попробуйте позже.'
      : response.status === 429 ? 'Слишком много попыток. Попробуйте позже.'
      : path.startsWith('token') ? 'Не удалось войти. Проверьте почту и пароль.' : 'Регистрация сейчас недоступна. Проверьте введённые данные.';
    throw new ApiError(response.status,result?.error_code ?? 'AUTH_FAILED',message);
  }
  return result;
}
export async function signIn(email: string, password: string, create: boolean) {
  const result = await auth(create ? 'signup?redirect_to=' + encodeURIComponent(location.origin + location.pathname) : 'token?grant_type=password', {email,password});
  if (!result?.access_token) return false;
  saveSession({ access_token:result.access_token,refresh_token:result.refresh_token,expires_at:result.expires_at ?? Date.now()/1000 + result.expires_in });
  return true;
}
export function recoverEmailSession() {
  const parts = new URLSearchParams(location.hash.slice(1));
  if (parts.get('type') !== 'signup' || !parts.get('access_token') || !parts.get('refresh_token')) return;
  // The confirmation link verifies the email. Start a first-party session through the password form.
  history.replaceState(null,'',location.pathname + location.search + '#profile');
}
export async function signOut() {
  const token = session?.access_token;
  saveSession(null);
  if (token) await withDeadline(5000, signal => fetch(supabase + '/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:publishable,Authorization:'Bearer '+token},signal})).catch(()=>undefined);
}
async function access(force: boolean) {
  if (!session) throw new ApiError(401,'AUTH_REQUIRED','Войдите в профиль.');
  if (!force && session.expires_at > Date.now()/1000+60) return session.access_token;
  if (!refreshing) {
    const current = session;
    refreshing = auth('token?grant_type=refresh_token',{refresh_token:current.refresh_token}).then(result => {
      if (session !== current) throw new ApiError(401,'AUTH_REQUIRED','Войдите в профиль.');
      const next = {access_token:result.access_token,refresh_token:result.refresh_token,expires_at:result.expires_at ?? Date.now()/1000 + result.expires_in};
      saveSession(next);
      return next;
    }).catch(error => {
      if (session === current && error instanceof ApiError && [400,401,403].includes(error.status)) saveSession(null);
      throw error;
    }).finally(()=>{refreshing=undefined;});
  }
  return (await refreshing).access_token;
}
export async function call<T>(path: string, body: object = {}, signal?: AbortSignal, binary = false): Promise<T> {
  const request = async (force: boolean) => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener('abort',abort,{once:true});
    const timer = window.setTimeout(abort,25000);
    try { return await fetch(apiUrl + '/' + path,{
    method:'POST', headers:{Authorization:'Bearer '+await access(force),'Content-Type':'application/json'},
          body:JSON.stringify(body),cache:'no-store',signal:controller.signal,
    }); } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
    }
  };
  let response = await request(false);
  if (response.status === 401 && session) response = await request(true);
  if (response.ok && binary) return await response.blob() as T;
  const decoded = await response.json().catch(()=>null);
  if (!response.ok) {
    const fields = Array.isArray(decoded?.error?.details) ? decoded.error.details.slice(0,4)
      .map((item: { field:string; message:string }) => [item.field,item.message].filter(Boolean).join(' — ')).join('. ') : '';
    throw new ApiError(response.status,decoded?.error?.code ?? 'NETWORK_ERROR',
      [decoded?.error?.message ?? 'Сервис временно недоступен.', fields].filter(Boolean).join(' '));
  }
  if (!decoded || !Object.hasOwn(decoded,'data')) throw new ApiError(502,'INVALID_RESPONSE','Не удалось подтвердить ответ сервера.');
  return decoded.data as T;
}
export const errorText = (error: unknown) => error instanceof ApiError ? error.message : 'Соединение прервано. Проверьте интернет и повторите.';

export async function storageRequest(path: string, init: RequestInit = {}) {
  const request = async (force: boolean) => {
    const headers = new Headers(init.headers);
    headers.set('apikey',publishable);
    headers.set('Authorization','Bearer '+await access(force));
    return withDeadline(25000, signal => fetch(supabase+'/storage/v1/'+path,{...init,headers,cache:'no-store',signal}),init.signal);
  };
  let response=await request(false);
  if(response.status===401&&session)response=await request(true);
  if(!response.ok)throw new ApiError(response.status,'PHOTO_STORAGE_UNAVAILABLE','Хранилище фотографий недоступно.');
  return response;
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30_000);
}

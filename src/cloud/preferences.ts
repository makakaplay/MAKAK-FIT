import { defaultSettings, themes, type Settings } from '../profile';

const storageKey = (profile: string) => 'makak-cloud-preferences:'+profile;
export function profilePreferences(profile: string): Settings {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey(profile))??'null') as Partial<Settings>|null;
    if(data?.theme&&themes.includes(data.theme))return {...defaultSettings,...data,id:profile};
  } catch { /* Use the default theme if storage is unavailable. */ }
  return {...defaultSettings,id:profile};
}

export function savePreferences(profile: string, data: Settings) {
  try { localStorage.setItem(storageKey(profile),JSON.stringify(data)); }
  catch { /* Apply the preference in memory for the current session. */ }
}

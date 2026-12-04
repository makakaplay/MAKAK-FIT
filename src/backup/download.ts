import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { encodeBase64 } from './format'

type NativeDownload = { kind: 'native'; bytes: Uint8Array<ArrayBuffer>; name: string }
export type DownloadItem = NativeDownload | { kind: 'web'; href: string; name: string }

const CACHE = 'makak-exports'
const TEN_MINUTES = 10 * 60 * 1000

function removeShareCache(path: string) {
  return Filesystem.rmdir({ directory: Directory.Cache, path, recursive: true }).catch(() => undefined)
}

async function removeStaleShareCache() {
  const contents = await Filesystem.readdir({ directory: Directory.Cache, path: CACHE }).catch(() => null)
  if (!contents) return
  const cutoff = Date.now() - TEN_MINUTES
  await Promise.all(contents.files.filter(file => file.type === 'directory' && /^[a-f0-9-]{36}$/.test(file.name) &&
    typeof file.mtime === 'number' && file.mtime < cutoff).map(file => removeShareCache(`${CACHE}/${file.name}`)))
}

export async function shareDownload({ bytes, name }: NativeDownload) {
  if (!(await Share.canShare()).value) throw new Error('В текущей системе недоступен выбор приложения для сохранения файла.')
  await removeStaleShareCache()
  const folder = `${CACHE}/${crypto.randomUUID()}`
  try {
    const { uri } = await Filesystem.writeFile({ path: `${folder}/${name}`, data: encodeBase64(bytes),
      directory: Directory.Cache, recursive: true })
    await Share.share({ title: name, dialogTitle: 'Сохранить файл', files: [uri] })
  } catch (reason) {
    await removeShareCache(folder)
    const message = reason instanceof Error ? reason.message : String(reason)
    throw new Error(/cancel/i.test(message) ? 'Сохранение файла отменено.' : 'Системе не удалось сохранить файл. Повторите попытку.')
  }
  // The receiving Android app may still need the content URI after the chooser returns.
  window.setTimeout(() => { void removeShareCache(folder) }, TEN_MINUTES)
}

export async function offerDownload(bytes: Uint8Array<ArrayBuffer>, name: string, mime = 'application/zip'): Promise<DownloadItem> {
  if (Capacitor.isNativePlatform()) {
    const item: NativeDownload = { kind: 'native', bytes, name }
    await shareDownload(item)
    return item
  }

  const href = URL.createObjectURL(new Blob([bytes], { type: mime }))
  const link = document.createElement('a')
  link.href = href
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  return { kind: 'web', href, name }
}

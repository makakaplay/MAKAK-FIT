import { validateDataset, type Dataset } from '../store'
import { validateArchiveDomains } from './domain'
import { reportFiles } from './report'
import { decodeText, encodeText, openZip, writeZip, MAX_ZIP_BYTES } from './zip'

const VERSION = 1
import { APP_VERSION } from '../version'
export { APP_VERSION } from '../version'
const FORMAT = 'makak-fit-backup'
const ENCRYPTED_FORMAT = 'makak-fit-encrypted-backup'
const ITERATIONS = 600_000
const ENCRYPTION_CONTEXT = encodeText('MAKAK FIT backup AES-256-GCM v1')
const MAX_PHOTO_BYTES = 5 * 1024 * 1024
const MAX_MANIFEST_BYTES = 256 * 1024
const PHOTO_FIELDS = new Set(['photo', 'image', 'photoDataUrl', 'imageDataUrl'])
const PRIVATE_KEYS = /^(?:accesstoken|authtoken|bearertoken|refreshtoken|idtoken|token|password|passphrase|pin|pinhash|pinsalt|lockhash|locksalt|lockenabled|secret|clientsecret|apikey|privatekey|authorization|biometriccredential|biometricsenabled)$/i
const DIRECTORIES = ['progress_photos/', 'attachments/']
const DOCUMENTS = new Set([
  'README.txt', 'full_backup.json', 'profile.json', 'settings.json', 'training_programs.json', 'recipes.json',
  'wearable_data.json', 'recommendations.json', 'workouts.csv', 'workout_sets.csv', 'exercises.csv',
  'personal_records.csv', 'nutrition.csv', 'products.csv', 'water.csv', 'sleep.csv', 'sleep_stages.csv',
  'body_measurements.csv', 'wellbeing.csv', 'activity.csv', 'heart_rate.csv', 'report.html', ...DIRECTORIES,
])
const ASSET_PATH = /^(?:progress_photos|attachments)\/photo-\d{4}\.(png|jpg|webp)$/

type JsonRecord = Record<string, unknown>
type Bytes = Uint8Array<ArrayBuffer>
type ArchiveFiles = Map<string, Bytes>
type PhotoType = 'png' | 'jpg' | 'webp'
export type BackupOptions = { photos?: boolean; cycle?: boolean; health?: boolean; password?: string }
type FileInfo = { path: string; size: number; sha256: string }
export type BackupInfo = {
  applicationVersion: string
  schemaVersion: number
  createdAt: string
  photos: number
  encrypted: boolean
}
export type BackupPreview = { data: Dataset; info: BackupInfo }

export class BackupPasswordRequired extends Error {
  constructor() {
    super('Введите пароль этой резервной копии.')
    this.name = 'BackupPasswordRequired'
  }
}

function isObject(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function jsonFile(value: unknown) {
  return encodeText(JSON.stringify(value, null, 2))
}

function loadJson(files: ArchiveFiles, path: string, maximum = MAX_ZIP_BYTES): unknown {
  const file = files.get(path)
  if (!file || file.length > maximum) throw new Error(`В ZIP отсутствует или слишком велик файл ${path}.`)
  try {
    return JSON.parse(decodeText(file)) as unknown
  } catch {
    throw new Error(`Повреждён JSON-файл ${path}.`)
  }
}

function webCrypto() {
  if (!globalThis.crypto?.subtle) throw new Error('Для резервных копий откройте приложение через HTTPS или в установленной версии.')
  return globalThis.crypto
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

function fromHex(text: string): Bytes {
  return Uint8Array.from({ length: text.length / 2 }, (_, index) => parseInt(text.slice(index * 2, index * 2 + 2), 16))
}

async function checksum(bytes: Bytes) {
  return toHex(new Uint8Array(await webCrypto().subtle.digest('SHA-256', bytes)))
}

export function encodeBase64(bytes: Bytes) {
  const pieces: string[] = []
  for (let offset = 0; offset < bytes.length; offset += 32766) {
    pieces.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 32766))))
  }
  return pieces.join('')
}

function hasHeader(bytes: Uint8Array, offset: number, header: number[]) {
  return header.every((byte, index) => bytes[offset + index] === byte)
}

function photoMatches(bytes: Uint8Array, type: PhotoType) {
  if (bytes.length > MAX_PHOTO_BYTES) return false
  if (type === 'png') return hasHeader(bytes, 0, [137, 80, 78, 71, 13, 10, 26, 10])
  if (type === 'jpg') return hasHeader(bytes, 0, [255, 216, 255])
  return hasHeader(bytes, 0, [82, 73, 70, 70]) && hasHeader(bytes, 8, [87, 69, 66, 80])
}

function storePhoto(value: string, files: ArchiveFiles, isBody: boolean) {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2].length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4) {
    throw new Error('Резервная копия поддерживает изображения PNG, JPEG и WebP размером до 5 МБ.')
  }
  const format: PhotoType = match[1] === 'jpeg' ? 'jpg' : match[1] as PhotoType
  const binary = atob(match[2])
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
  if (!photoMatches(bytes, format)) throw new Error('Одно из локальных изображений повреждено.')
  const directory = isBody ? 'progress_photos' : 'attachments'
  const path = `${directory}/photo-${String(files.size).padStart(4, '0')}.${format}`
  files.set(path, bytes)
  return { $makakAttachment: path }
}

function prepareDataset(data: Dataset, options: BackupOptions, files: ArchiveFiles) {
  const omit = new Set(['deviceConnections'])
  if (!options.cycle) omit.add('cycle')
  if (!options.health) omit.add('healthRecords')

  function prepare(value: unknown, collection: string): unknown {
    if (Array.isArray(value)) return value.map(item => prepare(item, collection))
    if (!isObject(value)) return value
    const entries: [string, unknown][] = []
    for (const [key, nested] of Object.entries(value)) {
      if (nested === undefined || PRIVATE_KEYS.test(key.replaceAll(/[^a-z]/gi, '')) ||
        (!options.health && (key === 'healthNotes' || key === 'birthDate')) || (!options.cycle && key === 'cycleEnabled')) continue
      if (PHOTO_FIELDS.has(key)) {
        if (options.photos && typeof nested === 'string' && nested) {
          entries.push([key, storePhoto(nested, files, collection === 'bodyMeasurements')])
        }
        continue
      }
      entries.push([key, prepare(nested, collection)])
    }
    return Object.fromEntries(entries)
  }

  return Object.fromEntries(Object.entries(data).filter(([key]) => !omit.has(key))
    .map(([key, value]) => [key, prepare(value, key)])) as Dataset
}

function restoreDataset(value: unknown, photos: ArchiveFiles, include: JsonRecord) {
  if (!isObject(value)) throw new Error('Некорректный набор данных.')
  const used = new Set<string>()

  function restore(element: unknown, depth: number): unknown {
    if (depth > 32) throw new Error('В архиве слишком глубокая вложенность.')
    if (Array.isArray(element)) return element.map(item => restore(item, depth + 1))
    if (!isObject(element)) return element
    const entries: [string, unknown][] = []
    for (const [key, nested] of Object.entries(element)) {
      if (PRIVATE_KEYS.test(key.replaceAll(/[^a-z]/gi, '')) || (!include.health && (key === 'healthNotes' || key === 'birthDate')) ||
        (!include.cycle && key === 'cycleEnabled')) continue
      if (!PHOTO_FIELDS.has(key)) {
        entries.push([key, restore(nested, depth + 1)])
        continue
      }
      if (!isObject(nested) || Object.keys(nested).length !== 1 || typeof nested.$makakAttachment !== 'string') {
        throw new Error('Недопустимая ссылка на изображение.')
      }
      const path = nested.$makakAttachment
      const type = ASSET_PATH.exec(path)?.[1] as PhotoType | undefined
      const image = photos.get(path)
      if (!type || !image || !photoMatches(image, type) || used.has(path) || !include.photos) {
        throw new Error('Отсутствующее, повреждённое или повторно использованное изображение.')
      }
      used.add(path)
      entries.push([key, 'data:image/' + (type === 'jpg' ? 'jpeg' : type) + ';base64,' + encodeBase64(image)])
    }
    return Object.fromEntries(entries)
  }

  const entries = Object.entries(value).filter(([key]) => key !== 'deviceConnections' &&
    (key !== 'healthRecords' || include.health) && (key !== 'cycle' || include.cycle))
  const data = Object.fromEntries(entries.map(([name, collection]) => [name, restore(collection, 0)]))
  if (used.size !== photos.size) throw new Error('В ZIP есть изображения без соответствующих записей.')
  return validateArchiveDomains(validateDataset(data))
}

async function describeFiles(files: ArchiveFiles): Promise<FileInfo[]> {
  const result: FileInfo[] = []
  for (const [path, content] of files) result.push({ path, size: content.length, sha256: await checksum(content) })
  return result
}

async function verifyFiles(files: ArchiveFiles, items: unknown) {
  if (!Array.isArray(items) || items.length !== files.size - 1) throw new Error('Список файлов архива не совпадает с манифестом.')
  const checked = new Set<string>()
  for (const item of items) {
    if (!isObject(item) || typeof item.path !== 'string' || item.path === 'manifest.json' || checked.has(item.path)) {
      throw new Error('Манифест содержит недопустимое или повторяющееся имя файла.')
    }
    const bytes = files.get(item.path)
    if (!bytes || bytes.length !== item.size || typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)) {
      throw new Error(`Отсутствующий файл или неверные метаданные: ${item.path}`)
    }
    if (await checksum(bytes) !== item.sha256) throw new Error(`Контрольная сумма файла не совпадает: ${item.path}`)
    checked.add(item.path)
  }
}

async function passwordKey(password: string, salt: Bytes, use: 'encrypt' | 'decrypt') {
  if (password.length > 200) throw new Error('Пароль должен содержать не более 200 символов.')
  const api = webCrypto().subtle
  const base = await api.importKey('raw', encodeText(password), 'PBKDF2', false, ['deriveKey'])
  return api.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, [use])
}

async function encryptArchive(archive: Bytes, password: string) {
  if (password.length < 8) throw new Error('Пароль должен содержать не менее 8 символов.')
  const crypto = webCrypto()
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await passwordKey(password, salt, 'encrypt')
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: ENCRYPTION_CONTEXT }, key, archive))
  const manifest = { format: ENCRYPTED_FORMAT, version: VERSION, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA-256',
    iterations: ITERATIONS, salt: toHex(salt), iv: toHex(iv), files: [{ path: 'backup.enc', size: ciphertext.length, sha256: await checksum(ciphertext) }] }
  return writeZip(new Map([['manifest.json', jsonFile(manifest)], ['backup.enc', ciphertext]]))
}

async function decryptArchive(files: ArchiveFiles, manifest: JsonRecord, password: string | undefined) {
  const content = files.get('backup.enc')
  if (files.size !== 2 || !content || manifest.version !== VERSION || manifest.iterations !== ITERATIONS ||
    manifest.cipher !== 'AES-256-GCM' || manifest.kdf !== 'PBKDF2-SHA-256' || typeof manifest.salt !== 'string' ||
    !/^[a-f0-9]{32}$/.test(manifest.salt) || typeof manifest.iv !== 'string' || !/^[a-f0-9]{24}$/.test(manifest.iv)) {
    throw new Error('Неподдерживаемый формат зашифрованной копии.')
  }
  await verifyFiles(files, manifest.files)
  if (!password) throw new BackupPasswordRequired()
  const key = await passwordKey(password, fromHex(manifest.salt), 'decrypt')
  try {
    const options = { name: 'AES-GCM', iv: fromHex(manifest.iv), additionalData: ENCRYPTION_CONTEXT }
    return new Uint8Array(await webCrypto().subtle.decrypt(options, key, content))
  } catch {
    throw new Error('Неверный пароль или повреждённые зашифрованные данные.')
  }
}

const readme = `MAKAK FIT — резервная копия

Для восстановления откройте «Резервные копии» в приложении и выберите этот ZIP.
Подробные данные хранятся в full_backup.json. Файлы CSV используют UTF-8 с BOM,
точку с запятой для столбцов и точку для десятичных чисел. В Excel можно выбрать
эти настройки в мастере «Из текста/CSV». Для чтения автономного отчёта
извлеките report.html и откройте его в браузере.

В архиве могут быть персональные данные. Храните его в безопасном месте.
Восстановление не подключает устройства автоматически. Доступы выдаются заново.
`;

export async function createBackup(data: Dataset, options: BackupOptions = {}) {
  const files: ArchiveFiles = new Map(DIRECTORIES.map(directory => [directory, new Uint8Array()]))
  const createdAt = new Date().toISOString()
  const safeData = prepareDataset(data, options, files)
  files.set('README.txt', encodeText(readme))
  files.set('full_backup.json', jsonFile(safeData))
  files.set('profile.json', jsonFile(safeData.profile?.[0] ?? null))
  files.set('settings.json', jsonFile({ application: safeData.settings?.[0] ?? {}, journals: safeData.journalSettings?.[0] ?? {},
    workouts: safeData.workoutPreferences?.[0] ?? {}, reminders: safeData.reminders ?? [] }))
  files.set('training_programs.json', jsonFile(safeData.programs ?? []))
  files.set('recipes.json', jsonFile(safeData.recipes ?? []))
  files.set('wearable_data.json', jsonFile(safeData.healthRecords ?? []))
  files.set('recommendations.json', jsonFile(safeData.recommendations ?? []))
  for (const [name, content] of reportFiles(safeData, createdAt)) files.set(name, content)
  files.set('manifest.json', jsonFile({
    format: FORMAT, version: VERSION, applicationVersion: APP_VERSION, schemaVersion: VERSION, createdAt,
    compatibility: { minApplicationVersion: '1.0.0', storage: 'IndexedDB' },
    includes: { photos: !!options.photos, cycle: !!options.cycle, health: !!options.health },
    files: await describeFiles(files),
  }))
  const archive = writeZip(files)
  return options.password ? encryptArchive(archive, options.password) : archive
}

export async function readBackup(bytes: Uint8Array, password?: string): Promise<BackupPreview> {
  let files = await openZip(bytes)
  let manifest = loadJson(files, 'manifest.json', MAX_MANIFEST_BYTES)
  let encrypted = false
  if (isObject(manifest) && manifest.format === ENCRYPTED_FORMAT) {
    files = await openZip(await decryptArchive(files, manifest, password))
    manifest = loadJson(files, 'manifest.json', MAX_MANIFEST_BYTES)
    encrypted = true
  }
  if (!isObject(manifest) || manifest.format !== FORMAT) throw new Error('Неподдерживаемый формат резервной копии MAKAK FIT.')
  if (manifest.version !== VERSION || manifest.schemaVersion !== VERSION) {
    throw new Error('Эта версия структуры резервной копии несовместима с приложением.')
  }
  if (typeof manifest.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(manifest.createdAt) ||
    !Number.isFinite(Date.parse(manifest.createdAt)) || typeof manifest.applicationVersion !== 'string' ||
    !/^\d+\.\d+\.\d+$/.test(manifest.applicationVersion) || !isObject(manifest.includes) ||
    ['photos', 'cycle', 'health'].some(key => typeof (manifest as JsonRecord & { includes: JsonRecord }).includes[key] !== 'boolean')) {
    throw new Error('Некорректные метаданные резервной копии.')
  }
  await verifyFiles(files, manifest.files)
  const photos: ArchiveFiles = new Map()
  for (const [name, content] of files) {
    if (ASSET_PATH.test(name)) photos.set(name, content)
    else if (name !== 'manifest.json' && !DOCUMENTS.has(name)) throw new Error('Неподдерживаемый файл в резервной копии.')
  }
  const data = restoreDataset(loadJson(files, 'full_backup.json'), photos, manifest.includes)
  return { data, info: {
    applicationVersion: manifest.applicationVersion, schemaVersion: VERSION, createdAt: manifest.createdAt,
    photos: photos.size, encrypted,
  } }
}

export const MAX_ZIP_BYTES = 64 * 1024 * 1024
const MAX_FILE_BYTES = 32 * 1024 * 1024
const MAX_FILES = 512
const FILE_SIGNATURE = 0x04034b50
const CENTRAL_SIGNATURE = 0x02014b50
const END_SIGNATURE = 0x06054b50
const DESCRIPTOR_SIGNATURE = 0x08074b50
const UTF8 = 0x800
const DESCRIPTOR = 0x8
const FILE_HEADER = 30
const CENTRAL_HEADER = 46
const END_HEADER = 22
const WINDOWS_RESERVED = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i
const UNSAFE_CHARACTER = /[\\:*?"<>|\p{Cc}]/u
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export const encodeText = (value: string) => encoder.encode(value)
export const decodeText = (value: Uint8Array) => decoder.decode(value)

const crcTable = Uint32Array.from({ length: 256 }, (_, part) => {
  for (let bit = 0; bit < 8; bit++) part = (part >>> 1) ^ ((part & 1) ? 0xedb88320 : 0)
  return part >>> 0
})

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return (crc ^ 0xffffffff) >>> 0
}

function nameKey(name: string): string {
  const path = name.endsWith('/') ? name.slice(0, -1) : name
  const parts = path.split('/')
  if (name.length > 240 || parts.some(part => !part || part.startsWith('.') || /[ .]$/.test(part) ||
    WINDOWS_RESERVED.test(part) || UNSAFE_CHARACTER.test(part))) {
    throw new Error('В ZIP обнаружено недопустимое имя файла.')
  }
  return path.normalize('NFC').toLowerCase()
}

function verifyName(name: string, names: Set<string>) {
  const key = nameKey(name)
  if (names.has(key)) throw new Error('В ZIP повторяется имя файла.')
  names.add(key)
}

function verifySize(name: string, size: number, total: number) {
  const limit = name === 'backup.enc' ? MAX_ZIP_BYTES - 1024 : MAX_FILE_BYTES
  if (size > limit || total > MAX_ZIP_BYTES || (name.endsWith('/') && size !== 0)) {
    throw new Error('ZIP превышает допустимый размер данных.')
  }
}

function viewOf(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

export function writeZip(files: ReadonlyMap<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  if (!files.size || files.size > MAX_FILES) throw new Error('Недопустимое количество файлов ZIP.')
  const names = new Set<string>()
  let localSize = 0
  let centralSize = 0
  const entries = Array.from(files, ([name, data]) => {
    verifyName(name, names)
    const nameBytes = encodeText(name)
    const offset = localSize
    localSize += FILE_HEADER + nameBytes.length + data.length
    centralSize += CENTRAL_HEADER + nameBytes.length
    verifySize(name, data.length, localSize + centralSize + END_HEADER)
    return { name, nameBytes, data, offset, crc: crc32(data) }
  })

  const bytes = new Uint8Array(localSize + centralSize + END_HEADER)
  const view = viewOf(bytes)
  let central = localSize
  for (const { name, nameBytes, data, offset, crc } of entries) {
    view.setUint32(offset, FILE_SIGNATURE, true)
    view.setUint16(offset + 4, 20, true)
    view.setUint16(offset + 6, UTF8, true)
    view.setUint16(offset + 12, 0x21, true)
    view.setUint32(offset + 14, crc, true)
    view.setUint32(offset + 18, data.length, true)
    view.setUint32(offset + 22, data.length, true)
    view.setUint16(offset + 26, nameBytes.length, true)
    bytes.set(nameBytes, offset + FILE_HEADER)
    bytes.set(data, offset + FILE_HEADER + nameBytes.length)

    view.setUint32(central, CENTRAL_SIGNATURE, true)
    view.setUint16(central + 4, 20, true)
    view.setUint16(central + 6, 20, true)
    view.setUint16(central + 8, UTF8, true)
    view.setUint16(central + 14, 0x21, true)
    view.setUint32(central + 16, crc, true)
    view.setUint32(central + 20, data.length, true)
    view.setUint32(central + 24, data.length, true)
    view.setUint16(central + 28, nameBytes.length, true)
    if (name.endsWith('/')) view.setUint32(central + 38, 0x10, true)
    view.setUint32(central + 42, offset, true)
    bytes.set(nameBytes, central + CENTRAL_HEADER)
    central += CENTRAL_HEADER + nameBytes.length
  }

  view.setUint32(central, END_SIGNATURE, true)
  view.setUint16(central + 8, entries.length, true)
  view.setUint16(central + 10, entries.length, true)
  view.setUint32(central + 12, centralSize, true)
  view.setUint32(central + 16, localSize, true)
  return bytes
}

interface ZipEntry {
  name: string
  flags: number
  method: number
  crc: number
  packed: number
  size: number
  offset: number
}

function readName(bytes: Uint8Array): string {
  try {
    return decodeText(bytes)
  } catch {
    throw new Error('В ZIP обнаружено недопустимое имя файла.')
  }
}

function readDirectory(bytes: Uint8Array, view: DataView): { entries: ZipEntry[]; directory: number } {
  const minimum = Math.max(0, bytes.length - END_HEADER - 65_535)
  let end = bytes.length - END_HEADER
  while (end >= minimum && (view.getUint32(end, true) !== END_SIGNATURE ||
    end + END_HEADER + view.getUint16(end + 20, true) !== bytes.length)) end--
  if (end < minimum) throw new Error('Не найден конец каталога ZIP.')

  const count = view.getUint16(end + 10, true)
  const directory = view.getUint32(end + 16, true)
  if (!count || count > MAX_FILES || view.getUint16(end + 4, true) !== 0 ||
    view.getUint16(end + 6, true) !== 0 || view.getUint16(end + 8, true) !== count ||
    directory + view.getUint32(end + 12, true) !== end) {
    throw new Error('Некорректный или неподдерживаемый каталог ZIP.')
  }

  const names = new Set<string>()
  const entries: ZipEntry[] = []
  let position = directory
  let total = 0
  for (let index = 0; index < count; index++) {
    if (position + CENTRAL_HEADER > end || view.getUint32(position, true) !== CENTRAL_SIGNATURE) {
      throw new Error('Повреждён каталог ZIP.')
    }
    const nameLength = view.getUint16(position + 28, true)
    const nameStart = position + CENTRAL_HEADER
    const next = nameStart + nameLength + view.getUint16(position + 30, true) + view.getUint16(position + 32, true)
    if (next > end || view.getUint16(position + 34, true) !== 0) throw new Error('Повреждён каталог ZIP.')

    const name = readName(bytes.subarray(nameStart, nameStart + nameLength))
    verifyName(name, names)
    const flags = view.getUint16(position + 8, true)
    const method = view.getUint16(position + 10, true)
    const allowedFlags = UTF8 | DESCRIPTOR | (method === 8 ? 0x6 : 0)
    if ((method !== 0 && method !== 8) || (flags & ~allowedFlags)) {
      throw new Error('Неподдерживаемый метод упаковки ZIP.')
    }
    const size = view.getUint32(position + 24, true)
    const packed = view.getUint32(position + 20, true)
    const offset = view.getUint32(position + 42, true)
    total += size
    verifySize(name, size, total)
    if (offset >= directory || packed > bytes.length || (method === 0 && packed !== size)) {
      throw new Error('Некорректный размер или смещение данных ZIP.')
    }
    entries.push({ name, flags, method, crc: view.getUint32(position + 16, true), packed, size, offset })
    position = next
  }
  if (position !== end) throw new Error('Повреждён каталог ZIP.')
  return { entries: entries.sort((a, b) => a.offset - b.offset), directory }
}

function matchesIntegrityFields(view: DataView, offset: number, entry: ZipEntry) {
  return view.getUint32(offset, true) === entry.crc &&
    view.getUint32(offset + 4, true) === entry.packed && view.getUint32(offset + 8, true) === entry.size
}

function getPackedData(bytes: Uint8Array, view: DataView, entry: ZipEntry, end: number) {
  const { offset, flags, method, name, packed } = entry
  if (offset + FILE_HEADER > end || view.getUint32(offset, true) !== FILE_SIGNATURE ||
    view.getUint16(offset + 6, true) !== flags || view.getUint16(offset + 8, true) !== method) {
    throw new Error('Несоответствие заголовков ZIP.')
  }
  const nameLength = view.getUint16(offset + 26, true)
  const nameStart = offset + FILE_HEADER
  const dataStart = nameStart + nameLength + view.getUint16(offset + 28, true)
  const dataEnd = dataStart + packed
  if (dataEnd > end || readName(bytes.subarray(nameStart, nameStart + nameLength)) !== name) {
    throw new Error('Несоответствие заголовков ZIP.')
  }

  if (flags & DESCRIPTOR) {
    const signed = end - dataEnd === 16 && view.getUint32(dataEnd, true) === DESCRIPTOR_SIGNATURE
    const fieldsOffset = dataEnd + (signed ? 4 : 0)
    if (end - fieldsOffset !== 12 || !matchesIntegrityFields(view, fieldsOffset, entry)) {
      throw new Error('Повреждён дескриптор ZIP.')
    }
  } else if (dataEnd !== end || !matchesIntegrityFields(view, offset + 14, entry)) {
    throw new Error('Несоответствие заголовков ZIP.')
  }
  return bytes.subarray(dataStart, dataEnd)
}

async function inflate(packed: Uint8Array, expected: number): Promise<Uint8Array<ArrayBuffer>> {
  let stream: DecompressionStream
  try {
    stream = new DecompressionStream('deflate-raw')
  } catch {
    throw new Error('Это устройство не открывает ZIP, повторно сжатые методом DEFLATE.')
  }
  const reader = new Blob([packed.slice()]).stream().pipeThrough(stream).getReader()
  const output = new Uint8Array(expected)
  let offset = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (offset + value.length > expected) {
        await reader.cancel()
        throw new Error('Распакованный файл превышает объявленный размер.')
      }
      output.set(value, offset)
      offset += value.length
    }
  } finally {
    reader.releaseLock()
  }
  if (offset !== expected) throw new Error('Распакованный файл не соответствует объявленному размеру.')
  return output
}

export async function openZip(bytes: Uint8Array, limits?: { files: number; expandedBytes: number }): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
  if (bytes.length < END_HEADER || bytes.length > MAX_ZIP_BYTES) throw new Error('Недопустимый размер файла ZIP.')
  const view = viewOf(bytes)
  const { entries, directory } = readDirectory(bytes, view)
  if (limits && (entries.length > limits.files || entries.reduce((sum, entry) => sum + entry.size, 0) > limits.expandedBytes)) {
    throw new Error('В ZIP превышен допустимый размер или количество файлов.')
  }
  if (entries[0].offset !== 0) throw new Error('Некорректное начало ZIP.')

  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  for (const [index, entry] of entries.entries()) {
    const packed = getPackedData(bytes, view, entry, entries[index + 1]?.offset ?? directory)
    const data = entry.method === 0 ? packed.slice() : await inflate(packed, entry.size)
    if (crc32(data) !== entry.crc) throw new Error(`Ошибка CRC: ${entry.name}`)
    files.set(entry.name, data)
  }
  return files
}

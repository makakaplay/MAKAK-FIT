import { describe, expect, it } from 'vitest'
import { deflateRawSync } from 'node:zlib'
import { crc32, decodeText, encodeText, openZip, writeZip } from './zip'

describe('защищённое чтение ZIP', () => {
  it('круговой экспорт сохраняет кириллицу и бинарные данные', async () => {
    const files = new Map([
      ['manifest.json', encodeText('Макака')],
      ['attachments/a.png', new Uint8Array([0, 98, 255])],
    ])
    const result = await openZip(writeZip(files))
    expect(decodeText(result.get('manifest.json')!)).toBe('Макака')
    expect(result.get('attachments/a.png')).toEqual(files.get('attachments/a.png'))
  })

  it('не принимает опасные пути и имена, совпадающие без учёта регистра', () => {
    const bytes = encodeText('тест')
    expect(() => writeZip(new Map([['../manifest.json', bytes]]))).toThrow()
    expect(() => writeZip(new Map([['a.json', bytes], ['A.json', bytes]]))).toThrow()
  })

  it('отклоняет нарушение контрольной суммы и подмену локального пути', async () => {
    const archive = writeZip(new Map([['a.json', encodeText('abc')]]))
    const corrupt = archive.slice()
    corrupt[36] ^= 0xff
    await expect(openZip(corrupt)).rejects.toThrow('CRC')
    const mismatched = archive.slice()
    mismatched[30] = 98
    await expect(openZip(mismatched)).rejects.toThrow('заголовков')
  })

  it('проверяет путь во входящем каталоге до извлечения', async () => {
    const archive = writeZip(new Map([['abc.json', encodeText('abc')]]))
    const central = 30 + 'abc.json'.length + 3
    archive.set(encodeText('../a.txt'), central + 46)
    await expect(openZip(archive)).rejects.toThrow('имя')
  })

  it('читает DEFLATE и останавливает распаковку при превышении объявленного размера', async () => {
    const source = encodeText('Осознанное движение. '.repeat(200))
    const compressed = deflateRawSync(source)
    const prototype = writeZip(new Map([['a.json', compressed]]))
    const fields = new DataView(prototype.buffer)
    const central = 30 + 'a.json'.length + compressed.length
    fields.setUint16(8, 8, true)
    fields.setUint16(central + 10, 8, true)
    fields.setUint32(14, crc32(source), true)
    fields.setUint32(central + 16, crc32(source), true)
    fields.setUint32(22, source.length, true)
    fields.setUint32(central + 24, source.length, true)
    expect((await openZip(prototype)).get('a.json')).toEqual(source)
    fields.setUint32(22, 1, true)
    fields.setUint32(central + 24, 1, true)
    await expect(openZip(prototype)).rejects.toThrow('размер')
  })
})

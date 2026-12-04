import { describe, expect, it } from 'vitest'
import { APP_VERSION, BackupPasswordRequired, createBackup, readBackup } from './format'
import { decodeText, encodeText, openZip, writeZip } from './zip'

const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf5sAAAAASUVORK5CYII='
const dataset = {
  profile: [{ id: 'local', name: '<img src=x onerror=alert(1)>', interface: 'female', units: 'metric',
    birthDate: '2000-12-01', healthNotes: 'Приватная запись профиля', accessToken: 'secret' }],
  water: [{ id: 'water-a', date: '2026-12-04', ml: 300 }],
  nutrition: [{ id: 'meal-a', name: '\t=1+2', meal: 'Обед', date: '2026-12-04', grams: 250, kcal: 400, protein: 22, fat: 10, carbs: 55, photo }],
  cycle: [{ id: 'cycle-a', date: '2026-12-04', flow: 'Средняя', symptoms: '', note: 'Приватная запись' }],
  deviceConnections: [{ id: 'server-a', token: 'secret' }],
}

describe('резервные копии MAKAK FIT', () => {
  it('восстанавливает обычные данные, экранирует отчёт и исключает чувствительную информацию по умолчанию', async () => {
    const bytes = await createBackup(dataset)
    const restored = await readBackup(bytes)
    expect(restored.data.water).toEqual(dataset.water)
    expect(restored.data.nutrition[0]).not.toHaveProperty('photo')
    expect(restored.data.profile[0]).not.toHaveProperty('accessToken')
    expect(restored.data.profile[0]).not.toHaveProperty('birthDate')
    expect(restored.data.profile[0]).not.toHaveProperty('healthNotes')
    expect(restored.data.cycle).toBeUndefined()
    expect(restored.data.deviceConnections).toBeUndefined()
    const files = await openZip(bytes)
    const report = decodeText(files.get('report.html')!)
    expect(report).toContain('&lt;img')
    expect(report).not.toContain('<img src=x')
    expect(decodeText(files.get('nutrition.csv')!)).toContain(`"'\t=1+2"`)
  })

  it('хранит фото отдельным файлом и возвращает его в запись при восстановлении', async () => {
    const bytes = await createBackup(dataset, { photos: true, cycle: true, health: true })
    const files = await openZip(bytes)
    const attachments = [...files.keys()].filter(name => /^attachments\/.+\.png$/.test(name))
    expect(attachments).toHaveLength(1)
    expect(decodeText(files.get('full_backup.json')!)).not.toContain('base64')
    const restored = await readBackup(bytes)
    expect(restored.data.nutrition).toEqual(dataset.nutrition)
    expect(restored.data.cycle).toEqual(dataset.cycle)
    expect(restored.data.profile[0]).toHaveProperty('birthDate', '2000-12-01')
  })

  it('отклоняет валидный ZIP с изменённым файлом и устаревшей контрольной суммой', async () => {
    const files = await openZip(await createBackup(dataset))
    const report = files.get('report.html')!
    report[report.length - 1] = report[report.length - 1] === 32 ? 10 : 32
    await expect(readBackup(writeZip(files))).rejects.toThrow('Контрольная сумма')
    files.set('manifest.json', encodeText('{}'))
    await expect(readBackup(writeZip(files))).rejects.toThrow('формат')
  })

  it('проверяет формы вложенных пользовательских данных после сверки контрольных сумм', async () => {
    const programs = [{ id: 'bad-program', title: 'План', description: '', days: { 0: 1 }, exercises: [] }]
    const bytes = await createBackup({ ...dataset, programs })
    await expect(readBackup(bytes)).rejects.toThrow('programs')
  })

  it('аутентифицированно шифрует весь набор и требует правильный пароль', async () => {
    const bytes = await createBackup(dataset, { password: 'сильный пароль', cycle: true })
    const outer = await openZip(bytes)
    expect([...outer.keys()]).toEqual(['manifest.json', 'backup.enc'])
    await expect(readBackup(bytes)).rejects.toBeInstanceOf(BackupPasswordRequired)
    await expect(readBackup(bytes, 'другой пароль')).rejects.toThrow('пароль')
    expect((await readBackup(bytes, 'сильный пароль')).data.cycle).toEqual(dataset.cycle)
  })
})


describe('2.0 archive regression',()=>{
  it('round-trips 10 000 journal entries with the original schema',async()=>{
    const water=Array.from({length:10000},(_,i)=>({id:'water-'+i,date:'2026-01-01',ml:100+i%300}));
    const bytes=await createBackup({water});
    const result=await readBackup(bytes);
    expect(result.info.schemaVersion).toBe(1);
    expect(result.info.applicationVersion).toBe(APP_VERSION);
    expect(result.data.water).toEqual(water);
  },30000);
});

import { describe, expect, it } from 'vitest'
import { importCsvHistory, parseHistoryCsv, suggestCsvExercises } from './historyCsv'
import { exerciseCatalog } from './catalog'
import { sessionTotals } from './engine'

describe('импорт истории CSV', () => {
  it('сохраняет время, RPE, многострочную заметку и подходы одной тренировки Hevy', async () => {
    const csv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
      '"Верх, А","4 Dec 2026, 18:30","4 Dec 2026, 19:10","Первая\nстрока",Bench Press (Barbell),1,Пауза,0,warmup,20,10,,,',
      '"Верх, А","4 Dec 2026, 18:30","4 Dec 2026, 19:10","Первая\nстрока",Bench Press (Barbell),1,Пауза,1,normal,50,10,,,8.5',
    ].join('\r\n')
    const preview = parseHistoryCsv(csv)
    expect(preview.source).toBe('Hevy')
    const bench = exerciseCatalog.find(item => item.id === 'bench-press')!
    const resolve = new Map([['Bench Press (Barbell)', bench]])
    const batch = await importCsvHistory(preview, resolve, [])
    expect(batch.rows).toHaveLength(1)
    const [{ data }] = batch.rows
    expect(data.endedAt! - data.startedAt).toBe(40 * 60 * 1000)
    expect(data.note).toBe('Первая\nстрока')
    expect(data.exercises[0].sets[1].rpe).toBe(8.5)
    expect(sessionTotals(data)).toMatchObject({ warmup: 1, work: 1, totalVolume: 700, volume: 500 })
    expect(await importCsvHistory(preview, resolve, batch.rows)).toEqual({ rows: [], duplicates: 1 })
  })

  it('требует единицу в Strong и переводит фунты в килограммы', async () => {
    const parsed = parseHistoryCsv('Date,Workout Name,Exercise Name,Set Order,Weight,Reps,Workout Duration\n2026-12-04 18:00:00,Зал,bench-press,1,110,5,45m 10s')
    const matches = suggestCsvExercises(parsed, exerciseCatalog)
    expect(matches.get('bench-press')?.id).toBe('bench-press')
    await expect(importCsvHistory(parsed, matches, [])).rejects.toThrow('единицы')
    const { rows } = await importCsvHistory(parsed, matches, [], 'lb')
    expect(rows[0].data.exercises[0].sets[0].kg).toBeCloseTo(49.895, 3)
    expect(rows[0].data.endedAt! - rows[0].data.startedAt).toBe(2_710_000)
  })

  it('отклоняет неизвестные столбцы, смешанные группы, невозможные числа и повреждённые кавычки', () => {
    expect(() => parseHistoryCsv('whatever,foo\n1,2')).toThrow()
    expect(() => parseHistoryCsv('date,title,exercise,kg,reps\n2026-12-04,Зал,Жим,-20,10')).toThrow()
    expect(() => parseHistoryCsv('date,title,exercise,kg,reps\n2026-12-04,Зал,"Жим,20,10')).toThrow()
  })

  it('распознаёт повторяющиеся строки с заданным номером и перестановку строк при повторном импорте', async () => {
    const header = 'title,start_time,end_time,exercise_title,set_index,set_type,weight_kg,reps'
    const a = 'Тест,2026-12-04T10:00:00Z,2026-12-04T10:25:00Z,bench-press,0,normal,50,5'
    const b = 'Тест,2026-12-04T10:00:00Z,2026-12-04T10:25:00Z,bench-press,1,normal,55,5'
    const parsed = parseHistoryCsv([header, a, a, b].join('\n'))
    const mapped = suggestCsvExercises(parsed, exerciseCatalog)
    const first = await importCsvHistory(parsed, mapped, [])
    expect(sessionTotals(first.rows[0].data).completed).toBe(2)
    await expect(importCsvHistory(parseHistoryCsv([header, b, a].join('\n')), mapped, first.rows)).resolves.toEqual({ rows: [], duplicates: 1 })
  })
})

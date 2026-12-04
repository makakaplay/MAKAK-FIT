import { useEffect, useRef, useState } from 'react'
import { Archive, Download, FileUp, LockKeyhole, ShieldCheck } from 'lucide-react'
import { exportRecords, importRecords, today, type Dataset } from '../store'
import { offerDownload, shareDownload, type DownloadItem } from './download'
import { BackupPasswordRequired, createBackup, readBackup, type BackupPreview } from './format'
import { MAX_ZIP_BYTES } from './zip'
import './backup.css'
import { Transfer } from './Transfer'
import { CloudFolder } from './CloudFolder'
import { draftChanges, isDraftArchive } from './draftRecovery'

const LABELS: Record<string, string> = {
  profile: 'Профиль', settings: 'Настройки приложения', workouts: 'Завершённые тренировки',
  activeWorkout: 'Активная тренировка', programs: 'Программы тренировок', exercises: 'Свои упражнения',
  nutrition: 'Приёмы пищи', products: 'Свои продукты', recipes: 'Свои рецепты', water: 'Записи воды',
  sleep: 'Записи сна', bodyMeasurements: 'Замеры тела', wellbeing: 'Оценки самочувствия',
  cycle: 'Записи цикла', journalSettings: 'Настройки дневников', workoutPreferences: 'Настройки тренировок', foodFavorites: 'Избранные продукты',
  manualRecords: 'Рекорды, введённые вручную', exerciseFavorites: 'Избранные упражнения',
  healthRecords: 'Импортированные показатели здоровья', reminders: 'Напоминания',
  plannedWorkouts: 'Тренировки в календаре', scheduledWorkouts: 'Запланированные тренировки',
  recommendations: 'Рекомендации', activity: 'Записи активности', trainingGoals: 'Тренировочные цели',
}

type SafetyBackup = { download: DownloadItem; snapshot: Dataset }

function useRevokeDownload(download: DownloadItem | null) {
  useEffect(() => {
    if (download?.kind === 'web') return () => URL.revokeObjectURL(download.href)
  }, [download])
}

function RetryDownload({ download, retry, disabled }: { download: DownloadItem; retry: () => void; disabled: boolean }) {
  if (download.kind === 'native') return <button className="btn align-start" onClick={retry} disabled={disabled}>
    <Download size={18} aria-hidden="true" /> Сохранить ZIP ещё раз
  </button>
  return <a className="btn align-start" href={download.href} download={download.name}>
    <Download size={18} aria-hidden="true" /> Скачать ZIP ещё раз
  </a>
}

export function Backup({ onRestored }: { onRestored?: () => void } = {}) {
  const [photos, setPhotos] = useState(false)
  const [cycle, setCycle] = useState(false)
  const [health, setHealth] = useState(false)
  const [encrypt, setEncrypt] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [download, setDownload] = useState<DownloadItem | null>(null)
  const [protectedFile, setProtectedFile] = useState<File | null>(null)
  const [importPassword, setImportPassword] = useState('')
  const [preview, setPreview] = useState<BackupPreview | null>(null)
  const [replace, setReplace] = useState(false)
  const [safety, setSafety] = useState<SafetyBackup | null>(null)
  const [safetyPassword, setSafetyPassword] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const operation = useRef(false)
  useRevokeDownload(download)
  useRevokeDownload(safety?.download ?? null)

  async function run(label: string, action: () => Promise<void>) {
    if (operation.current) return
    operation.current = true
    setError('')
    setMessage('')
    setBusy(label)
    try {
      await action()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Операцию с резервной копией выполнить не удалось.')
    } finally {
      operation.current = false
      setBusy('')
    }
  }

  function resetImport() {
    setPreview(null)
    setProtectedFile(null)
    setImportPassword('')
    setReplace(false)
    setSafety(null)
    setSafetyPassword('')
    setConfirmed(false)
  }

  function retryDownload(item: DownloadItem) {
    if (item.kind === 'native') void run('Открываем системный выбор места сохранения…', () => shareDownload(item))
  }

  function save() {
    void run('Создаём резервную копию…', async () => {
      if (encrypt && (password.length < 8 || password !== confirmation)) {
        throw new Error('Введите одинаковый пароль в обоих полях. Минимальная длина — 8 символов.')
      }
      const bytes = await createBackup(await exportRecords(), { photos, cycle, health, password: encrypt ? password : undefined })
      setDownload(await offerDownload(bytes, `MAKAK_FIT_Backup_${today()}.zip`))
      setPassword('')
      setConfirmation('')
      setMessage('Резервная копия готова к скачиванию.')
    })
  }

  function inspect(file: File, pass?: string) {
    void run('Проверяем архив и контрольные суммы…', async () => {
      if (file.size > MAX_ZIP_BYTES) throw new Error('Размер ZIP превышает 64 МБ.')
      try {
        setPreview(await readBackup(new Uint8Array(await file.arrayBuffer()), pass))
        setProtectedFile(null)
        setImportPassword('')
      } catch (reason) {
        if (!(reason instanceof BackupPasswordRequired)) throw reason
        setProtectedFile(file)
      }
    })
  }

  function saveSafetyCopy() {
    void run('Создаём страховочную копию…', async () => {
      const data = await exportRecords()
      const bytes = await createBackup(data, { photos: true, cycle: true, health: true, password: safetyPassword || undefined })
      const file = await offerDownload(bytes, `MAKAK_FIT_Before_Restore_${today()}.zip`)
      setSafety({ download: file, snapshot: data })
      setSafetyPassword('')
      setConfirmed(false)
      setMessage('Страховочная копия готова. Сохраните ZIP перед восстановлением.')
    })
  }

  function restore(mode: 'merge' | 'replace') {
    if (!preview) return
    void run('Сохраняем записи…', async () => {
      if (mode === 'replace') {
        if (!safety || !confirmed) return
        try {
          await importRecords(preview.data, mode, safety.snapshot)
        } catch (reason) {
          setSafety(null)
          setConfirmed(false)
          throw reason
        }
      } else {
        await importRecords(preview.data, mode)
      }
      resetImport()
      setMessage(mode === 'merge' ? 'Готово. Записи объединены.' : 'Готово. Локальные данные восстановлены.')
      onRestored?.()
    })
  }

  function restoreDraft() {
    if (!preview || !isDraftArchive(preview.data)) return
    void run('Восстанавливаем черновик…', async () => {
      const local = await exportRecords()
      if (local.activeWorkout?.length && !window.confirm('Заменить только активный черновик? История, программы и другие записи останутся в приложении.')) return
      await importRecords(draftChanges(preview.data, local), 'update', local)
      window.dispatchEvent(new Event('makak-draft-restored'))
      resetImport()
      setMessage('Черновик восстановлен. Откройте LIVE, чтобы продолжить.')
      onRestored?.()
    })
  }

  const draftOnly = preview && isDraftArchive(preview.data)
  const summary = preview && Object.entries(preview.data).filter(([, records]) => records.length)
  return <div className="backup-screen stack">
    {!onRestored && <CloudFolder/>}
    {!onRestored && <Transfer/>}
    {!onRestored && <section className="panel stack" aria-labelledby="export-title">
      <header className="backup-header row">
        <div className="backup-icon"><Archive size={22} aria-hidden="true" /></div>
        <div><h2 id="export-title">Экспорт</h2><p className="muted">ZIP для переноса данных и просмотра истории в таблицах.</p></div>
      </header>
      <fieldset className="backup-options" disabled={!!busy}>
        <legend>Включить по желанию</legend>
        <label><input type="checkbox" checked={photos} onChange={event => setPhotos(event.target.checked)} /> Фотографии и изображения из дневников и упражнений</label>
        <label><input type="checkbox" checked={cycle} onChange={event => setCycle(event.target.checked)} /> Записи менструального цикла</label>
        <label><input type="checkbox" checked={health} onChange={event => setHealth(event.target.checked)} /> Дата рождения, ограничения по здоровью и показатели с устройств</label>
      </fieldset>
      <label className="backup-check"><input type="checkbox" checked={encrypt} onChange={event => setEncrypt(event.target.checked)} disabled={!!busy} /> Защитить архив паролем</label>
      {encrypt && <div className="backup-fields">
        <label className="field">Пароль<input type="password" minLength={8} maxLength={200} autoComplete="new-password" value={password}
          onChange={event => setPassword(event.target.value)} disabled={!!busy} /></label>
        <label className="field">Повторите пароль<input type="password" minLength={8} maxLength={200} autoComplete="new-password" value={confirmation}
          onChange={event => setConfirmation(event.target.value)} disabled={!!busy} /></label>
        <p className="muted">Для восстановления понадобятся архив и пароль.</p>
      </div>}
      <p className="muted">Резервная копия может содержать персональные данные. Храните её в безопасном месте.</p>
      <button className="btn primary align-start" disabled={!!busy} onClick={save}><Download size={18} aria-hidden="true" /> Скачать все мои данные</button>
      {download && <RetryDownload download={download} retry={() => retryDownload(download)} disabled={!!busy} />}
    </section>}

    <section className="panel stack" aria-labelledby="import-title">
      <header className="backup-header row">
        <div className="backup-icon"><FileUp size={22} aria-hidden="true" /></div>
        <div><h2 id="import-title">Восстановление</h2><p className="muted">Выберите ZIP, который создал MAKAK FIT.</p></div>
      </header>
      <label className="field">Резервная копия ZIP
        <input type="file" accept=".zip,application/zip,application/x-zip-compressed" disabled={!!busy} onChange={event => {
          const file = event.target.files?.[0]
          if (!file) return
          resetImport()
          inspect(file)
          event.target.value = ''
        }} />
      </label>
      {protectedFile && <form className="stack" onSubmit={event => { event.preventDefault(); inspect(protectedFile, importPassword) }}>
        <label className="field">Пароль резервной копии<input autoFocus type="password" required maxLength={200} autoComplete="off"
          value={importPassword} onChange={event => setImportPassword(event.target.value)} disabled={!!busy} /></label>
        <button className="btn primary align-start" disabled={!!busy}><LockKeyhole size={18} aria-hidden="true" /> Открыть архив</button>
      </form>}
      {preview && <div className="backup-preview stack">
        <div className="backup-header row"><ShieldCheck size={22} aria-hidden="true" />
          <div><h3>Архив проверен</h3><p className="muted">MAKAK FIT {preview.info.applicationVersion} · {new Intl.DateTimeFormat('ru', {
            dateStyle: 'medium', timeStyle: 'short',
          }).format(new Date(preview.info.createdAt))}</p></div>
        </div>
        {summary?.length || preview.info.photos ? <dl className="backup-counts">
          {summary?.map(([key, records]) => <div key={key}><dt>{LABELS[key] ?? key}</dt><dd>{records.length}</dd></div>)}
          {!!preview.info.photos && <div><dt>Изображения</dt><dd>{preview.info.photos}</dd></div>}
        </dl> : <p className="muted">В архиве нет сохранённых записей.</p>}
        {onRestored && !preview.data.profile?.length && <p className="muted">Архив не содержит профиля. Его можно создать после импорта.</p>}
        {draftOnly ? <button className="btn primary align-start" type="button" disabled={!!busy} onClick={restoreDraft}>Восстановить черновик</button> : <>
        <p className="muted">При объединении записи с одинаковым идентификатором сохраняются из текущей базы.</p>
        <div className="row backup-actions">
          <button className="btn primary" onClick={() => restore('merge')} disabled={!!busy}>Объединить данные</button>
          <button className="btn" onClick={() => { setReplace(!replace); setConfirmed(false) }} aria-expanded={replace} disabled={!!busy}>Полное восстановление</button>
        </div>
        {replace && <div className="backup-replace stack">
          <h3>Заменить текущую базу</h3>
          <p>Замена удалит текущие записи и восстановит только данные из выбранного архива. Сначала сохраните страховочную копию со всеми чувствительными разделами и фотографиями.</p>
          {!safety ? <>
            <label className="field">Пароль страховочной копии, если нужен<input type="password" minLength={8} maxLength={200} autoComplete="new-password"
              value={safetyPassword} onChange={event => setSafetyPassword(event.target.value)} disabled={!!busy} /></label>
            <button className="btn align-start" disabled={!!busy} onClick={saveSafetyCopy}><Download size={18} aria-hidden="true" /> Скачать страховочную копию</button>
          </> : <>
            <RetryDownload download={safety.download} retry={() => retryDownload(safety.download)} disabled={!!busy} />
            <label className="backup-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={!!busy} /> Страховочная копия сохранена. Подтверждаю замену данных.</label>
            <button className="btn danger align-start" disabled={!confirmed || !!busy} onClick={() => restore('replace')}>Заменить данные</button>
          </>}
        </div>}
        </>}
      </div>}
    </section>
    {error && <p className="panel backup-error" role="alert">{error}</p>}
    {(busy || message) && <p className="panel" role="status">{busy || message}</p>}
  </div>
}

import { useState } from 'react'
import { Download, HardDrive, Upload } from 'lucide-react'
import type { Planner } from '../application/planner'
import { localDate } from '../domain/planner'
import { Modal, useAction } from './shared'

declare global {
  interface Window {
    QuestlineAndroid?: { exportBackup: (filename: string, contents: string) => void }
  }
  interface WindowEventMap {
    'questline:backup-export': CustomEvent<'saved' | 'cancelled' | 'error'>
  }
}

async function downloadBackup(contents: string): Promise<string> {
  const date = new Date()
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(part => String(part).padStart(2, '0')).join('-')
  const filename = `questline-backup-${localDate(date)}_${time}.json`
  const android = window.QuestlineAndroid
  if (android) {
    return new Promise((resolve, reject) => {
      function onExport(event: WindowEventMap['questline:backup-export']) {
        if (event.detail === 'error') reject(new Error('Could not save the backup.'))
        else resolve(event.detail === 'saved' ? 'Backup saved.' : '')
      }
      window.addEventListener('questline:backup-export', onExport, { once: true })
      try {
        android.exportBackup(filename, contents)
      } catch (error) {
        window.removeEventListener('questline:backup-export', onExport)
        reject(error)
      }
    })
  }

  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return 'Backup download started.'
}

export function BackupPanel({ planner }: { planner: Planner }) {
  const [showRestore, setShowRestore] = useState(false)
  const [status, setStatus] = useState('')
  const exporting = useAction()

  return <section className="panel backup-panel" aria-labelledby="backup-title">
    <div className="section-head"><h2 id="backup-title"><HardDrive size={19} /> Backup</h2></div>
    <div className="backup-controls">
      <p>Save a complete copy of your data or restore a JSON backup.</p>
      <div className="backup-actions">
        <button className="button secondary" disabled={exporting.pending} onClick={() => {
          setStatus('')
          void exporting.run(async () => {
            setStatus(await downloadBackup(await planner.exportBackup()))
          })
        }}><Download size={16} /> Export backup</button>
        <button className="button secondary" disabled={exporting.pending} onClick={() => {
          setStatus('')
          setShowRestore(true)
        }}><Upload size={16} /> Restore backup</button>
      </div>
    </div>
    {exporting.error && <p className="error" role="alert">{exporting.error}</p>}
    {status && <p className="backup-status" role="status">{status}</p>}
    {showRestore && <RestoreDialog planner={planner} onClose={() => setShowRestore(false)} onRestored={() => {
      setShowRestore(false)
      setStatus('Backup restored.')
    }} />}
  </section>
}

function RestoreDialog({ planner, onClose, onRestored }: {
  planner: Planner; onClose: () => void; onRestored: () => void
}) {
  const [file, setFile] = useState<File>()
  const restoring = useAction()
  const close = () => { if (!restoring.pending) onClose() }

  return <Modal title="Restore backup" onClose={close}>
    <form onSubmit={event => {
      if (!file) {
        event.preventDefault()
        return
      }
      restoring.submit(event, async () => planner.restoreBackup(await file.text()), onRestored)
    }}>
      <p>The backup will replace all data in this app, including your profile, tasks, projects, habits, challenges, routine, and progress.</p>
      <label>Backup file<input type="file" accept=".json,application/json" required disabled={restoring.pending}
        onChange={event => setFile(event.currentTarget.files?.[0])} /></label>
      {restoring.error && <p className="error" role="alert">{restoring.error}</p>}
      <div className="form-actions">
        <button type="button" className="button secondary" disabled={restoring.pending} onClick={close}>Cancel</button>
        <button className="button danger" disabled={!file || restoring.pending}>{restoring.pending ? 'Restoring…' : 'Replace data'}</button>
      </div>
    </form>
  </Modal>
}

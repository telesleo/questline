import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { Planner } from '../application/planner'
import { BackupPanel } from './Backup'
import { useAction } from './shared'

export function SettingsPage({ planner }: { planner: Planner }) {
  const deletion = useAction()
  const [deleted, setDeleted] = useState(false)
  return <>
    <header className="page-heading"><h1>Settings</h1></header>
    <BackupPanel planner={planner} />
    <section className="panel delete-data-panel" aria-labelledby="delete-data-title">
      <div className="section-head"><h2 id="delete-data-title"><Trash2 size={19} /> Delete all data</h2></div>
      <p className="muted">Permanently delete your profile, tasks, projects, routine, habits, and all progress from this app. Export a backup above if you want to keep a copy.</p>
      <button type="button" className="button danger" disabled={deletion.pending} onClick={() => {
        if (window.confirm('Delete all data from this app? Your profile, tasks, projects, routine, habits, and all progress will be permanently deleted.')) {
          setDeleted(false)
          void deletion.run(() => planner.deleteAllData(), () => setDeleted(true))
        }
      }}>{deletion.pending ? 'Deleting…' : 'Delete all data'}</button>
      {deletion.error && <p className="error" role="alert">{deletion.error}</p>}
      {deleted && <p className="backup-status" role="status">All data deleted.</p>}
    </section>
  </>
}

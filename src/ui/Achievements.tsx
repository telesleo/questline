import { useState } from 'react'
import { Award, Trophy } from 'lucide-react'
import type { getProgress } from '../domain/planner'
import { formatDate } from '../domain/dates'
import { Modal } from './shared'

type Entry = ReturnType<typeof getProgress>['achievements'][number]
export function Achievements({ items }: { items: Entry[] }) {
  const [open, setOpen] = useState(false)

  return <section className="panel achievements-panel" aria-labelledby="achievements-title">
    <div className="section-head"><h2 id="achievements-title"><Award size={19} /> Achievements</h2><span className="counter">{items.length}</span></div>
    <AchievementList items={items.slice(0, 3)} />
    {items.length > 3 && <button className="text-button" onClick={() => setOpen(true)}>View all achievements</button>}
    {open && <Modal title="Achievements" onClose={() => setOpen(false)}>
      <AchievementList items={items} />
    </Modal>}
  </section>
}

function AchievementList({ items }: { items: Entry[] }) {
  if (!items.length) return <p className="empty-inline">Complete projects to earn trophies.</p>
  return <ul className="achievement-list">
    {items.map(item => {
      return <li className="achievement-entry" key={`${item.type}-${item.id}`}>
        <span className="achievement-icon tone-amber" aria-hidden="true"><Trophy size={22} /></span>
        <div><strong>{item.title}</strong>
          <small>Project trophy · <time dateTime={item.date}>{formatDate(item.date)}</time></small>
        </div>
      </li>
    })}
  </ul>
}

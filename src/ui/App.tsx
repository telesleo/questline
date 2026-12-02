import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronRight, CircleUserRound, HardDrive, House, Leaf, Settings, Shield, Target } from 'lucide-react'
import type { Planner } from '../application/planner'
import { plannerConfig } from '../config/planner'
import { getProgress, type PlannerData, type Task } from '../domain/planner'
import { HomePage } from './Home'
import { GoalsPage } from './Goals'
import { ProfilePage } from './Profile'
import { RoutinePage } from './Routine'
import { SettingsPage } from './Settings'
import { HabitsPage } from './Habits'
import { TaskEditor } from './shared'
import { usePlannerClock } from './useToday'

const pages = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'profile', label: 'Profile', icon: CircleUserRound },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'routine', label: 'Routine', icon: CalendarDays },
  { id: 'habits', label: 'Habits', icon: Leaf },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const
type Page = typeof pages[number]['id']

// Preserve links created with earlier navigation names.
const legacyPages = new Map<string, Page>([
  ['objectives', 'goals'],
  ['perfil', 'profile'],
  ['objetivos', 'goals'],
  ['rotina', 'routine'],
  ['metas', 'goals'],
])

function currentPage(): Page {
  const hash = window.location.hash.slice(1)
  return pages.find(page => page.id === hash)?.id ?? legacyPages.get(hash) ?? 'home'
}

export function App({ planner, onInteract }: { planner: Planner; onInteract: () => void }) {
  const [page, setPage] = useState(currentPage)
  const [data, setData] = useState<PlannerData>()
  const [error, setError] = useState(false)
  const [taskEditor, setTaskEditor] = useState<{ task?: Task; goalId?: string }>()
  const { today, hour } = usePlannerClock()
  const progress = useMemo(() => data && getProgress(data, today), [data, today])
  const themeColor = progress?.rank.badge.color ?? plannerConfig.ranks[0].badge.color
  const openTask = (task?: Task, goalId?: string) => setTaskEditor({ task, goalId })

  useEffect(() => planner.observe(setData, () => setError(true)), [planner])
  useEffect(() => {
    function changePage() {
      setPage(currentPage())
      setTaskEditor(undefined)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', changePage)
    return () => window.removeEventListener('hashchange', changePage)
  }, [])

  return <div className={`app-shell tone-${themeColor}`} onClickCapture={onInteract}>
    <aside className="sidebar">
      <a href="#home" className="brand"><span className="brand-mark"><Shield size={23} fill="currentColor" strokeWidth={1.5} /></span><span>{plannerConfig.name}</span></a>
      <nav className="nav" aria-label="Main navigation">
        {pages.map(item => <a key={item.id} href={`#${item.id}`} aria-current={page === item.id ? 'page' : undefined}>
          <item.icon size={20} /><span>{item.label}</span>{page === item.id && <ChevronRight className="nav-arrow" size={15} />}
        </a>)}
      </nav>
      <div className="sidebar-foot"><HardDrive size={16} /> Data stored in this browser</div>
    </aside>
    <div className="main-shell">
      <main className="main-content">
        {error ? <p className="error" role="alert">Could not load local data. Reload the page to try again.</p>
          : !data || !progress ? <p className="empty-inline" role="status">Loading planner…</p>
          : page === 'home' ? <HomePage data={data} today={today} hour={hour} planner={planner} onTask={openTask} />
          : page === 'profile' ? <ProfilePage data={data} progress={progress} planner={planner} />
          : page === 'goals' ? <GoalsPage data={data} planner={planner} onTask={openTask} />
          : page === 'settings' ? <SettingsPage planner={planner} />
          : page === 'habits' ? <HabitsPage data={data} today={today} planner={planner} />
          : <RoutinePage blocks={data.blocks} planner={planner} />}
      </main>
    </div>
    {data && taskEditor && <TaskEditor task={taskEditor.task} initialGoal={taskEditor.goalId} goals={data.goals} planner={planner} onClose={() => setTaskEditor(undefined)} />}
  </div>
}

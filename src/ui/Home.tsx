import type { CSSProperties } from 'react'
import { ArrowRight, CalendarDays, ListChecks } from 'lucide-react'
import type { Planner } from '../application/planner'
import { routineColors } from '../config/planner'
import { formatDate, formatHour, parseDate } from '../domain/dates'
import { getDailyTasks, getOccurrences, type PlannerData, type Task } from '../domain/planner'
import { AddButton, TaskList } from './shared'

export function HomePage({ data, today, hour, planner, onTask }: {
  data: PlannerData; today: string; hour: number; planner: Planner; onTask: (task?: Task) => void
}) {
  const blocks = getOccurrences(data.blocks, today)
  const { dayTasks, pendingTasks } = getDailyTasks(data.tasks, today)
  const weekday = parseDate(today).toLocaleDateString('en-US', { weekday: 'long' })

  return <>
    <header className="page-heading">
      <div>
        <h1>Home</h1>
        <p><time dateTime={today}>{weekday}, {formatDate(today)}</time></p>
      </div>
    </header>
    <div className="home-grid">
      <section className="panel" aria-labelledby="home-routine">
        <div className="section-head">
          <h2 id="home-routine"><CalendarDays size={20} /> Today’s routine</h2>
          <a className="text-button" href="#routine">Open Routine <ArrowRight size={15} aria-hidden="true" /></a>
        </div>
        {blocks.length > 0 ? <ol className="agenda">
          {blocks.map(block => {
            const active = block.start <= hour && hour < block.end
            return <li key={block.id} className="agenda-entry" data-active={active || undefined}
              style={{ '--block-color': routineColors[block.color].value } as CSSProperties}>
              <span className="agenda-time">{formatHour(block.start)}–{formatHour(block.end)}</span>
              <div className="agenda-block">
                <span>{block.title}</span>
                {active && <span className="agenda-status">In progress</span>}
              </div>
            </li>
          })}
        </ol> : <p className="empty-inline">No routine blocks scheduled today.</p>}
      </section>
      <div className="home-task-sections">
      <section className="panel" aria-labelledby="home-tasks">
        <div className="section-head">
          <h2 id="home-tasks"><ListChecks size={20} /> Today’s tasks</h2>
          <AddButton onClick={() => onTask()}>New task</AddButton>
        </div>
        <TaskList tasks={dayTasks} goals={data.goals} planner={planner} expandFrequency={false}
          onEdit={task => onTask(data.tasks.find(original => original.id === task.id) ?? task)}
          emptyMessage="No tasks for today." />
      </section>
      <section className="panel" aria-labelledby="home-pending">
        <div className="section-head"><h2 id="home-pending"><ListChecks size={20} /> Pending tasks</h2></div>
        <TaskList tasks={pendingTasks} goals={data.goals} planner={planner} expandFrequency={false}
          onEdit={task => onTask(data.tasks.find(original => original.id === task.id) ?? task)}
          emptyMessage="No pending tasks." />
      </section>
      </div>
    </div>
  </>
}

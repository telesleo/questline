import { useState } from 'react'
import { addDays, formatDate, parseDate } from '../domain/dates'
import { getTaskActivity, weekStart, type Task } from '../domain/planner'

const levels = ['0 tasks', '1 task', '2–3 tasks', '4–6 tasks', '7+ tasks']

export function TaskActivity({ tasks, today }: { tasks: Task[]; today: string }) {
  const [selected, setSelected] = useState(today)
  const start = addDays(weekStart(today), -77)
  const counts = getTaskActivity(tasks)
  const days = Array.from({ length: 84 }, (_, index) => addDays(start, index))
  const selectedDate = selected < start || selected > today ? today : selected
  const count = counts[selectedDate] ?? 0
  return <section className="panel task-activity" aria-labelledby="activity-title">
    <div className="section-head">
      <h2 id="activity-title">Task activity</h2>
      <span className="muted">{formatDate(start)} – {formatDate(today)}</span>
    </div>
    <div className="activity-scroll">
      <div className="activity-calendar">
        <div className="activity-months" aria-hidden="true">
          {Array.from({ length: 12 }, (_, week) => {
            const date = parseDate(addDays(start, week * 7))
            const previous = parseDate(addDays(start, (week - 1) * 7))
            return <span key={week}>{week === 0 || date.getMonth() !== previous.getMonth()
              ? date.toLocaleDateString('en-US', { month: 'short' }) : ''}</span>
          })}
        </div>
        <div className="activity-weekdays" aria-hidden="true">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <span key={day}>{day}</span>)}</div>
        <div className="activity-grid" role="group" aria-label="Completed tasks by day">
          {days.map(date => {
            const completed = counts[date] ?? 0
            const level = completed >= 7 ? 4 : completed >= 4 ? 3 : completed >= 2 ? 2 : completed
            const label = `${formatDate(date)} · ${completed} ${completed === 1 ? 'task' : 'tasks'} completed`
            return <button type="button" key={date} className="activity-square" data-level={level}
              disabled={date > today} data-today={date === today || undefined}
              aria-label={date > today ? `${formatDate(date)} · Future date` : label}
              aria-pressed={date === selectedDate} title={label} onClick={() => setSelected(date)} />
          })}
        </div>
      </div>
    </div>
    <div className="activity-footer">
      <p aria-live="polite"><time dateTime={selectedDate}>{formatDate(selectedDate)}</time> · {count} {count === 1 ? 'task' : 'tasks'} completed</p>
      <div className="activity-legend" aria-label="Color scale"><span>Less</span>{levels.map((label, level) =>
        <span key={level} className="activity-square" data-level={level} role="img" aria-label={label} title={label} />)}<span>More</span></div>
    </div>
  </section>
}

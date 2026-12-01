import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addDays, formatDate, parseDate } from '../domain/dates'
import type { Task } from '../domain/planner'
import { recurrenceDates } from '../domain/recurrence'
import { useToday } from './useToday'
import { TaskQuantity } from './TaskQuantity'

const states = {
  done: 'Completed',
  missed: 'Missed',
  pending: 'Due today',
  planned: 'Scheduled',
  unscheduled: 'Not scheduled',
} as const

export function TaskFrequency({ task, pending, onToggle, onQuantity }: {
  task: Task; pending: boolean; onToggle: (date: string, completed: boolean) => void
  onQuantity: (date: string, amount: number | 'undo') => void
}) {
  const today = useToday()
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState(today)
  const rule = task.recurrence!
  const anchor = addDays(today, offset)
  const start = addDays(anchor, -parseDate(anchor).getDay() - 63)
  const end = addDays(start, 83)
  const scheduled = recurrenceDates(rule, end)
  const scheduledDates = new Set(scheduled)
  const days = Array.from({ length: 84 }, (_, index) => {
    const date = addDays(start, index)
    const done = Boolean(task.completions?.[date])
    let state: keyof typeof states
    if (done) state = 'done'
    else if (!scheduledDates.has(date)) state = 'unscheduled'
    else if (date > today) state = 'planned'
    else state = date === today ? 'pending' : 'missed'
    return { date, done, state }
  })
  const selectedDay = days.find(day => day.date === selected)
  const expected = days.filter(day => day.date <= today && scheduledDates.has(day.date))
  const completed = expected.filter(day => day.done).length

  function navigate(amount: number) {
    setOffset(value => value + amount)
    setSelected('')
  }

  return <div className="frequency-content">
    <div className="frequency-heading">
      <span>{formatDate(start)} – {formatDate(end)}</span>
      <div className="frequency-navigation">
        <button type="button" className="icon-button" aria-label="View the previous four weeks" onClick={() => navigate(-28)}><ChevronLeft size={16} /></button>
        {offset !== 0 && <button type="button" className="text-button" onClick={() => { setOffset(0); setSelected(today) }}>Today</button>}
        <button type="button" className="icon-button" aria-label="View the next four weeks" onClick={() => navigate(28)}><ChevronRight size={16} /></button>
      </div>
    </div>
    <div className="frequency-scroll">
      <div className="frequency-calendar">
        <div className="frequency-months" aria-hidden="true">
          {Array.from({ length: 12 }, (_, index) => {
            const date = parseDate(addDays(start, index * 7))
            const previous = parseDate(addDays(start, (index - 1) * 7))
            return <span key={index}>{index === 0 || date.getMonth() !== previous.getMonth() ? date.toLocaleDateString('en-US', { month: 'short' }).replace('.', '') : ''}</span>
          })}
        </div>
        <div className="frequency-weekdays" aria-hidden="true"><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span></div>
        <div className="frequency-grid" role="group" aria-label={`Frequency for ${task.title}`}>
          {days.map(day => <button type="button" key={day.date} className="frequency-day" data-state={day.state}
            data-today={day.date === today || undefined} aria-pressed={day.date === selected}
            aria-label={`${formatDate(day.date)} · ${states[day.state]}`} title={`${formatDate(day.date)} · ${states[day.state]}`}
            onClick={() => setSelected(day.date)} />)}
        </div>
      </div>
    </div>
    <div className="frequency-legend" aria-label="Legend">
      {(['done', 'missed', 'pending', 'planned'] as const).map(state => <span key={state}><i className="frequency-day" data-state={state} aria-hidden="true" />{states[state]}</span>)}
    </div>
    {expected.length > 0 && <p className="frequency-count">{completed} of {expected.length} scheduled occurrences through today completed in this period</p>}
    {selectedDay && <div className="frequency-selection" aria-live="polite">
      <span>{formatDate(selectedDay.date)} · {states[selectedDay.state]}</span>
      {!task.quantity && selectedDay.date <= today && (selectedDay.done || scheduledDates.has(selectedDay.date)) && <button type="button" className="text-button" disabled={pending}
        onClick={() => onToggle(selectedDay.date, !selectedDay.done)}>{selectedDay.done ? 'Undo completion' : 'Mark as completed'}</button>}
    </div>}
    {task.quantity && selectedDay && selectedDay.date !== task.occurrenceDate && selectedDay.date <= today
      && (selectedDay.done || scheduledDates.has(selectedDay.date) || task.quantityProgress?.[selectedDay.date]?.length) &&
      <TaskQuantity key={selectedDay.date} task={task} date={selectedDay.date} pending={pending}
        disabled={!scheduledDates.has(selectedDay.date)} onRecord={amount => onQuantity(selectedDay.date, amount)} />}
  </div>
}

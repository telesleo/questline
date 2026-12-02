import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import type { Planner } from '../application/planner'
import { plannerConfig } from '../config/planner'
import { formatDate, isCalendarDate } from '../domain/dates'
import { getHabitProgress, type Habit } from '../domain/habits'
import type { PlannerData } from '../domain/planner'
import { AddButton, formatNumber, Modal, useAction } from './shared'

export function HabitsPage({ data, today, planner }: { data: PlannerData; today: string; planner: Planner }) {
  const [editor, setEditor] = useState<{ habit?: Habit }>()
  const [recording, setRecording] = useState<string>()
  const recordingHabit = data.habits?.find(habit => habit.id === recording)
  return <>
    <header className="page-heading">
      <div><h1>Habits</h1><p>Track the habits you want to maintain.</p></div>
      <AddButton onClick={() => setEditor({})}>New habit</AddButton>
    </header>
    <p className="habit-explanation">Each finished day without a recorded setback adds to your total and earns {plannerConfig.habitDayXp} XP automatically. A setback day earns no daily XP and deducts {plannerConfig.habitSetbackXp} XP. Total XP has a minimum of zero.</p>
    {!data.habits?.length && <p className="empty-inline">Add a habit you want to build or a behavior you want to avoid.</p>}
    <div className="habit-grid">
      {(data.habits ?? []).map(habit => <HabitCard key={habit.id} habit={habit} today={today} planner={planner}
        onEdit={() => setEditor({ habit })} onRecord={() => setRecording(habit.id)} />)}
    </div>
    {editor && <HabitEditor habit={editor.habit} today={today} planner={planner} onClose={() => setEditor(undefined)} />}
    {recordingHabit && <SetbackEditor habit={recordingHabit} today={today} planner={planner} onClose={() => setRecording(undefined)} />}
  </>
}

function HabitCard({ habit, today, planner, onEdit, onRecord }: {
  habit: Habit; today: string; planner: Planner; onEdit: () => void; onRecord: () => void
}) {
  const { daysWithout } = getHabitProgress(habit, today)
  const action = useAction()
  return <section className="panel habit-card" aria-label={habit.title}>
    <div className="section-head">
      <h2>{habit.title}</h2>
      <div className="task-actions">
        <button type="button" className="icon-button" aria-label={`Edit habit ${habit.title}`} onClick={onEdit}><Pencil size={16} /></button>
        <button type="button" className="icon-button danger" aria-label={`Delete habit ${habit.title}`} disabled={action.pending}
          onClick={() => {
            if (window.confirm(`Delete habit “${habit.title}”? Its tracking history, earned XP, and XP deductions will be removed.`)) {
              void action.run(() => planner.deleteHabit(habit.id))
            }
          }}><Trash2 size={16} /></button>
      </div>
    </div>
    {habit.description && <p className="habit-description">{habit.description}</p>}
    <div className="habit-total" aria-live="polite"><strong>{formatNumber(daysWithout)}</strong><span>{daysWithout === 1 ? 'successful day' : 'successful days'}</span></div>
    <p className="habit-since">Tracking since <time dateTime={habit.startDate}>{formatDate(habit.startDate)}</time></p>
    <button type="button" className="button secondary" onClick={onRecord}>Register a setback</button>
    {habit.setbacks.some(entry => entry.date === today) && <p className="habit-since" role="status">Today’s setback is recorded.</p>}
    {habit.setbacks.length > 0 && <details className="habit-history">
      <summary>Setback history ({formatNumber(habit.setbacks.length)})</summary>
      <ul>
        {[...habit.setbacks].reverse().map(entry => <li key={entry.date}>
          <time dateTime={entry.date}>{formatDate(entry.date)}</time>
          <span>−{formatNumber(entry.xp)} XP</span>
          <button type="button" className="text-button" disabled={action.pending}
            aria-label={`Undo setback on ${formatDate(entry.date)} for ${habit.title}`}
            onClick={() => {
              if (window.confirm(`Undo the setback for “${habit.title}” on ${formatDate(entry.date)}? This removes its ${formatNumber(entry.xp)} XP deduction and recalculates your successful days and daily XP.`)) {
                void action.run(() => planner.setHabitSetback(habit.id, entry.date, false))
              }
            }}>Undo</button>
        </li>)}
      </ul>
    </details>}
    {action.error && <p className="error" role="alert">{action.error}</p>}
  </section>
}

function HabitEditor({ habit, today, planner, onClose }: {
  habit?: Habit; today: string; planner: Planner; onClose: () => void
}) {
  const [title, setTitle] = useState(habit?.title ?? '')
  const [description, setDescription] = useState(habit?.description ?? '')
  const [startDate, setStartDate] = useState(habit?.startDate ?? today)
  const action = useAction()
  const latestStart = habit?.setbacks.reduce((earliest, entry) => entry.date < earliest ? entry.date : earliest, today) ?? today
  const valid = title.trim() && isCalendarDate(startDate) && startDate <= latestStart && startDate <= today
  return <Modal title={habit ? 'Edit habit' : 'New habit'} onClose={onClose}>
    <form onSubmit={event => action.submit(event, () => planner.saveHabit({ title, description, startDate }, habit?.id), onClose)}>
      <label>Name<input autoFocus required maxLength={100} placeholder="e.g. Read daily or stay smoke-free" value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Description <span className="muted">(optional)</span><textarea rows={3} maxLength={280} value={description} onChange={event => setDescription(event.target.value)} /></label>
      <label>Tracking start date<input type="date" required max={latestStart} value={startDate} onChange={event => setStartDate(event.target.value)} /></label>
      {action.error && <p className="error" role="alert">{action.error}</p>}
      <div className="form-actions"><button className="button primary" disabled={!valid || action.pending}>{habit ? 'Save changes' : 'Create habit'}</button></div>
    </form>
  </Modal>
}

function SetbackEditor({ habit, today, planner, onClose }: {
  habit: Habit; today: string; planner: Planner; onClose: () => void
}) {
  const [date, setDate] = useState(today)
  const action = useAction()
  const recorded = habit.setbacks.some(entry => entry.date === date)
  const valid = isCalendarDate(date) && date >= habit.startDate && date <= today
  return <Modal title="Register a setback" onClose={onClose}>
    <form onSubmit={event => action.submit(event, () => planner.setHabitSetback(habit.id, date, true), onClose)}>
      <p>{habit.title}</p>
      <label>Date<input autoFocus type="date" required min={habit.startDate} max={today} value={date} onChange={event => setDate(event.target.value)} /></label>
      <p className="muted">{recorded ? 'A setback is already recorded for this day.' : `This records one setback day and deducts ${plannerConfig.habitSetbackXp} XP. Previous successful days remain counted.`}</p>
      {action.error && <p className="error" role="alert">{action.error}</p>}
      <div className="form-actions"><button className="button primary" disabled={!valid || recorded || action.pending}>Register a setback</button></div>
    </form>
  </Modal>
}

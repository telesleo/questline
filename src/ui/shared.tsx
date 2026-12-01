import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Activity, BookOpen, Check, ClipboardList, Music2, Pencil, Plus, Trash2, X, Zap } from 'lucide-react'
import { isRecurrence, recurrenceDates, recurrenceLabel, type Recurrence } from '../domain/recurrence'
import { formatDate, isCalendarDate, localDate, parseDate } from '../domain/dates'
import { TaskFrequency } from './TaskFrequency'
import { TaskQuantity } from './TaskQuantity'
import { DayPicker, weekdayOptions } from './FormControls'
import { plannerConfig } from '../config/planner'
import type { Planner } from '../application/planner'
import type { Goal, Task } from '../domain/planner'

export const formatNumber = (value: number) => value.toLocaleString('en-US')

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const startedOnBackdrop = useRef(false)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="modal" aria-labelledby="modal-title" onCancel={event => { event.preventDefault(); onClose() }}
    onPointerDown={event => { startedOnBackdrop.current = event.target === event.currentTarget }}
    onPointerCancel={() => { startedOnBackdrop.current = false }}
    onClick={event => {
      const close = startedOnBackdrop.current && event.target === event.currentTarget
      startedOnBackdrop.current = false
      if (close) onClose()
    }}>
    <div className="modal-body">
      <div className="section-head"><h2 id="modal-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button></div>
      {children}
    </div>
  </dialog>
}

export function useAction() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>, success?: () => void) {
    setPending(true)
    setError('')
    try {
      await action()
      success?.()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save.')
    } finally {
      setPending(false)
    }
  }
  function submit(event: FormEvent, action: () => Promise<void>, success?: () => void) {
    event.preventDefault()
    void run(action, success)
  }
  return { pending, error, run, submit }
}

const taskIcons = { music: Music2, book: BookOpen, activity: Activity, list: ClipboardList }

function confirmTaskDeletion(task: Task) {
  const xp = (task.occurrenceDate ? 0 : task.completed?.xp ?? 0) + Object.values(task.completions ?? {}).reduce((total, item) => total + item.xp, 0)
  const xpNotice = xp ? ` You will lose ${formatNumber(xp)} XP from this task and its history.` : ''
  return window.confirm(`Delete task “${task.title}”?${xpNotice}`)
}

export function TaskList({ tasks, goals = [], planner, onEdit, emptyMessage = 'No tasks yet.', expandFrequency = true }: {
  tasks: Task[]; goals?: Goal[]; planner: Planner; onEdit: (task: Task) => void; emptyMessage?: string; expandFrequency?: boolean
}) {
  const action = useAction()
  const today = localDate()
  if (!tasks.length) return <p className="empty-inline">{emptyMessage}</p>
  return <>
    <ul className="task-list">
      {tasks.map(task => {
        const Icon = taskIcons[task.icon]
        const goal = goals.find(item => item.id === task.goalId)
        const start = task.quantity ? undefined : task.recurrence?.start ?? task.startDate
        const upcoming = start && start > today
        const startLabel = start && (!task.recurrence || upcoming)
          ? `Start date · ${formatDate(start)}` : undefined
        return <li key={task.id} className="task-item">
          <div className={task.completed ? 'task-row is-completed' : 'task-row'}>
            {!task.quantity && <button className="task-check" role="checkbox" aria-label={task.title} aria-checked={Boolean(task.completed)}
              disabled={action.pending || Boolean(task.recurrence ? !task.occurrenceDate || task.occurrenceDate > today : upcoming && !task.completed)}
              onClick={() => void action.run(() => planner.setTaskCompleted(task.id, !task.completed, task.occurrenceDate))}>
              {task.completed && <Check size={15} strokeWidth={3} />}
            </button>}
            <span className={`task-icon task-${task.icon}`}><Icon size={17} /></span>
            <div className="task-copy"><strong>{task.title}</strong><small>{goal ? `Project · ${goal.title}` : plannerConfig.difficultyLabels[task.difficulty]}</small>
              {task.recurrence && <small>{recurrenceLabel(task.recurrence)}{!startLabel && !task.occurrenceDate && ' · Not scheduled today'}</small>}
              {startLabel && <small>{startLabel}</small>}
            </div>
            <span className="task-xp"><Zap size={13} /> +{task.completed?.xp ?? plannerConfig.xpByDifficulty[task.difficulty]} XP</span>
            <div className="task-actions">
              <button type="button" className="icon-button" aria-label={`Edit ${task.title}`} onClick={() => onEdit(task)}><Pencil size={15} /></button>
              <button type="button" className="icon-button danger" title="Delete task" aria-label={`Delete task ${task.title}`} disabled={action.pending}
                onClick={() => { if (confirmTaskDeletion(task)) void action.run(() => planner.deleteTask(task.id)) }}><Trash2 size={15} /></button>
            </div>
          </div>
          {task.quantity && <TaskQuantity task={task} date={task.occurrenceDate} pending={action.pending}
            disabled={Boolean(task.recurrence ? !task.occurrenceDate || task.occurrenceDate > today : upcoming)}
            onRecord={amount => void action.run(() => planner.recordTaskQuantity(task.id, amount, task.occurrenceDate))} />}
          {task.recurrence && <details className="task-frequency" open={expandFrequency}>
            <summary>Frequency</summary>
            <TaskFrequency task={task} pending={action.pending}
              onQuantity={(date, amount) => void action.run(() => planner.recordTaskQuantity(task.id, amount, date))}
              onToggle={(date, completed) => void action.run(() => planner.setTaskCompleted(task.id, completed, date))} />
          </details>}
        </li>
      })}
    </ul>
    {action.error && <p className="error" role="alert">{action.error}</p>}
  </>
}

export function TaskEditor({ task, initialGoal, goals, planner, onClose }: {
  task?: Task; initialGoal?: string; goals: Goal[]; planner: Planner; onClose: () => void
}) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [difficulty, setDifficulty] = useState<Task['difficulty']>(task?.difficulty ?? 'normal')
  const [goalId, setGoalId] = useState(task?.goalId ?? initialGoal ?? '')
  const [mode, setMode] = useState(task?.quantity ? 'quantity' : 'check')
  const [target, setTarget] = useState(task?.quantity?.target ?? 10)
  const [quantityUnit, setQuantityUnit] = useState(task?.quantity?.unit ?? '')
  const [repeating, setRepeating] = useState(Boolean(task?.recurrence))
  const [interval, setInterval] = useState(task?.recurrence?.interval ?? 1)
  const [unit, setUnit] = useState<Recurrence['unit']>(task?.recurrence?.unit ?? 'day')
  const [start, setStart] = useState(() => task?.recurrence?.start ?? task?.startDate ?? localDate())
  const [selectedWeekdays, setWeekdays] = useState(task?.recurrence?.weekdays)
  const [ending, setEnding] = useState(task?.recurrence?.end ? 'date' : task?.recurrence?.count ? 'count' : 'never')
  const [chosenEnd, setEnd] = useState(task?.recurrence?.end)
  const [count, setCount] = useState(task?.recurrence?.count ?? 10)

  const validStart = isCalendarDate(start)
  const weekdays = selectedWeekdays ?? (validStart ? [parseDate(start).getDay()] : [])
  const end = chosenEnd ?? start
  const recurrence: Recurrence | undefined = mode !== 'quantity' && repeating ? {
    interval, unit, start, weekdays: unit === 'week' ? weekdays : undefined,
    end: ending === 'date' ? end : undefined, count: ending === 'count' ? count : undefined,
  } : undefined
  const valid = (mode === 'quantity' || validStart) && (!recurrence || isRecurrence(recurrence))
    && (mode !== 'quantity' || (Number.isSafeInteger(target) && target >= 1 && target <= 1000000))
  const previousRule = task?.recurrence
  const replacingRule = previousRule && (previousRule.activeDays || previousRule.stages)
  const preview = recurrence && valid ? recurrenceDates(recurrence, '9999-12-31', 5) : []

  const action = useAction()
  return <Modal title={task ? 'Edit task' : 'New task'} onClose={onClose}>
    <form onSubmit={event => action.submit(event, () => planner.saveTask({ title: title.trim(), difficulty, goalId: goalId || undefined, startDate: mode === 'quantity' ? undefined : start, recurrence,
      quantity: mode === 'quantity' ? { target, unit: quantityUnit.trim() || undefined } : undefined,
    }, task?.id), onClose)}>
      <label>Task name<input autoFocus required maxLength={100} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Completion mode<select value={mode} onChange={event => setMode(event.target.value)}>
        <option value="check">Standard</option><option value="quantity">Quantity</option>
      </select></label>
      {mode === 'quantity' && <fieldset className="recurrence-fields">
        <legend>Quantity target</legend>
        <div className="recurrence-row">
          <label>Target<input type="number" required min={1} max={1000000} step={1} value={target || ''} onChange={event => setTarget(Number(event.target.value))} /></label>
          <label>Unit <span className="muted">(optional)</span><input maxLength={40} placeholder="e.g. exercises" value={quantityUnit} onChange={event => setQuantityUnit(event.target.value)} /></label>
        </div>
        <p className="recurrence-preview">Add progress with +1 or an amount. Earn XP when you reach the target.</p>
      </fieldset>}
      {mode !== 'quantity' && <label>Start date<input type="date" required value={start} onChange={event => setStart(event.target.value)} /></label>}
      <label>Difficulty<select value={difficulty} onChange={event => setDifficulty(event.target.value as Task['difficulty'])}>
        {Object.entries(plannerConfig.difficultyLabels).map(([key, label]) => <option key={key} value={key}>{label} · {plannerConfig.xpByDifficulty[key as Task['difficulty']]} XP</option>)}
      </select></label>
      <label>Project<select value={goalId} onChange={event => setGoalId(event.target.value)}><option value="">No project</option>
        {goals.map(goal => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
      {mode !== 'quantity' && <label>Repeat<select value={repeating ? 'yes' : 'no'} onChange={event => setRepeating(event.target.value === 'yes')}>
        <option value="no">Once</option><option value="yes">Repeat</option>
      </select></label>}
      {mode !== 'quantity' && repeating && <fieldset className="recurrence-fields">
        <legend>Recurrence</legend>
        <div className="recurrence-row">
          <label>Every<input type="number" required min={1} max={3650} value={interval || ''} onChange={event => setInterval(Number(event.target.value))} /></label>
          <label>Unit<select value={unit} onChange={event => setUnit(event.target.value as Recurrence['unit'])}>
            <option value="day">Days</option><option value="week">Weeks</option><option value="month">Months</option>
          </select></label>
        </div>
        {unit === 'week' && <DayPicker label="Days of the week" options={weekdayOptions} selected={weekdays} onChange={setWeekdays} />}
        <details className="recurrence-options" open={Boolean(task?.recurrence?.end || task?.recurrence?.count)}>
          <summary>End condition</summary>
          <div className="recurrence-option-fields">
            <label>End<select value={ending} onChange={event => setEnding(event.target.value)}>
              <option value="never">Never</option><option value="date">On a date</option><option value="count">After a number of occurrences</option>
            </select></label>
            {ending === 'date' && <label>End date<input type="date" required min={start} value={end} onChange={event => setEnd(event.target.value)} /></label>}
            {ending === 'count' && <label>Number of occurrences<input type="number" required min={1} max={10000} value={count || ''} onChange={event => setCount(Number(event.target.value))} /></label>}
          </div>
        </details>
        {replacingRule && <p className="recurrence-preview">Saving replaces the activity and rest cycle with the selected interval. Previous completions are preserved.</p>}
        {!valid && <p className="error">Check the interval, selected days, and end condition.</p>}
        {preview.length > 0 && <p className="recurrence-preview">Upcoming dates · {preview.map(formatDate).join(' · ')}</p>}
        {unit === 'month' && <p className="recurrence-preview">Shorter months use the last available day.</p>}
        {Boolean(goalId) && <p className="recurrence-preview">Tasks without an end condition keep the project in progress.</p>}
        {Boolean(task) && <p className="recurrence-preview">Schedule changes preserve previous completions.</p>}
      </fieldset>}
      {action.error && <p className="error" role="alert">{action.error}</p>}
      <div className="form-actions">
        {task && <button type="button" className="button danger" disabled={action.pending}
          onClick={() => { if (confirmTaskDeletion(task)) void action.run(() => planner.deleteTask(task.id), onClose) }}><Trash2 size={16} /> Delete task</button>}
        <button className="button primary" disabled={action.pending || !title.trim() || !valid}>{task ? 'Save changes' : 'Create task'}</button>
      </div>
    </form>
  </Modal>
}

export function AddButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="button primary" onClick={onClick}><Plus size={17} />{children}</button>
}

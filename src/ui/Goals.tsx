import { useToday } from './useToday'
import { useState } from 'react'
import { FolderOpen, ListChecks, Pencil, Plus, Trash2, Zap } from 'lucide-react'
import type { Planner } from '../application/planner'
import { getDailyTasks, getGoalProgress, type Goal, type PlannerData, type Task } from '../domain/planner'
import { AddButton, formatNumber, Modal, TaskList, useAction } from './shared'

function confirmGoalDeletion(goal: Goal, tasks: Task[]) {
  const progress = getGoalProgress(goal, tasks)
  const taskXp = progress.tasks.reduce((total, task) => total + (task.completed?.xp ?? 0)
    + Object.values(task.completions ?? {}).reduce((sum, completion) => sum + completion.xp, 0), 0)
  const xp = taskXp + (progress.achieved ? progress.bonusXp : 0)
  const xpNotice = xp > 0 ? ` You will lose ${formatNumber(xp)} XP from the tasks and project bonus.` : ''
  return window.confirm(`Delete project “${goal.title}”? All linked tasks and their history will also be deleted.${xpNotice}`)
}

export function GoalsPage({ data, planner, onTask }: {
  data: PlannerData; planner: Planner; onTask: (task?: Task, goalId?: string) => void
}) {
  const today = useToday()
  const [view, setView] = useState<'today' | 'all'>('today')
  const [editor, setEditor] = useState<{ goal?: Goal }>()
  const removal = useAction()
  const { allTasks, dayTasks, pendingTasks } = getDailyTasks(data.tasks, today)
  const editTask = (task: Task) => onTask(data.tasks.find(original => original.id === task.id) ?? task)

  return <>
    <header className="page-heading"><div><h1>Goals</h1><p>Organize your projects and track your tasks.</p></div></header>
      <section className="panel" aria-labelledby="tasks-title">
        <div className="section-head"><h2 id="tasks-title"><ListChecks size={20} /> Tasks</h2>
          <AddButton onClick={() => onTask()}>New task</AddButton></div>
        <div className="task-views" role="group" aria-label="Task view">
          <button type="button" aria-pressed={view === 'today'} onClick={() => setView('today')}>Today</button>
          <button type="button" aria-pressed={view === 'all'} onClick={() => setView('all')}>All tasks</button>
        </div>
        {view === 'today' && <h3>Today’s tasks</h3>}
        <TaskList key={view} tasks={view === 'today' ? dayTasks : allTasks} goals={data.goals} planner={planner}
          onEdit={editTask} expandFrequency={view === 'today'} emptyMessage={view === 'today' ? 'No tasks for today.' : 'No tasks yet.'} />
        {view === 'today' && <div className="pending-task-section">
          <h3>Pending tasks</h3>
          <TaskList tasks={pendingTasks} goals={data.goals} planner={planner} onEdit={editTask} expandFrequency={false} emptyMessage="No pending tasks." />
        </div>}
      </section>
      <section className="goals-section" aria-labelledby="goals-title">
        <div className="section-head"><h2 id="goals-title"><FolderOpen size={20} /> Projects</h2>
          <AddButton onClick={() => setEditor({})}>New project</AddButton></div>
        {removal.error && <p className="error" role="alert">{removal.error}</p>}
        {data.goals.length === 0 && <p className="empty-inline">Create a project to group tasks toward the same goal.</p>}
        <div className="goal-grid">
          {data.goals.map(goal => {
            const progress = getGoalProgress(goal, data.tasks)
            return <section className="panel goal-card" key={goal.id} aria-labelledby={`goal-${goal.id}`}>
              <div className="section-head"><h2 id={`goal-${goal.id}`}><FolderOpen size={20} /> {goal.title}</h2>
                <div className="goal-actions">
                  <button className="icon-button" aria-label={`Edit project ${goal.title}`} onClick={() => setEditor({ goal })}><Pencil size={16} /></button>
                  <button className="icon-button danger" title="Delete project" aria-label={`Delete project ${goal.title}`} disabled={removal.pending}
                    onClick={() => { if (confirmGoalDeletion(goal, data.tasks)) void removal.run(() => planner.deleteGoal(goal.id)) }}><Trash2 size={16} /></button>
                </div>
              </div>
              {goal.description && <p>{goal.description}</p>}
              <progress className="progress-bar" value={progress.completed} max={progress.total || 1} aria-label={`Progress for ${goal.title}`} />
              <div className="goal-summary">
                <span>{progress.achieved ? 'Project completed' : `${progress.completed}/${progress.total} tasks`}</span>
                <span className={`task-xp ${progress.achieved ? 'goal-bonus-earned' : ''}`}>
                  <Zap size={13} /> +{formatNumber(progress.bonusXp)} XP {progress.achieved ? 'earned from this project' : 'on project completion'}
                </span>
              </div>
              <details className="goal-tasks">
                <summary>View tasks <span className="counter">{formatNumber(progress.total)}</span></summary>
                <TaskList tasks={allTasks.filter(task => task.goalId === goal.id)} goals={data.goals} planner={planner}
                  onEdit={editTask}
                  emptyMessage="No tasks in this project." />
                <button type="button" className="goal-add-task" onClick={() => onTask(undefined, goal.id)}>
                  <Plus size={17} /> Add task
                </button>
              </details>
            </section>
          })}
        </div>
      </section>
    {editor && <GoalEditor goal={editor.goal} tasks={data.tasks} planner={planner} onClose={() => setEditor(undefined)} />}
  </>
}

function GoalEditor({ goal, tasks, planner, onClose }: {
  goal?: Goal; tasks: Task[]; planner: Planner; onClose: () => void
}) {
  const [title, setTitle] = useState(goal?.title ?? '')
  const [description, setDescription] = useState(goal?.description ?? '')
  const action = useAction()
  return <Modal title={goal ? 'Edit project' : 'New project'} onClose={onClose}>
    <form onSubmit={event => action.submit(event, () => planner.saveGoal({ title: title.trim(), description: description.trim() }, goal?.id), onClose)}>
      <label>Project name<input autoFocus required maxLength={100} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Description <span className="muted">(optional)</span><textarea rows={3} maxLength={280} value={description} onChange={event => setDescription(event.target.value)} /></label>
      {action.error && <p className="error" role="alert">{action.error}</p>}
      <div className="form-actions">
        {goal && <button type="button" className="button danger" disabled={action.pending}
          onClick={() => { if (confirmGoalDeletion(goal, tasks)) void action.run(() => planner.deleteGoal(goal.id), onClose) }}><Trash2 size={16} /> Delete project</button>}
        <button className="button primary" disabled={action.pending || !title.trim()}>{goal ? 'Save changes' : 'Create project'}</button>
      </div>
    </form>
  </Modal>
}

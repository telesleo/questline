import { recurrenceDates } from '../domain/recurrence'
import { useToday } from './useToday'
import { useState } from 'react'
import { FolderOpen, ListChecks, Pencil, Plus, Trash2, Zap } from 'lucide-react'
import type { Planner } from '../application/planner'
import { getGoalProgress, localDate, type Goal, type PlannerData, type Task } from '../domain/planner'
import { AddButton, formatNumber, Modal, TaskList, useAction } from './shared'

function confirmProjectDeletion(project: Goal, tasks: Task[]) {
  const progress = getGoalProgress(project, tasks)
  const taskXp = progress.tasks.reduce((total, task) => total + (task.completed?.xp ?? 0)
    + Object.values(task.completions ?? {}).reduce((sum, completion) => sum + completion.xp, 0), 0)
  const xp = taskXp + (progress.achieved ? progress.bonusXp : 0)
  const xpNotice = xp > 0 ? ` You will lose ${formatNumber(xp)} XP from the tasks and project bonus.` : ''
  return window.confirm(`Delete project “${project.title}”? All linked tasks and their history will also be deleted.${xpNotice}`)
}

export function ObjectivesPage({ data, planner, onTask }: {
  data: PlannerData; planner: Planner; onTask: (task?: Task, projectId?: string) => void
}) {
  const today = useToday()
  const [view, setView] = useState<'today' | 'all'>('today')
  const [editor, setEditor] = useState<{ project?: Goal }>()
  const removal = useAction()
  const datedTasks = data.tasks.map(task => {
    if (!task.recurrence) return task
    const scheduled = recurrenceDates(task.recurrence, today).includes(today)
    return { ...task, completed: scheduled ? task.completions?.[today] : undefined, occurrenceDate: scheduled ? today : undefined }
  })
  const dayTasks = datedTasks.filter(task => {
    if (task.recurrence) return task.occurrenceDate === today
    if (!task.quantity && task.startDate && task.startDate > today) return false
    return !task.completed || localDate(new Date(task.completed.at)) === today
  })
  dayTasks.sort((a, b) => Number(Boolean(a.completed)) - Number(Boolean(b.completed)))
  const editTask = (task: Task) => onTask(data.tasks.find(original => original.id === task.id) ?? task)

  return <>
    <header className="page-heading"><div><h1>Objectives</h1><p>Organize your projects and track your tasks.</p></div></header>
      <section className="panel" aria-labelledby="tasks-title">
        <div className="section-head"><h2 id="tasks-title"><ListChecks size={20} /> Tasks</h2>
          <AddButton onClick={() => onTask()}>New task</AddButton></div>
        <div className="task-views" role="group" aria-label="Task view">
          <button type="button" aria-pressed={view === 'today'} onClick={() => setView('today')}>Today</button>
          <button type="button" aria-pressed={view === 'all'} onClick={() => setView('all')}>All tasks</button>
        </div>
        <TaskList key={view} tasks={view === 'today' ? dayTasks : datedTasks} goals={data.goals} planner={planner}
          onEdit={editTask} expandFrequency={view === 'today'} emptyMessage={view === 'today' ? 'No tasks for today.' : 'No tasks yet.'} />
      </section>
      <section className="projects-section" aria-labelledby="projects-title">
        <div className="section-head"><h2 id="projects-title"><FolderOpen size={20} /> Projects</h2>
          <AddButton onClick={() => setEditor({})}>New project</AddButton></div>
        {removal.error && <p className="error" role="alert">{removal.error}</p>}
        {data.goals.length === 0 && <p className="empty-inline">Create a project to group tasks toward the same objective.</p>}
        <div className="goal-grid">
          {data.goals.map(project => {
            const progress = getGoalProgress(project, data.tasks)
            return <section className="panel goal-card" key={project.id} aria-labelledby={`project-${project.id}`}>
              <div className="section-head"><h2 id={`project-${project.id}`}><FolderOpen size={20} /> {project.title}</h2>
                <div className="goal-actions">
                  <button className="icon-button" aria-label={`Edit project ${project.title}`} onClick={() => setEditor({ project })}><Pencil size={16} /></button>
                  <button className="icon-button danger" title="Delete project" aria-label={`Delete project ${project.title}`} disabled={removal.pending}
                    onClick={() => { if (confirmProjectDeletion(project, data.tasks)) void removal.run(() => planner.deleteGoal(project.id)) }}><Trash2 size={16} /></button>
                </div>
              </div>
              {project.description && <p>{project.description}</p>}
              <progress className="progress-bar" value={progress.completed} max={progress.total || 1} aria-label={`Progress for ${project.title}`} />
              <div className="goal-summary">
                <span>{progress.achieved ? 'Project completed' : `${progress.completed}/${progress.total} tasks`}</span>
                <span className={`task-xp ${progress.achieved ? 'goal-bonus-earned' : ''}`}>
                  <Zap size={13} /> +{formatNumber(progress.bonusXp)} XP {progress.achieved ? 'earned from this project' : 'on project completion'}
                </span>
              </div>
              <details className="project-tasks">
                <summary>View tasks <span className="counter">{formatNumber(progress.total)}</span></summary>
                <TaskList tasks={datedTasks.filter(task => task.goalId === project.id)} goals={data.goals} planner={planner}
                  onEdit={editTask}
                  emptyMessage="No tasks in this project." />
                <button type="button" className="project-add-task" onClick={() => onTask(undefined, project.id)}>
                  <Plus size={17} /> Add task
                </button>
              </details>
            </section>
          })}
        </div>
      </section>
    {editor && <ProjectEditor project={editor.project} tasks={data.tasks} planner={planner} onClose={() => setEditor(undefined)} />}
  </>
}

function ProjectEditor({ project, tasks, planner, onClose }: {
  project?: Goal; tasks: Task[]; planner: Planner; onClose: () => void
}) {
  const [title, setTitle] = useState(project?.title ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const action = useAction()
  return <Modal title={project ? 'Edit project' : 'New project'} onClose={onClose}>
    <form onSubmit={event => action.submit(event, () => planner.saveGoal({ title: title.trim(), description: description.trim() }, project?.id), onClose)}>
      <label>Project name<input autoFocus required maxLength={100} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Description <span className="muted">(optional)</span><textarea rows={3} maxLength={280} value={description} onChange={event => setDescription(event.target.value)} /></label>
      {action.error && <p className="error" role="alert">{action.error}</p>}
      <div className="form-actions">
        {project && <button type="button" className="button danger" disabled={action.pending}
          onClick={() => { if (confirmProjectDeletion(project, tasks)) void action.run(() => planner.deleteGoal(project.id), onClose) }}><Trash2 size={16} /> Delete project</button>}
        <button className="button primary" disabled={action.pending || !title.trim()}>{project ? 'Save changes' : 'Create project'}</button>
      </div>
    </form>
  </Modal>
}

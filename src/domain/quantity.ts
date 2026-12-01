import type { Task } from './planner'
import { plannerConfig } from '../config/planner'

export function isTaskQuantity(value: unknown): value is NonNullable<Task['quantity']> {
  if (!value || typeof value !== 'object') return false
  const quantity = value as Record<string, unknown>
  return Number.isSafeInteger(quantity.target) && Number(quantity.target) >= 1
    && Number(quantity.target) <= 1000000
    && (quantity.unit === undefined || (typeof quantity.unit === 'string' && quantity.unit.length <= 40))
}

export function quantityBatches(task: Task, date?: string): number[] {
  const key = task.recurrence ? date : 'total'
  if (!task.quantity || !key) return []
  const saved = task.quantityProgress?.[key]
  if (saved) return saved
  const completed = task.recurrence ? task.completions?.[key] : task.completed
  return completed ? [task.quantity.target] : []
}

export function quantityCount(task: Task, date?: string) {
  return quantityBatches(task, date).reduce((total, amount) => total + amount, 0)
}

export function withQuantityBatches(task: Task, batches: number[], date?: string): Task {
  if (!task.quantity) return task
  const key = task.recurrence ? date : 'total'
  if (!key) throw new Error('Choose an occurrence to record progress.')
  const previous = task.recurrence ? task.completions?.[key] : task.completed
  const complete = batches.reduce((sum, amount) => sum + amount, 0) >= task.quantity.target
  const completion = complete ? previous ?? {
    at: new Date().toISOString(), xp: plannerConfig.xpByDifficulty[task.difficulty],
  } : undefined
  const quantityProgress = { ...task.quantityProgress, [key]: batches }
  if (!task.recurrence) return { ...task, quantityProgress, completed: completion }
  const completions = { ...task.completions }
  if (completion) completions[key] = completion
  else delete completions[key]
  return { ...task, quantityProgress, completions }
}

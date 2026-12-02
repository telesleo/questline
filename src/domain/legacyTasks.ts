import type { Task } from './planner'

export function removeLegacyTaskQuantity(task: Task & { quantity?: unknown; quantityProgress?: unknown }): Task {
  if (!('quantity' in task) && !('quantityProgress' in task)) return task
  const { quantity, quantityProgress, ...standardTask } = task
  // One-time quantity tasks previously ignored start dates.
  if (quantity && !standardTask.recurrence) delete standardTask.startDate
  return standardTask
}

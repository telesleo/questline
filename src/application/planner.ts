import { isRecurrence, recurrenceDates } from '../domain/recurrence'
import { plannerConfig } from '../config/planner'
import { getGoalProgress, getProgress } from '../domain/planner'
import type { Goal, PlannerData, RoutineBlock, Task } from '../domain/planner'
import { parseBackup, serializeBackup } from './backup'
import { getChallengeProgress } from '../domain/challenge'
import { isCalendarDate, localDate } from '../domain/dates'
import { isTaskQuantity, quantityBatches, quantityCount, withQuantityBatches } from '../domain/quantity'

export interface PlannerRepository {
  read(): Promise<PlannerData>
  observe(onData: (data: PlannerData) => void, onError: (error: unknown) => void): () => void
  update(change: (current: PlannerData) => PlannerData): Promise<void>
}

export type TaskInput = Pick<Task, 'title' | 'difficulty' | 'goalId' | 'startDate' | 'recurrence' | 'quantity'>
export type BlockInput = Omit<RoutineBlock, 'id' | 'exceptions'>
export type SeriesScope = 'occurrence' | 'series'
export type XpReward = 'task' | 'goal'

function newId() {
  return crypto.randomUUID?.()
    ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('')
}

export function createPlanner(repository: PlannerRepository, onXpEarned?: (reward: XpReward) => void) {
  async function updateProgress(change: (current: PlannerData) => PlannerData) {
    let reward: XpReward | undefined
    await repository.update(data => {
      const next = change(data)
      const goals = next.goals.map(goal => {
        const progress = getGoalProgress(goal, next.tasks)
        const previousGoal = data.goals.find(previous => previous.id === goal.id)
        const previousProgress = previousGoal && getGoalProgress(previousGoal, data.tasks)
        const completedAt = previousProgress?.achieved ? previousProgress.completedAt : localDate()
        return {
          ...goal,
          completedAt: progress.achieved ? completedAt : undefined,
          bonusXp: goal.bonusXp ?? (progress.achieved ? progress.bonusXp : undefined),
        }
      })
      const updated = { ...next, goals }
      if (onXpEarned) {
        const progress = getProgress(updated)
        const previous = getProgress(data)
        if (progress.xp > previous.xp) {
          const completedGoal = progress.completedGoalIds.some(id => !previous.completedGoalIds.includes(id))
            || progress.completedChallengeIds.some(id => !previous.completedChallengeIds.includes(id))
          reward = completedGoal ? 'goal' : 'task'
        }
      }
      return updated
    })
    if (reward) onXpEarned?.(reward)
  }

  return {
    observe: repository.observe.bind(repository),
    async exportBackup() {
      return serializeBackup(await repository.read())
    },
    async restoreBackup(contents: string) {
      const restored = parseBackup(contents)
      await repository.update(() => restored)
    },
    saveProfile(name: string) {
      return repository.update(data => ({ ...data, profile: { name: name.trim() || plannerConfig.defaultProfileName } }))
    },
    saveTask(input: TaskInput, id?: string) {
      if (input.quantity !== undefined && !isTaskQuantity(input.quantity)) {
        return Promise.reject(new Error('Enter a whole-number target between 1 and 1,000,000 and a unit up to 40 characters.'))
      }
      if (!input.quantity && input.startDate !== undefined && !isCalendarDate(input.startDate)) {
        return Promise.reject(new Error('Enter a valid start date.'))
      }
      if (input.recurrence && !isRecurrence(input.recurrence)) {
        return Promise.reject(new Error('Enter a valid recurrence interval, start date, and end condition.'))
      }
      return updateProgress(data => {
        const goalId = data.goals.some(goal => goal.id === input.goalId) ? input.goalId : undefined
        const changes = { ...input, goalId, quantity: input.quantity, recurrence: input.recurrence, startDate: input.quantity || input.recurrence ? undefined : input.startDate }
        return {
          ...data,
          tasks: id
            ? data.tasks.map(task => {
              if (task.id !== id) return task
              let updated: Task = {
                ...task, ...changes, startDate: changes.quantity || changes.recurrence ? undefined : changes.startDate ?? task.recurrence?.start ?? task.startDate,
                quantityProgress: changes.quantity ? task.quantityProgress : undefined,
              }
              if (updated.quantity) {
                if (task.quantity && task.recurrence && !updated.recurrence) {
                  const dates = new Set([
                    ...Object.keys(task.quantityProgress ?? {}), ...Object.keys(task.completions ?? {}),
                  ].filter(isCalendarDate))
                  updated = withQuantityBatches(updated, [...dates].sort().flatMap(date => quantityBatches(task, date)))
                  return updated
                }
                const keys = updated.recurrence
                  ? new Set([...Object.keys(updated.quantityProgress ?? {}), ...Object.keys(updated.completions ?? {})].filter(isCalendarDate))
                  : new Set(['total'])
                for (const key of keys) {
                  const date = updated.recurrence ? key : undefined
                  updated = withQuantityBatches(updated, quantityBatches(task.quantity ? task : updated, date), date)
                }
              }
              return updated
            })
            : [...data.tasks, { ...changes, startDate: changes.quantity || changes.recurrence ? undefined : changes.startDate ?? localDate(), id: newId(), icon: 'list' }],
        }
      })
    },
    setTaskCompleted(id: string, completed: boolean, date = localDate()) {
      return updateProgress(data => ({
        ...data,
        tasks: data.tasks.map(task => {
          if (task.id !== id) return task
          if (task.quantity) throw new Error('Use the quantity controls to record progress for this task.')
          const completion = { at: new Date().toISOString(), xp: plannerConfig.xpByDifficulty[task.difficulty] }
          if (!task.recurrence) {
            if (completed && !task.completed && task.startDate && task.startDate > localDate()) {
              throw new Error('This task is available on its start date.')
            }
            return { ...task, completed: completed ? task.completed ?? completion : undefined }
          }
          if (!isCalendarDate(date) || date > localDate()
            || (completed && !recurrenceDates(task.recurrence, date).includes(date))) {
            throw new Error('Choose a valid occurrence on or before today.')
          }
          const completions = { ...task.completions }
          if (completed) completions[date] ??= completion
          else delete completions[date]
          return { ...task, completions }
        }),
      }))
    },
    recordTaskQuantity(id: string, amount: number | 'undo', date = localDate()) {
      if (amount !== 'undo' && (!Number.isSafeInteger(amount) || amount < 1)) {
        return Promise.reject(new Error('Enter a positive whole-number amount.'))
      }
      return updateProgress(data => ({
        ...data,
        tasks: data.tasks.map(task => {
          if (task.id !== id) return task
          if (!task.quantity) throw new Error('This task does not have a quantity target.')
          const batches = [...quantityBatches(task, date)]
          if (task.recurrence) {
            if (!isCalendarDate(date) || date > localDate()
              || (amount !== 'undo' && !recurrenceDates(task.recurrence, date).includes(date))) {
              throw new Error('Choose a valid occurrence on or before today.')
            }
          }
          if (amount === 'undo') batches.pop()
          else {
            const remaining = task.quantity.target - quantityCount(task, date)
            if (remaining <= 0) return task
            batches.push(Math.min(amount, remaining))
          }
          return withQuantityBatches(task, batches, date)
        }),
      }))
    },
    deleteTask(id: string) {
      return updateProgress(data => ({ ...data, tasks: data.tasks.filter(task => task.id !== id) }))
    },
    saveGoal(input: Pick<Goal, 'title' | 'description'>, id?: string) {
      return repository.update(data => ({
        ...data,
        goals: id ? data.goals.map(goal => goal.id === id ? { ...goal, ...input } : goal)
          : [...data.goals, { ...input, id: newId() }],
      }))
    },
    deleteGoal(id: string) {
      return updateProgress(data => ({
        ...data,
        goals: data.goals.filter(goal => goal.id !== id),
        tasks: data.tasks.filter(task => task.goalId !== id),
      }))
    },
    saveChallenge(input: { title: string; maxHp: number }, id?: string) {
      const title = input.title.trim()
      if (!title || !Number.isInteger(input.maxHp) || input.maxHp < 1 || input.maxHp > plannerConfig.challenge.maxHp) {
        return Promise.reject(new Error('Enter a name and a valid HP amount.'))
      }
      return updateProgress(data => ({
        ...data,
        challenges: id
          ? (data.challenges ?? []).map(challenge => challenge.id === id ? { ...challenge, title, maxHp: input.maxHp } : challenge)
          : [...(data.challenges ?? []), {
            id: newId(), title, maxHp: input.maxHp, startDate: localDate(),
            rewardXp: plannerConfig.challenge.completionXp, completedDays: [],
          }],
      }))
    },
    setChallengeDay(id: string, date: string, completed: boolean) {
      const today = localDate()
      if (!isCalendarDate(date)) return Promise.reject(new Error('Choose a valid date.'))
      return updateProgress(data => ({
        ...data,
        challenges: (data.challenges ?? []).map(challenge => {
          if (challenge.id !== id) return challenge
          const progress = getChallengeProgress(challenge, today)
          if (date < challenge.startDate || date > today || (progress.completedAt && date > progress.completedAt)) {
            throw new Error('Choose a day within the challenge period.')
          }
          return {
            ...challenge,
            completedDays: completed ? [...new Set([...challenge.completedDays, date])].sort()
              : challenge.completedDays.filter(day => day !== date),
          }
        }),
      }))
    },
    deleteChallenge(id: string) {
      return updateProgress(data => ({
        ...data, challenges: (data.challenges ?? []).filter(challenge => challenge.id !== id),
      }))
    },
    saveBlock(input: BlockInput, copies: string[] = [], edit?: { id: string; date: string; scope: SeriesScope }) {
      if (!input.title.trim() || !input.date || !Number.isInteger(input.start) || !Number.isInteger(input.end)
        || input.start < 0 || input.end > 24 || input.start >= input.end) {
        return Promise.reject(new Error('Choose an end time after the start time.'))
      }
      return updateProgress(data => {
        const existing = data.blocks.find(block => block.id === edit?.id)
        if (edit && !existing) return data
        const occurrence = existing?.weekly && edit?.scope === 'occurrence'
        const entries = copies.filter(date => date !== input.date).map(date => ({ ...input, date, id: newId() }))
        const blocks = data.blocks.map(block => {
          if (block.id !== edit?.id) return block
          if (occurrence) return { ...block, exceptions: [...new Set([...(block.exceptions ?? []), edit.date])] }
          return { ...block, ...input, exceptions: input.weekly && input.date === block.date ? block.exceptions : undefined }
        })
        if (!existing || occurrence) entries.unshift({ ...input, weekly: occurrence ? false : input.weekly, id: newId() })
        return { ...data, blocks: [...blocks, ...entries] }
      })
    },
    deleteBlock(id: string, date: string, scope: SeriesScope) {
      return updateProgress(data => ({
        ...data,
        blocks: data.blocks.flatMap(block => {
          if (block.id !== id) return [block]
          if (scope === 'series' || !block.weekly) return []
          return [{ ...block, exceptions: [...new Set([...(block.exceptions ?? []), date])] }]
        }),
      }))
    },
  }
}

export type Planner = ReturnType<typeof createPlanner>

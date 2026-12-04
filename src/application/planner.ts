import { isRecurrence, recurrenceDates } from '../domain/recurrence'
import { plannerConfig } from '../config/planner'
import { createEmptyPlannerData, getGoalProgress, getProgress } from '../domain/planner'
import type { Goal, PlannerData, RoutineBlock, Task } from '../domain/planner'
import { parseBackup, serializeBackup } from './backup'
import { addDays, isCalendarDate, localDate, parseDate } from '../domain/dates'
import type { Habit } from '../domain/habits'
import { getRoutineSeries, replaceRoutineConflicts } from '../domain/routine'

export interface PlannerRepository {
  read(): Promise<PlannerData>
  observe(onData: (data: PlannerData) => void, onError: (error: unknown) => void): () => void
  update(change: (current: PlannerData) => PlannerData): Promise<void>
}

export type TaskInput = Pick<Task, 'title' | 'difficulty' | 'goalId' | 'startDate' | 'recurrence'>
export type BlockInput = Omit<RoutineBlock, 'id' | 'exceptions' | 'seriesId'>
export type XpReward = 'task' | 'goal'

function newId() {
  return crypto.randomUUID?.()
    ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('')
}

function saveRoutineSeries(blocks: RoutineBlock[], input: BlockInput, copies: string[], selected?: RoutineBlock) {
  const series = selected ? getRoutineSeries(blocks, selected) : []
  const seriesId = series[0]?.seriesId ?? series[0]?.id ?? selected?.id ?? newId()
  const replacedIds = new Set(series.map(block => block.id))
  if (selected) replacedIds.add(selected.id)
  const dates = [...new Set([input.date, ...copies])].sort()
  const scheduledDays = new Set<number>()
  const replacements: RoutineBlock[] = []
  const schedule = dates.flatMap(date => {
    const weekday = parseDate(date).getDay()
    if (input.weekly && scheduledDays.has(weekday)) return []
    scheduledDays.add(weekday)
    const segments = series.filter(block => parseDate(block.date).getDay() === weekday)
    if (input.weekly && !input.endDate && segments[0]?.date === date) {
      return segments.map(block => {
        const updated = { ...block, title: input.title, color: input.color, start: input.start, end: input.end, seriesId }
        if (updated.start !== block.start || updated.end !== block.end) replacements.push(updated)
        return updated
      })
    }
    const id = date === dates[0] && !series.some(block => block.id === seriesId) ? seriesId : newId()
    const block = { ...input, id, date, seriesId: input.weekly ? seriesId : undefined }
    replacements.push(block)
    return [block]
  })
  const linkedIds = new Set(schedule.map(block => block.id))
  const remaining = blocks.filter(block => !replacedIds.has(block.id))
  return replaceRoutineConflicts([...remaining, ...schedule], replacements, linkedIds)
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
    deleteAllData() {
      return repository.update(() => createEmptyPlannerData())
    },
    saveHabit(input: Pick<Habit, 'title' | 'description' | 'startDate'>, id?: string) {
      const title = input.title.trim()
      const description = input.description?.trim()
      if (description && description.length > 280) {
        return Promise.reject(new Error('Keep the description within 280 characters.'))
      }
      if (!title || title.length > 100 || !isCalendarDate(input.startDate) || input.startDate > localDate()) {
        return Promise.reject(new Error('Enter a habit name and a start date on or before today.'))
      }
      return repository.update(data => {
        const existing = data.habits?.find(habit => habit.id === id)
        if (id && !existing) throw new Error('This habit is no longer available.')
        if (existing?.setbacks.some(entry => entry.date < input.startDate)) {
          throw new Error('The start date must include all recorded setbacks.')
        }
        return { ...data, habits: id
          ? (data.habits ?? []).map(habit => habit.id === id ? { ...habit, title, description: description || undefined, startDate: input.startDate } : habit)
          : [...(data.habits ?? []), { id: newId(), title, description: description || undefined, startDate: input.startDate, setbacks: [] }],
        }
      })
    },
    setHabitSetback(id: string, date: string, recorded: boolean) {
      return repository.update(data => {
        const existing = data.habits?.find(habit => habit.id === id)
        if (!existing) throw new Error('This habit is no longer available.')
        if (!isCalendarDate(date) || date < existing.startDate || date > localDate()) {
          throw new Error('Choose a date between the tracking start and today.')
        }
        return { ...data, habits: data.habits?.map(habit => {
          if (habit.id !== id) return habit
          const setbacks = habit.setbacks.filter(entry => entry.date !== date)
          if (recorded) setbacks.push(habit.setbacks.find(entry => entry.date === date)
            ?? { date, xp: plannerConfig.habitSetbackXp })
          return { ...habit, setbacks: setbacks.sort((a, b) => a.date.localeCompare(b.date)) }
        }) }
      })
    },
    deleteHabit(id: string) {
      return repository.update(data => ({ ...data, habits: (data.habits ?? []).filter(habit => habit.id !== id) }))
    },
    saveTask(input: TaskInput, id?: string) {
      if (input.startDate !== undefined && !isCalendarDate(input.startDate)) {
        return Promise.reject(new Error('Enter a valid start date.'))
      }
      if (input.recurrence && !isRecurrence(input.recurrence)) {
        return Promise.reject(new Error('Enter a valid recurrence interval, start date, and end condition.'))
      }
      return updateProgress(data => {
        const goalId = data.goals.some(goal => goal.id === input.goalId) ? input.goalId : undefined
        const { title, difficulty, recurrence, startDate } = input
        const changes = { title, difficulty, goalId, recurrence, startDate: recurrence ? undefined : startDate }
        return {
          ...data,
          tasks: id
            ? data.tasks.map(task => task.id === id ? { ...task, ...changes } : task)
            : [...data.tasks, { ...changes, id: newId(), icon: 'list' }],
        }
      })
    },
    setTaskCompleted(id: string, completed: boolean, date?: string) {
      return updateProgress(data => ({
        ...data,
        tasks: data.tasks.map(task => {
          if (task.id !== id) return task
          const completion = { at: new Date().toISOString(), xp: plannerConfig.xpByDifficulty[task.difficulty] }
          if (!task.recurrence && date === undefined) {
            if (completed && !task.completed && task.startDate && task.startDate > localDate()) {
              throw new Error('This task is available on its start date.')
            }
            return { ...task, completed: completed ? task.completed ?? completion : undefined }
          }
          const occurrenceDate = date ?? localDate()
          if (!isCalendarDate(occurrenceDate) || occurrenceDate > localDate()
            || (completed && (!task.recurrence || !recurrenceDates(task.recurrence, occurrenceDate).includes(occurrenceDate)))) {
            throw new Error('Choose a valid occurrence on or before today.')
          }
          const completions = { ...task.completions }
          if (completed) completions[occurrenceDate] ??= completion
          else delete completions[occurrenceDate]
          return { ...task, completions }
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
    saveBlock(input: BlockInput, copies: string[] = [], id?: string) {
      if (!isCalendarDate(input.date) || !copies.every(isCalendarDate)) {
        return Promise.reject(new Error('Choose a valid date.'))
      }
      if (input.endDate && (!isCalendarDate(input.endDate) || input.endDate < input.date || copies.some(date => date > input.endDate!))) {
        return Promise.reject(new Error('Choose an end date on or after the start date.'))
      }
      if (!input.title.trim() || !Number.isInteger(input.start * 2) || !Number.isInteger(input.end * 2)
        || input.start < 0 || input.end > 24 || input.start >= input.end) {
        return Promise.reject(new Error('Choose an end time after the start time.'))
      }
      return updateProgress(data => {
        const existing = data.blocks.find(block => block.id === id)
        if (id && !existing) return data
        if (input.weekly || existing) {
          return { ...data, blocks: saveRoutineSeries(data.blocks, input, copies, existing) }
        }
        const entries = [...new Set([input.date, ...copies])].map(date => ({ ...input, date, id: newId() }))
        return { ...data, blocks: replaceRoutineConflicts([...data.blocks, ...entries], entries) }
      })
    },
    deleteBlock(id: string) {
      return updateProgress(data => {
        const selected = data.blocks.find(block => block.id === id)
        if (!selected) return data
        const ids = new Set(getRoutineSeries(data.blocks, selected).map(block => block.id))
        ids.add(id)
        return { ...data, blocks: data.blocks.filter(block => !ids.has(block.id)) }
      })
    },
    clearRoutineRow(date: string, hour: number) {
      if (!isCalendarDate(date) || !Number.isInteger(hour) || hour < 0 || hour > 23) {
        return Promise.reject(new Error('Choose a valid date and hour.'))
      }
      return repository.update(data => {
        const blocks = data.blocks.flatMap(block => {
          if (block.end <= hour || block.start >= hour + 1) return [block]
          if (block.endDate && block.endDate < date) return [block]
          if (!block.weekly) return block.date < date ? [block] : []
          if (block.date >= date) return []
          return [{ ...block, endDate: addDays(date, -1) }]
        })
        return { ...data, blocks }
      })
    },
  }
}

export type Planner = ReturnType<typeof createPlanner>

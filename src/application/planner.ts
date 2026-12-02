import { isRecurrence, recurrenceDates } from '../domain/recurrence'
import { plannerConfig } from '../config/planner'
import { createEmptyPlannerData, getGoalProgress, getProgress } from '../domain/planner'
import type { Goal, PlannerData, RoutineBlock, Task } from '../domain/planner'
import { parseBackup, serializeBackup } from './backup'
import { getChallengeProgress } from '../domain/challenge'
import { addDays, isCalendarDate, localDate } from '../domain/dates'
import type { Habit } from '../domain/habits'
import { replaceRoutineConflicts } from '../domain/routine'

export interface PlannerRepository {
  read(): Promise<PlannerData>
  observe(onData: (data: PlannerData) => void, onError: (error: unknown) => void): () => void
  update(change: (current: PlannerData) => PlannerData): Promise<void>
}

export type TaskInput = Pick<Task, 'title' | 'difficulty' | 'goalId' | 'startDate' | 'recurrence'>
export type BlockInput = Omit<RoutineBlock, 'id' | 'exceptions' | 'sourceId' | 'originalDate' | 'seriesId'>
export type SeriesScope = 'occurrence' | 'following' | 'series'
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
        const existing = data.blocks.find(block => block.id === edit?.id)
        if (edit && !existing) return data
        if (edit && !isCalendarDate(edit.date)) throw new Error('Choose a valid occurrence date.')
        const occurrence = existing?.weekly && edit?.scope === 'occurrence'
        const following = existing?.weekly && edit?.scope === 'following'
        const entries: RoutineBlock[] = [...new Set(copies)].filter(date => date !== input.date).map(date => ({ ...input, date, id: newId() }))
        let blocks = data.blocks.map(block => {
          if (block.id !== edit?.id) return block
          if (occurrence) return { ...block, exceptions: [...new Set([...(block.exceptions ?? []), edit.date])] }
          if (following) return { ...block, seriesId: block.seriesId ?? block.id, endDate: addDays(edit.date, -1) }
          return { ...block, ...input, endDate: input.endDate, exceptions: input.weekly ? block.exceptions : undefined }
        })
        if (following) {
          blocks = blocks.filter(block => block.id !== existing.id || block.date < edit.date)
          const nextId = newId()
          blocks = blocks.map(block => block.sourceId === existing.id && (block.originalDate ?? block.date) >= edit.date
            ? { ...block, sourceId: nextId } : block)
          entries.unshift({ ...input, id: nextId, seriesId: existing.seriesId ?? existing.id,
            exceptions: existing.exceptions?.filter(date => date >= edit.date) })
        } else if (!existing || occurrence) {
          entries.unshift({ ...input, weekly: occurrence ? false : input.weekly, id: newId(),
            sourceId: occurrence ? existing.id : undefined, originalDate: occurrence ? edit.date : undefined })
        }
        const replacements = [...entries]
        if (existing && !occurrence && !following) {
          const updated = blocks.find(block => block.id === existing.id)
          if (updated) replacements.push(updated)
        }
        return { ...data, blocks: replaceRoutineConflicts([...blocks, ...entries], replacements) }
      })
    },
    deleteBlock(id: string, date: string, scope: SeriesScope) {
      if (!isCalendarDate(date)) return Promise.reject(new Error('Choose a valid date.'))
      return updateProgress(data => {
        const selected = data.blocks.find(block => block.id === id)
        if (!selected) return data
        const seriesId = selected.seriesId ?? selected.id
        const seriesIds = new Set(data.blocks.filter(block => block.id === seriesId || block.seriesId === seriesId).map(block => block.id))
        return { ...data, blocks: data.blocks.flatMap(block => {
          if (scope === 'series' && (seriesIds.has(block.id) || (block.sourceId && seriesIds.has(block.sourceId)))) return []
          if (scope === 'following' && selected.weekly) {
            if (block.sourceId && seriesIds.has(block.sourceId) && (block.originalDate ?? block.date) >= date) return []
            if (seriesIds.has(block.id)) {
              if (block.date >= date) return []
              const cutoff = addDays(date, -1)
              return [{ ...block, endDate: block.endDate && block.endDate < cutoff ? block.endDate : cutoff }]
            }
            return [block]
          }
          if (block.id !== id) return [block]
          if (scope === 'series' || !block.weekly) return []
          return [{ ...block, exceptions: [...new Set([...(block.exceptions ?? []), date])] }]
        }) }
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
        const remainingIds = new Set(blocks.map(block => block.id))
        return { ...data, blocks: blocks.map(block =>
          block.sourceId && !remainingIds.has(block.sourceId)
            ? { ...block, sourceId: undefined, originalDate: undefined } : block) }
      })
    },
    restoreBlockOccurrence(id: string, date: string) {
      if (!isCalendarDate(date)) return Promise.reject(new Error('Choose a valid date.'))
      return repository.update(data => {
        const source = data.blocks.find(block => block.id === id && block.weekly)
        if (!source) throw new Error('This repeating activity is no longer available.')
        const blocks = data.blocks.filter(block => !(block.sourceId === id && block.originalDate === date))
          .map(block => block.id === id ? { ...block, exceptions: block.exceptions?.filter(item => item !== date) } : block)
        return { ...data, blocks: replaceRoutineConflicts(blocks, [{ ...source, date, weekly: false, exceptions: undefined, endDate: undefined }]) }
      })
    },
  }
}

export type Planner = ReturnType<typeof createPlanner>

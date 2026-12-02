import { recurrenceDates, type Recurrence } from './recurrence'
import { plannerConfig, routineColors } from '../config/planner'
import { getChallengeProgress, type Challenge } from './challenge'
import { getHabitProgress, type Habit } from './habits'
import { addDays, localDate, parseDate } from './dates'
export { addDays, localDate, parseDate } from './dates'

export type Difficulty = keyof typeof plannerConfig.xpByDifficulty
export type TaskIcon = 'music' | 'book' | 'activity' | 'list'
export type Task = {
  id: string
  title: string
  difficulty: Difficulty
  icon: TaskIcon
  goalId?: string
  startDate?: string
  recurrence?: Recurrence
  completions?: Record<string, { at: string; xp: number }>
  occurrenceDate?: string
  completed?: { at: string; xp: number }
}
export type Goal = { id: string; title: string; description: string; bonusXp?: number; completedAt?: string }
export type Profile = { name: string }
export type RoutineBlock = {
  id: string
  title: string
  date: string
  start: number
  end: number
  weekly: boolean
  color: keyof typeof routineColors
  exceptions?: string[]
  endDate?: string
  sourceId?: string
  originalDate?: string
  seriesId?: string
}
export type PlannerData = {
  profile: Profile
  tasks: Task[]
  goals: Goal[]
  blocks: RoutineBlock[]
  challenges?: Challenge[]
  habits?: Habit[]
}

const { progression, ranks } = plannerConfig
export function createEmptyPlannerData(): PlannerData {
  return { profile: { name: plannerConfig.defaultProfileName }, tasks: [], goals: [], blocks: [] }
}

const levelThresholds = [0]

function addLevelThreshold() {
  const level = levelThresholds.length
  const lateGame = progression.lateGame
  const lateGameMultiplier = 1 + (Math.max(0, level - lateGame.fromLevel) / lateGame.scale) ** lateGame.exponent
  const cost = Math.round(
    progression.baseXp * (1 + progression.growth * (level - 1) ** progression.exponent) * lateGameMultiplier,
  )
  levelThresholds.push(levelThresholds[level - 1] + cost)
}

while (levelThresholds.length < ranks[ranks.length - 1].from) addLevelThreshold()

export const rankMilestones = ranks.map(rank => ({ ...rank, requiredXp: levelThresholds[rank.from - 1] }))

function getLevelIndex(xp: number) {
  while (levelThresholds[levelThresholds.length - 1] <= xp) addLevelThreshold()
  let lower = 0
  let upper = levelThresholds.length - 1
  while (lower + 1 < upper) {
    const middle = Math.floor((lower + upper) / 2)
    if (levelThresholds[middle] <= xp) lower = middle
    else upper = middle
  }
  return lower
}

export function getGoalProgress(goal: Goal, tasks: Task[]) {
  const linked = tasks.filter(task => task.goalId === goal.id)
  const completed = linked.filter(task => {
    if (!task.recurrence) return Boolean(task.completed)
    if (!task.recurrence.end && !task.recurrence.count) return false
    const dates = recurrenceDates(task.recurrence, task.recurrence.end ?? '9999-12-31')
    return dates.length > 0 && dates.every(date => task.completions?.[date])
  }).length
  const achieved = linked.length > 0 && completed === linked.length
  const lastTaskCompletion = linked.flatMap(task => [task.completed, ...Object.values(task.completions ?? {})])
    .reduce((latest, completion) => Math.max(latest, Date.parse(completion?.at ?? '') || 0), 0)
  return {
    tasks: linked,
    completed,
    total: linked.length,
    achieved,
    completedAt: achieved ? goal.completedAt ?? localDate(new Date(lastTaskCompletion)) : undefined,
    bonusXp: goal.bonusXp ?? plannerConfig.goalCompletionXp,
  }
}

export function getProgress(data: PlannerData, today = localDate()) {
  const finished = data.tasks.flatMap(task => [task.completed, ...Object.values(task.completions ?? {})]).filter(completion => completion !== undefined)
  const taskXp = finished.reduce((total, task) => total + (task?.xp ?? 0), 0)
  const completedGoals = data.goals.flatMap(goal => {
    const progress = getGoalProgress(goal, data.tasks)
    return progress.achieved ? [{ id: goal.id, title: goal.title, bonusXp: progress.bonusXp, completedAt: progress.completedAt! }] : []
  })
  const challengeProgress = (data.challenges ?? []).map(challenge => ({
    ...getChallengeProgress(challenge, today), id: challenge.id, title: challenge.title, rewardXp: challenge.rewardXp,
  }))
  const completedChallenges = challengeProgress.filter(challenge => challenge.achieved)
  const habitPenalty = (data.habits ?? []).flatMap(habit => habit.setbacks)
    .reduce((total, entry) => total + entry.xp, 0)
  const habitXp = (data.habits ?? []).reduce((total, habit) =>
    total + getHabitProgress(habit, today).daysWithout * plannerConfig.habitDayXp, 0)
  const xp = Math.max(0, taskXp + completedGoals.reduce((total, goal) => total + goal.bonusXp, 0)
    + completedChallenges.reduce((total, challenge) => total + challenge.rewardXp, 0) + habitXp - habitPenalty)
  const levelIndex = getLevelIndex(xp)
  const level = levelIndex + 1
  const rankIndex = rankMilestones.findLastIndex(rank => rank.from <= level)
  const nextRank = rankMilestones[rankIndex + 1]
  const nextThreshold = levelThresholds[levelIndex + 1]
  const earned = xp - levelThresholds[levelIndex]
  const required = nextThreshold - levelThresholds[levelIndex]
  return {
    xp, level, rank: rankMilestones[rankIndex], rankIndex, nextRank, earned, required,
    percent: required ? Math.floor(earned / required * 100) : 100,
    remaining: required ? required - earned : 0,
    completed: finished.length,
    completedGoalIds: completedGoals.map(goal => goal.id),
    completedChallengeIds: completedChallenges.map(challenge => challenge.id),
    achievements: [
      ...completedGoals.map(goal => ({
        id: goal.id, title: goal.title, date: goal.completedAt, type: 'project' as const,
      })),
    ].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title)),
  }
}

export function weekStart(value: string) {
  return addDays(value, -parseDate(value).getDay())
}

export function getDailyTasks(tasks: Task[], date: string) {
  const allTasks = tasks.map(task => {
    if (!task.recurrence) return task
    const scheduled = recurrenceDates(task.recurrence, date).includes(date)
    return { ...task, completed: scheduled ? task.completions?.[date] : undefined, occurrenceDate: scheduled ? date : undefined }
  })
  const dayTasks = allTasks.filter(task => {
    if (task.recurrence) return task.occurrenceDate === date
    if (task.startDate && task.startDate > date) return false
    return task.startDate === date || Boolean(task.completed && localDate(new Date(task.completed.at)) === date)
  })
  const pendingTasks = allTasks.filter(task => !task.recurrence && !task.completed && (!task.startDate || task.startDate < date))
  dayTasks.sort((a, b) => Number(Boolean(a.completed)) - Number(Boolean(b.completed)))
  return { allTasks, dayTasks, pendingTasks }
}

export function getTaskActivity(tasks: Task[]) {
  const counts: Record<string, number> = {}
  for (const task of tasks) {
    const dates = Object.keys(task.completions ?? {})
    if (task.completed) dates.push(localDate(new Date(task.completed.at)))
    for (const date of dates) counts[date] = (counts[date] ?? 0) + 1
  }
  return counts
}

export function getOccurrences(blocks: RoutineBlock[], date: string) {
  return blocks.filter(block => {
    if (block.exceptions?.includes(date) || date < block.date || (block.endDate && date > block.endDate)) return false
    return block.weekly
      ? parseDate(date).getDay() === parseDate(block.date).getDay()
      : block.date === date
  }).sort((a, b) => a.start - b.start)
}

export function getRoutineLanes(blocks: RoutineBlock[]) {
  const endings: number[] = []
  return blocks.map(block => {
    const available = endings.findIndex(end => end <= block.start)
    const lane = available === -1 ? endings.length : available
    endings[lane] = block.end
    return { block, lane }
  })
}

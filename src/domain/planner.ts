import { recurrenceDates, type Recurrence } from './recurrence'
import { plannerConfig, routineColors } from '../config/planner'
import { getChallengeProgress, type Challenge } from './challenge'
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
  quantity?: { target: number; unit?: string }
  quantityProgress?: Record<string, number[]>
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
}
export type PlannerData = {
  profile: Profile
  tasks: Task[]
  goals: Goal[]
  blocks: RoutineBlock[]
  challenges?: Challenge[]
}

const { progression, ranks } = plannerConfig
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
  const xp = taskXp + completedGoals.reduce((total, goal) => total + goal.bonusXp, 0)
    + completedChallenges.reduce((total, challenge) => total + challenge.rewardXp, 0)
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

export function getOccurrences(blocks: RoutineBlock[], date: string) {
  return blocks.filter(block => {
    if (block.exceptions?.includes(date) || date < block.date) return false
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

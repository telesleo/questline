import { isRecurrence } from '../domain/recurrence'
import { plannerConfig, routineColors } from '../config/planner'
import type { Goal, PlannerData, RoutineBlock, Task } from '../domain/planner'
import type { Challenge } from '../domain/challenge'
import type { Habit } from '../domain/habits'
import { isCalendarDate as isDate } from '../domain/dates'
import { removeLegacyTaskQuantity } from '../domain/legacyTasks'

const format = 'questline-backup'
const version = 1

export function serializeBackup(data: PlannerData) {
  return JSON.stringify({ format, version, exportedAt: new Date().toISOString(), data }, null, 2)
}

export function parseBackup(contents: string): PlannerData {
  let backup: unknown
  try {
    backup = JSON.parse(contents.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('The file does not contain valid JSON.')
  }
  if (!isRecord(backup) || backup.format !== format) {
    throw new Error('Choose a backup file exported by Questline.')
  }
  if (backup.version !== version) {
    throw new Error('This version of Questline does not support this backup format.')
  }
  if (!isTimestamp(backup.exportedAt) || !isPlannerData(backup.data)) {
    throw new Error('The backup contains invalid or incomplete data.')
  }
  return { ...backup.data, tasks: backup.data.tasks.map(removeLegacyTaskQuantity) }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isXp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function isGoal(value: unknown): value is Goal {
  return isRecord(value) && isNonEmptyText(value.id) && isNonEmptyText(value.title)
    && typeof value.description === 'string' && (value.bonusXp === undefined || isXp(value.bonusXp))
    && (value.completedAt === undefined || isDate(value.completedAt))
}

function isLegacyTaskQuantity(value: unknown): boolean {
  return isRecord(value) && isXp(value.target) && value.target >= 1 && value.target <= 1000000
    && (value.unit === undefined || (typeof value.unit === 'string' && value.unit.length <= 40))
}

function isTask(value: unknown): value is Task {
  return isRecord(value) && isNonEmptyText(value.id) && isNonEmptyText(value.title)
    && typeof value.difficulty === 'string' && Object.hasOwn(plannerConfig.xpByDifficulty, value.difficulty)
    && typeof value.icon === 'string' && ['music', 'book', 'activity', 'list'].includes(value.icon)
    && (value.startDate === undefined || isDate(value.startDate))
    && (value.recurrence === undefined || isRecurrence(value.recurrence))
    && (value.quantity === undefined || isLegacyTaskQuantity(value.quantity))
    && (value.quantityProgress === undefined || (value.quantity !== undefined && isRecord(value.quantityProgress)
      && Object.entries(value.quantityProgress).every(([key, batches]) => (key === 'total' || isDate(key))
        && Array.isArray(batches) && batches.every(amount => isXp(amount) && amount > 0)
        && Number.isSafeInteger(batches.reduce((sum: number, amount: number) => sum + amount, 0)))))
    && (value.completions === undefined || (isRecord(value.completions) && Object.entries(value.completions).every(([date, completion]) =>
      isDate(date) && isRecord(completion) && isTimestamp(completion.at) && isXp(completion.xp))))
    && (value.goalId === undefined || isNonEmptyText(value.goalId))
    && (value.completed === undefined || (isRecord(value.completed) && isTimestamp(value.completed.at) && isXp(value.completed.xp)))
}

function isBlock(value: unknown): value is RoutineBlock {
  return isRecord(value) && isNonEmptyText(value.id) && isNonEmptyText(value.title)
    && isDate(value.date) && typeof value.start === 'number' && typeof value.end === 'number'
    && Number.isInteger(value.start * 2) && Number.isInteger(value.end * 2)
    && value.start >= 0 && value.start < value.end && value.end <= 24
    && typeof value.weekly === 'boolean'
    && typeof value.color === 'string' && Object.hasOwn(routineColors, value.color)
    && (value.exceptions === undefined || (Array.isArray(value.exceptions) && value.exceptions.every(isDate)))
    && (value.endDate === undefined || (isDate(value.endDate) && value.endDate >= value.date))
    && (value.sourceId === undefined || isNonEmptyText(value.sourceId))
    && (value.originalDate === undefined || isDate(value.originalDate))
    && (value.seriesId === undefined || isNonEmptyText(value.seriesId))
}

function isChallenge(value: unknown): value is Challenge {
  return isRecord(value) && isNonEmptyText(value.id) && isNonEmptyText(value.title)
    && isDate(value.startDate) && isXp(value.maxHp) && value.maxHp >= 1 && value.maxHp <= plannerConfig.challenge.maxHp
    && isXp(value.rewardXp) && Array.isArray(value.completedDays)
    && value.completedDays.every(day => isDate(day) && day >= (value.startDate as string))
    && new Set(value.completedDays).size === value.completedDays.length
}

function isHabit(value: unknown): value is Habit {
  return isRecord(value) && isNonEmptyText(value.id) && isNonEmptyText(value.title)
    && (value.description === undefined || (typeof value.description === 'string' && value.description.length <= 280))
    && isDate(value.startDate) && Array.isArray(value.setbacks)
    && value.setbacks.every(entry => isRecord(entry) && isDate(entry.date)
      && entry.date >= (value.startDate as string) && isXp(entry.xp))
    && new Set(value.setbacks.map(entry => entry.date)).size === value.setbacks.length
}

function isCollection<T extends { id: string }>(value: unknown, isItem: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(isItem) && new Set(value.map(item => item.id)).size === value.length
}

function isPlannerData(value: unknown): value is PlannerData {
  return isRecord(value) && isRecord(value.profile) && isNonEmptyText(value.profile.name)
    && isCollection(value.tasks, isTask) && isCollection(value.goals, isGoal) && isCollection(value.blocks, isBlock)
    && (value.challenges === undefined || isCollection(value.challenges, isChallenge))
    && (value.habits === undefined || isCollection(value.habits, isHabit))
}

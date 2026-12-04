import { addDays, isCalendarDate, localDate, parseDate } from './dates'

export type Recurrence = {
  interval: number
  unit: 'day' | 'week' | 'month'
  start: string
  weekdays?: number[]
  end?: string
  count?: number
}

export function isRecurrence(value: unknown): value is Recurrence {
  if (!value || typeof value !== 'object') return false
  const rule = value as Recurrence
  return Number.isSafeInteger(rule.interval) && rule.interval >= 1 && rule.interval <= 3650
    && ['day', 'week', 'month'].includes(rule.unit) && isCalendarDate(rule.start)
    && (rule.end === undefined || (isCalendarDate(rule.end) && rule.end >= rule.start))
    && (rule.count === undefined || (Number.isSafeInteger(rule.count) && rule.count >= 1 && rule.count <= 10000))
    && (rule.unit !== 'week' || (Array.isArray(rule.weekdays) && rule.weekdays.length > 0
      && rule.weekdays.every(day => Number.isInteger(day) && day >= 0 && day <= 6)
      && new Set(rule.weekdays).size === rule.weekdays.length))
}

export function recurrenceDates(rule: Recurrence, through: string, limit = Infinity): string[] {
  const dates: string[] = []
  const end = rule.end && rule.end < through ? rule.end : through
  const maximum = Math.min(rule.count ?? Infinity, limit)
  const start = parseDate(rule.start)
  const weekStart = addDays(rule.start, -start.getDay())
  for (let step = 0; dates.length < maximum; step++) {
    let candidates: string[]
    if (rule.unit === 'month') {
      const date = new Date(start.getFullYear(), start.getMonth() + step * rule.interval, 1, 12)
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0, 12).getDate()
      date.setDate(Math.min(start.getDate(), lastDay))
      candidates = [localDate(date)]
    } else if (rule.unit === 'week') {
      candidates = [...rule.weekdays!].sort((a, b) => a - b)
        .map(day => addDays(weekStart, step * rule.interval * 7 + day))
    } else {
      candidates = [addDays(rule.start, step * rule.interval)]
    }
    for (const date of candidates) {
      if (date > end || date.length !== 10) return dates
      if (date >= rule.start) dates.push(date)
      if (dates.length >= maximum) return dates
    }
  }
  return dates
}

export function recurrenceLabel(rule: Recurrence) {
  const units = { day: ['day', 'days'], week: ['week', 'weeks'], month: ['month', 'months'] }
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const weekdays = rule.unit === 'week' ? ` · ${[...rule.weekdays!].sort().map(day => days[day]).join(', ')}` : ''
  return `Every ${rule.interval} ${units[rule.unit][Number(rule.interval !== 1)]}${weekdays}`
}

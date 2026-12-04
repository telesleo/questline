import { addDays, parseDate } from './dates'
import type { RoutineBlock } from './planner'

export function shiftRoutineTime(block: Pick<RoutineBlock, 'start' | 'end'>, hours: number, resize: boolean) {
  const shift = Math.round(hours * 2) / 2
  if (resize) return { start: block.start, end: Math.min(24, Math.max(block.start + 0.5, block.end + shift)) }
  const duration = block.end - block.start
  const start = Math.min(24 - duration, Math.max(0, block.start + shift))
  return { start, end: start + duration }
}

export function getRoutineSeries(blocks: RoutineBlock[], selected: RoutineBlock) {
  if (!selected.weekly) return []
  const seriesId = selected.seriesId ?? selected.id
  return blocks.filter(block => block.weekly && (block.seriesId ?? block.id) === seriesId)
    .sort((a, b) => a.date.localeCompare(b.date))
}

export function routineRepeatDates(start: string, weekdays: number[]) {
  const startDay = parseDate(start).getDay()
  return weekdays.map(day => addDays(start, (day - startDay + 7) % 7)).sort()
}

export function replaceRoutineConflicts(blocks: RoutineBlock[], replacements: RoutineBlock[], linkedIds = new Set<string>()) {
  let result = blocks
  for (const replacement of replacements) {
    if (!result.some(block => block.id === replacement.id)) continue
    result = result.flatMap(block => {
      if (block.id === replacement.id || linkedIds.has(block.id)
        || block.end <= replacement.start || block.start >= replacement.end) return [block]
      const weekday = parseDate(replacement.date).getDay()
      if (parseDate(block.date).getDay() !== weekday) return [block]
      if (!block.weekly) {
        const sameDay = replacement.weekly ? block.date >= replacement.date : block.date === replacement.date
        return sameDay && (!replacement.endDate || block.date <= replacement.endDate)
          && !replacement.exceptions?.includes(block.date) ? [] : [block]
      }
      if (!replacement.weekly) {
        if (replacement.date < block.date || (block.endDate && replacement.date > block.endDate)) return [block]
        return [{ ...block, exceptions: [...new Set([...(block.exceptions ?? []), replacement.date])].sort() }]
      }
      const start = block.date > replacement.date ? block.date : replacement.date
      const end = [block.endDate ?? '9999-12-31', replacement.endDate ?? '9999-12-31'].sort()[0]
      if (start > end) return [block]
      if (!replacement.endDate) return block.date < start ? [{ ...block, endDate: addDays(start, -1) }] : []
      const exceptions = new Set(block.exceptions)
      for (let date = start; date.length === 10 && date <= end; date = addDays(date, 7)) {
        if (!replacement.exceptions?.includes(date)) exceptions.add(date)
      }
      return [{ ...block, exceptions: [...exceptions].sort() }]
    })
  }
  return result
}

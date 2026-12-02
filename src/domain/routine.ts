import { addDays, parseDate } from './dates'
import type { RoutineBlock } from './planner'

export function shiftRoutineTime(block: Pick<RoutineBlock, 'start' | 'end'>, hours: number, resize: boolean) {
  const shift = Math.round(hours * 2) / 2
  if (resize) return { start: block.start, end: Math.min(24, Math.max(block.start + 0.5, block.end + shift)) }
  const duration = block.end - block.start
  const start = Math.min(24 - duration, Math.max(0, block.start + shift))
  return { start, end: start + duration }
}

export function replaceRoutineConflicts(blocks: RoutineBlock[], replacements: RoutineBlock[]) {
  let result = blocks
  for (const replacement of replacements) {
    if (!result.some(block => block.id === replacement.id)) continue
    const replacedRanges = new Map<string, { start: string; end: string }>()
    result = result.flatMap(block => {
      if (block.id === replacement.id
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
      replacedRanges.set(block.id, { start, end })
      if (!replacement.endDate) return block.date < start ? [{ ...block, endDate: addDays(start, -1) }] : []
      const exceptions = new Set(block.exceptions)
      for (let date = start; date.length === 10 && date <= end; date = addDays(date, 7)) {
        if (!replacement.exceptions?.includes(date)) exceptions.add(date)
      }
      return [{ ...block, exceptions: [...exceptions].sort() }]
    })
    result = result.filter(block => {
      if (block.id === replacement.id) return true
      const range = block.sourceId && replacedRanges.get(block.sourceId)
      const date = block.originalDate ?? block.date
      return !range || date < range.start || date > range.end || replacement.exceptions?.includes(date)
    })
  }
  return result
}

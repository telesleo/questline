import { addDays, localDate } from './dates'

export type Challenge = {
  id: string
  title: string
  startDate: string
  maxHp: number
  rewardXp: number
  completedDays: string[]
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000)
}

export function getChallengeProgress(challenge: Challenge, today = localDate()) {
  let hp = challenge.maxHp
  let cursor = challenge.startDate
  let hits = 0
  let misses = 0
  let completedAt: string | undefined
  let streak = 0
  let longestStreak = 0
  const hitDays = [...new Set(challenge.completedDays)]
    .filter(day => day >= challenge.startDate && day <= today).sort()

  for (const day of hitDays) {
    const gap = daysBetween(cursor, day)
    streak = gap === 0 ? streak + 1 : 1
    longestStreak = Math.max(longestStreak, streak)
    misses += gap
    hp = Math.min(challenge.maxHp, hp + gap) - 1
    hits++
    cursor = addDays(day, 1)
    if (hp === 0) {
      completedAt = day
      break
    }
  }
  if (!completedAt) {
    const gap = Math.max(0, daysBetween(cursor, today))
    misses += gap
    hp = Math.min(challenge.maxHp, hp + gap)
  }
  return { hp, hits, misses, completedAt, longestStreak, achieved: Boolean(completedAt), hitToday: hitDays.includes(today) }
}

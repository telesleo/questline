import { localDate } from './dates'

export type Habit = {
  id: string
  title: string
  description?: string
  startDate: string
  setbacks: { date: string; xp: number }[]
}

export function getHabitProgress(habit: Habit, today = localDate()) {
  const elapsedDays = Math.max(0, Math.round(
    (Date.parse(today + 'T00:00:00Z') - Date.parse(habit.startDate + 'T00:00:00Z')) / 86400000,
  ))
  const setbacks = habit.setbacks.filter(entry => entry.date >= habit.startDate && entry.date < today)
  return { daysWithout: elapsedDays - setbacks.length, elapsedDays }
}

export function getHabitBalance(habit: Habit, today = localDate()) {
  const { daysWithout: successfulDays } = getHabitProgress(habit, today)
  const setbackDays = habit.setbacks.filter(entry => entry.date >= habit.startDate && entry.date <= today).length
  return { successfulDays, setbackDays, balance: successfulDays - setbackDays }
}

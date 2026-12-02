import { useEffect, useState } from 'react'
import { localDate } from '../domain/planner'

function useLocalTime<T>(read: () => T) {
  const [value, setValue] = useState(read)
  useEffect(() => {
    const refresh = () => setValue(read())
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [read])
  return value
}

export function useToday() {
  return useLocalTime(localDate)
}

function currentHalfHourStart() {
  const now = new Date()
  return now.setMinutes(Math.floor(now.getMinutes() / 30) * 30, 0, 0)
}

export function usePlannerClock() {
  const hourStart = new Date(useLocalTime(currentHalfHourStart))
  return { today: localDate(hourStart), hour: hourStart.getHours() + hourStart.getMinutes() / 60 }
}

export const routineColors = {
  violet: { label: 'Violet', value: '#cc83ff' },
  blue: { label: 'Blue', value: '#589cff' },
  cyan: { label: 'Cyan', value: '#45d9ed' },
  mint: { label: 'Green', value: '#64df9b' },
  amber: { label: 'Yellow', value: '#f2d45c' },
  orange: { label: 'Orange', value: '#ff9d4d' },
  pink: { label: 'Pink', value: '#f381bd' },
  red: { label: 'Red', value: '#f56b6b' },
} as const

export const plannerConfig = {
  name: 'Questline',
  defaultProfileName: 'Player',
  xpByDifficulty: { easy: 5, normal: 15, hard: 35 },
  goalCompletionXp: 100,
  habitDayXp: 2,
  habitSetbackXp: 5,
  challenge: { defaultHp: 30, completionXp: 300, maxHp: 365, historyDays: 42 },
  xpSound: {
    enabled: true,
    volume: 0.065,
    task: { notes: [660], duration: 0.12, spacing: 0 },
    goal: { notes: [523.25, 659.25, 783.99, 1046.5], duration: 0.24, spacing: 0.105 },
  },
  difficultyLabels: { easy: 'Easy', normal: 'Normal', hard: 'Hard' },
  progression: {
    baseXp: 100,
    growth: 1.2,
    exponent: 1.55,
    lateGame: { fromLevel: 30, scale: 10, exponent: 3 },
  },
  ranks: [
    { from: 1, name: 'Beginner', badge: { color: 'slate', symbol: 'seed' } },
    { from: 10, name: 'Seeker', badge: { color: 'jade', symbol: 'flame' } },
    { from: 20, name: 'Specialist', badge: { color: 'blue', symbol: 'focus' } },
    { from: 35, name: 'Master', badge: { color: 'amber', symbol: 'crown' } },
    { from: 50, name: 'Ascendant', badge: { color: 'ruby', symbol: 'ascendant' } },
  ],
} as const

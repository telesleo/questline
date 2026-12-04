const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')

const output = mkdtempSync(path.join(tmpdir(), 'questline-tests-'))
after(() => rmSync(output, { recursive: true, force: true }))
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'),
  'src/application/planner.ts', '--outDir', output, '--module', 'commonjs',
  '--moduleResolution', 'node', '--target', 'ES2022', '--lib', 'ES2023,DOM', '--strict',
], { cwd: path.join(__dirname, '..'), stdio: 'pipe' })
const { createPlanner } = require(path.join(output, 'application/planner.js'))
const { parseBackup, serializeBackup } = require(path.join(output, 'application/backup.js'))
const { getDailyTasks, getTaskActivity, getOccurrences, getProgress, localDate, addDays } = require(path.join(output, 'domain/planner.js'))
const { routineRepeatDates, shiftRoutineTime } = require(path.join(output, 'domain/routine.js'))
const { formatHour } = require(path.join(output, 'domain/dates.js'))
const { plannerConfig } = require(path.join(output, 'config/planner.js'))
const { getHabitProgress } = require(path.join(output, 'domain/habits.js'))
const { recurrenceDates } = require(path.join(output, 'domain/recurrence.js'))

function setup() {
  let data = { profile: { name: 'Test' }, tasks: [], goals: [], blocks: [] }
  const rewards = []
  const repository = {
    async read() { return structuredClone(data) },
    observe() { return () => {} },
    async update(change) { data = change(structuredClone(data)) },
  }
  return { planner: createPlanner(repository, reward => rewards.push(reward)),
    data: () => data, task: () => data.tasks[0], rewards }
}

const input = { title: 'Exercises', difficulty: 'normal', startDate: localDate() }
const taskXp = plannerConfig.xpByDifficulty.normal

test('clearing a routine hour removes future blocks on all days and preserves history and adjacent hours', async () => {
  const s = setup()
  const block = { title: 'Weekly', date: '2026-12-02', start: 9, end: 9.5, weekly: true, color: 'blue' }
  await s.planner.saveBlock(block)
  await s.planner.saveBlock({ ...block, date: '2026-12-07' })
  await s.planner.saveBlock({ ...block, title: 'Later repeat', date: '2026-12-17' })
  await s.planner.saveBlock({ ...block, title: 'Adjacent', start: 10, end: 10.5 })
  await s.planner.saveBlock({ ...block, title: 'Past', date: '2026-12-08', weekly: false })
  await s.planner.saveBlock({ ...block, title: 'One-time', date: '2026-12-10', start: 9.5, end: 10, weekly: false })
  await s.planner.saveBlock({ ...block, title: 'Spanning', date: '2026-12-11', start: 8.5, end: 9.5, weekly: false })
  await s.planner.clearRoutineRow('2026-12-09', 9)
  assert.equal(getOccurrences(s.data().blocks, '2026-12-02').find(block => block.title === 'Weekly').start, 9)
  assert.equal(getOccurrences(s.data().blocks, '2026-12-08').find(block => block.title === 'Past').start, 9)
  for (const date of ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-17', '2027-01-06']) {
    assert.ok(getOccurrences(s.data().blocks, date).every(block => block.end <= 9 || block.start >= 10))
  }
  assert.equal(getOccurrences(s.data().blocks, '2026-12-09')[0].title, 'Adjacent')
  assert.deepEqual(parseBackup(await s.planner.exportBackup()).blocks, JSON.parse(JSON.stringify(s.data().blocks)))
  const before = structuredClone(s.data())
  await assert.rejects(s.planner.clearRoutineRow('invalid', 9))
  await assert.rejects(s.planner.clearRoutineRow('2026-12-09', 9.5))
  assert.deepEqual(s.data(), before)
})

test('routine times support half hours, drag snapping, day boundaries, and backup restore', async () => {
  const s = setup()
  const input = { title: 'Read', date: '2026-12-02', start: 9.5, end: 10, weekly: true, color: 'blue' }
  await s.planner.saveBlock(input)
  assert.equal(formatHour(9.5), '09:30')
  assert.equal(formatHour(24), '24:00')
  assert.deepEqual(shiftRoutineTime(input, 0.3, false), { start: 10, end: 10.5 })
  assert.deepEqual(shiftRoutineTime(input, -20, false), { start: 0, end: 0.5 })
  assert.deepEqual(shiftRoutineTime(input, 30, false), { start: 23.5, end: 24 })
  assert.deepEqual(shiftRoutineTime(input, -5, true), { start: 9.5, end: 10 })
  await assert.rejects(s.planner.saveBlock({ ...input, start: 9.25 }))
  const restored = setup()
  await restored.planner.restoreBackup(await s.planner.exportBackup())
  assert.equal(restored.data().blocks[0].start, 9.5)
})

test('a one-time routine can become a linked weekly series and be rescheduled or deleted from any day', async () => {
  const s = setup()
  const input = { title: 'Read', date: '2026-12-05', start: 9, end: 10, weekly: false, color: 'blue' }
  const repeats = { ...input, weekly: true }
  const occurs = date => getOccurrences(s.data().blocks, date)
  await s.planner.saveBlock(input)
  const edit = date => occurs(date)[0].id
  await s.planner.saveBlock(repeats, [], edit(input.date))
  assert.equal(occurs('2026-12-12').length, 1)

  const [date, ...copies] = routineRepeatDates(input.date, [0, 1, 2, 3, 4, 5, 6])
  await s.planner.saveBlock({ ...repeats, date }, copies, edit('2026-12-12'))
  await s.planner.saveBlock({ ...repeats, date, title: 'Piano', start: 10, end: 11, color: 'violet' }, copies, edit('2026-12-13'))
  for (const day of [date, ...copies]) {
    const [block] = occurs(addDays(day, 14))
    assert.deepEqual([block.title, block.start, block.end, block.color], ['Piano', 10, 11, 'violet'])
  }

  const [friday] = routineRepeatDates(input.date, [5])
  await s.planner.saveBlock({ ...repeats, date: friday }, [], edit('2026-12-13'))
  assert.equal(occurs('2026-12-18').length, 1)
  assert.equal(occurs('2026-12-19').length, 0)
  await s.planner.saveBlock({ ...repeats, date: friday }, ['2026-12-19'], edit('2026-12-18'))
  const restored = setup()
  await restored.planner.restoreBackup(await s.planner.exportBackup())
  await restored.planner.deleteBlock(occurs('2026-12-19')[0].id)
  assert.deepEqual(restored.data().blocks, [])

  await s.planner.saveBlock({ ...input, date: '2026-12-19' }, [], edit('2026-12-19'))
  assert.equal(s.data().blocks.length, 1)
  assert.equal(occurs('2026-12-19')[0].weekly, false)
  assert.equal(occurs('2026-12-25').length, 0)
})

test('editing a linked routine keeps a cleared row cutoff and leaves independent activities alone', async () => {
  const s = setup()
  const saturday = '2026-12-05'
  const sunday = '2026-12-06'
  const input = { title: 'Read', date: saturday, start: 9, end: 10, weekly: true, color: 'blue' }
  await s.planner.saveBlock(input, [sunday])
  await s.planner.saveBlock({ ...input, date: '2026-12-07' })
  await s.planner.clearRoutineRow('2026-12-13', 9)
  const id = getOccurrences(s.data().blocks, sunday)[0].id
  await s.planner.saveBlock({ ...input, title: 'Piano', start: 10, end: 11 }, [sunday], id)
  assert.equal(getOccurrences(s.data().blocks, '2026-12-12')[0].title, 'Piano')
  assert.equal(getOccurrences(s.data().blocks, '2026-12-13').length, 0)
  assert.equal(getOccurrences(s.data().blocks, '2026-12-07')[0].title, 'Read')
})

test('new weekly routines replace overlapping schedules from the new date and keep adjacent slots', async () => {
  const s = setup()
  const block = { title: 'Old', date: '2026-12-02', start: 9, end: 10, weekly: true, color: 'blue' }
  await s.planner.saveBlock(block)
  await s.planner.saveBlock({ ...block, title: 'Adjacent', start: 10, end: 10.5 })
  await s.planner.saveBlock({ ...block, title: 'New', date: '2026-12-09', start: 9.5 })
  assert.deepEqual(getOccurrences(s.data().blocks, '2026-12-02').map(block => block.title), ['Old', 'Adjacent'])
  assert.deepEqual(getOccurrences(s.data().blocks, '2026-12-09').map(block => block.title), ['New', 'Adjacent'])
  assert.deepEqual(getOccurrences(s.data().blocks, '2027-01-06').map(block => block.title), ['New', 'Adjacent'])
})

test('one-time and bounded replacements leave no overlaps and preserve other weeks', async () => {
  const s = setup()
  const block = { title: 'Weekly', date: '2026-12-02', start: 9, end: 10, weekly: true, color: 'blue' }
  await s.planner.saveBlock(block)
  await s.planner.saveBlock({ ...block, title: 'Special', date: '2026-12-09', start: 9.5, weekly: false })
  assert.deepEqual(getOccurrences(s.data().blocks, '2026-12-09').map(block => block.title), ['Special'])
  await s.planner.saveBlock({ ...block, title: 'Temporary', date: '2026-12-09', endDate: '2026-12-16' })
  assert.deepEqual(getOccurrences(s.data().blocks, '2026-12-09').map(block => block.title), ['Temporary'])
  assert.deepEqual(getOccurrences(s.data().blocks, '2026-12-16').map(block => block.title), ['Temporary'])
  assert.deepEqual(getOccurrences(s.data().blocks, '2026-12-23').map(block => block.title), ['Weekly'])
  const restored = parseBackup(await s.planner.exportBackup())
  assert.deepEqual(getOccurrences(restored.blocks, '2026-12-23').map(block => block.title), ['Weekly'])
})

test('one-time routine copies can be edited and deleted independently', async () => {
  const s = setup()
  const input = { title: 'Read', date: '2026-12-02', start: 9, end: 10, weekly: false, color: 'blue' }
  const copyDate = '2026-12-04'
  const movedDate = '2026-12-05'
  await s.planner.saveBlock(input, [copyDate, copyDate])
  const [copy] = getOccurrences(s.data().blocks, copyDate)
  await s.planner.saveBlock({ ...input, date: movedDate, title: 'Piano' }, [], copy.id)
  assert.equal(getOccurrences(s.data().blocks, copyDate).length, 0)
  assert.equal(getOccurrences(s.data().blocks, movedDate)[0].title, 'Piano')
  await s.planner.deleteBlock(copy.id)
  assert.deepEqual(s.data().blocks.map(block => block.date), [input.date])
})

test('deleting all data resets every collection and profile and allows a fresh start', async () => {
  const s = setup()
  await s.planner.saveProfile('Custom name')
  await s.planner.saveGoal({ title: 'Project', description: '' })
  await s.planner.saveTask({ ...input, goalId: s.data().goals[0].id })
  await s.planner.setTaskCompleted(s.task().id, true)
  await s.planner.saveHabit({ title: 'Read daily', startDate: localDate() })
  await s.planner.setHabitSetback(s.data().habits[0].id, localDate(), true)
  await s.planner.saveBlock({ title: 'Reading', date: localDate(), start: 9, end: 10, weekly: true, color: 'blue' })
  const backup = await s.planner.exportBackup()
  await s.planner.deleteAllData()
  assert.deepEqual(s.data(), { profile: { name: plannerConfig.defaultProfileName }, tasks: [], goals: [], blocks: [] })
  assert.equal(getProgress(s.data()).xp, 0)
  await s.planner.deleteAllData()
  await s.planner.saveTask(input)
  assert.equal(s.data().tasks.length, 1)
  await s.planner.restoreBackup(backup)
  assert.equal(s.data().profile.name, 'Custom name')
  assert.equal(s.data().habits.length, 1)
})

test('obsolete challenge entries do not affect current XP or backups', async () => {
  const s = setup()
  await s.planner.saveTask(input)
  await s.planner.setTaskCompleted(s.task().id, true)
  const current = JSON.parse(await s.planner.exportBackup())
  const today = localDate()
  const oldData = { ...current.data, challenges: [{
    id: 'old', title: 'Legacy challenge', startDate: today, maxHp: 1, rewardXp: 300, completedDays: [today],
  }] }
  assert.equal(getProgress(oldData, today).xp, taskXp)
  assert.deepEqual(JSON.parse(serializeBackup(oldData)).data, current.data)
  await s.planner.restoreBackup(JSON.stringify({ ...current, data: oldData }))
  assert.deepEqual(s.data(), current.data)
})

test('habit totals accumulate finished days through setbacks and across calendar boundaries', () => {
  const habit = { id: 'habit', title: 'Smoking', startDate: '2024-02-28', setbacks: [{ date: '2024-02-29', xp: 5 }] }
  assert.deepEqual(getHabitProgress(habit, '2024-02-28'), { daysWithout: 0, elapsedDays: 0 })
  assert.deepEqual(getHabitProgress(habit, '2024-02-29'), { daysWithout: 1, elapsedDays: 1 })
  assert.deepEqual(getHabitProgress(habit, '2024-03-01'), { daysWithout: 1, elapsedDays: 2 })
  assert.deepEqual(getHabitProgress(habit, '2024-03-02'), { daysWithout: 2, elapsedDays: 3 })
  assert.deepEqual(getHabitProgress({ ...habit, startDate: '2024-03-09', setbacks: [] }, '2024-03-11'),
    { daysWithout: 2, elapsedDays: 2 })
})

test('setbacks deduct XP once per habit day, retain history, and can be corrected', async () => {
  const s = setup()
  const today = localDate()
  const yesterday = addDays(today, -1)
  await s.planner.saveTask(input)
  await s.planner.setTaskCompleted(s.task().id, true)
  await s.planner.saveHabit({ title: ' Smoking ', description: ' Stay smoke-free. ', startDate: yesterday })
  const habit = s.data().habits[0]
  assert.equal(habit.title, 'Smoking')
  assert.equal(habit.description, 'Stay smoke-free.')
  await Promise.all([
    s.planner.setHabitSetback(habit.id, yesterday, true),
    s.planner.setHabitSetback(habit.id, yesterday, true),
  ])
  assert.equal(s.data().habits[0].setbacks.length, 1)
  assert.equal(getProgress(s.data()).xp, taskXp - plannerConfig.habitSetbackXp)
  const history = structuredClone(s.data().habits[0].setbacks)
  await s.planner.saveHabit({ title: 'Tobacco', description: habit.description, startDate: yesterday }, habit.id)
  assert.deepEqual(s.data().habits[0].setbacks, history)
  await assert.rejects(s.planner.saveHabit({ title: 'Tobacco', startDate: today }, habit.id))
  await assert.rejects(s.planner.setHabitSetback(habit.id, addDays(today, 1), true))
  await assert.rejects(s.planner.setHabitSetback(habit.id, addDays(yesterday, -1), true))
  const restored = setup()
  await restored.planner.restoreBackup(await s.planner.exportBackup())
  assert.deepEqual(restored.data(), JSON.parse(JSON.stringify(s.data())))
  assert.equal(getProgress(restored.data()).xp, taskXp - plannerConfig.habitSetbackXp)
  await restored.planner.setHabitSetback(habit.id, yesterday, false)
  assert.equal(getProgress(restored.data()).xp, taskXp + plannerConfig.habitDayXp)
  assert.equal(getHabitProgress(restored.data().habits[0], today).daysWithout, 1)
})

test('habit deductions have a zero XP floor and malformed habit backups are rejected', async () => {
  const s = setup()
  await assert.rejects(s.planner.saveHabit({ title: ' ', startDate: localDate() }))
  await assert.rejects(s.planner.saveHabit({ title: 'Smoking', startDate: addDays(localDate(), 1) }))
  await s.planner.saveHabit({ title: 'Smoking', startDate: localDate() })
  const id = s.data().habits[0].id
  await s.planner.setHabitSetback(id, localDate(), true)
  assert.equal(getProgress(s.data()).xp, 0)
  assert.equal(getProgress(s.data()).level, 1)
  const backup = JSON.parse(await s.planner.exportBackup())
  backup.data.habits[0].setbacks.push(backup.data.habits[0].setbacks[0])
  assert.throws(() => parseBackup(JSON.stringify(backup)))
  backup.data.habits[0].setbacks = [{ date: localDate(), xp: -5 }]
  assert.throws(() => parseBackup(JSON.stringify(backup)))
  await s.planner.deleteHabit(id)
  assert.deepEqual(s.data().habits, [])
})

test('habit XP rewards finished successful days once and excludes setback days', () => {
  const data = { profile: { name: 'Test' }, tasks: [], goals: [], blocks: [], habits: [
    { id: 'reading', title: 'Read daily', startDate: '2026-11-29', setbacks: [] },
  ] }
  assert.equal(getProgress(data, '2026-11-29').xp, 0)
  assert.equal(getProgress(data, '2026-12-02').xp, 6)
  assert.equal(getProgress(data, '2026-12-02').xp, 6)
  assert.equal(getProgress(data, '2026-12-03').xp, 8)
  data.habits[0].setbacks.push({ date: '2026-12-02', xp: 5 })
  assert.equal(getProgress(data, '2026-12-02').xp, 1)
  assert.equal(getProgress(data, '2026-12-03').xp, 1)
  assert.equal(getProgress(data, '2026-12-04').xp, 3)
  data.habits[0].setbacks = []
  assert.equal(getProgress(data, '2026-12-03').xp, 8)
})

test('the daily task list includes available tasks and only today’s recurring occurrences', () => {
  const date = '2026-12-02'
  const yesterday = addDays(date, -1)
  const tomorrow = addDays(date, 1)
  const completion = { at: new Date(2026, 11, 2, 12).toISOString(), xp: taskXp }
  const tasks = [
    { id: 'completed-today', startDate: yesterday, completed: completion },
    { id: 'undated' },
    { id: 'future', startDate: tomorrow },
    { id: 'available', startDate: yesterday },
    { id: 'scheduled-today', startDate: date },
    { id: 'completed-earlier', completed: { ...completion, at: new Date(2026, 11, 1, 12).toISOString() } },
    { id: 'recurring-today', recurrence: { start: yesterday, interval: 1, unit: 'day' }, completions: { [date]: completion } },
    { id: 'recurring-tomorrow', recurrence: { start: tomorrow, interval: 1, unit: 'day' } },
  ]
  const { allTasks, dayTasks, pendingTasks } = getDailyTasks(tasks, date)
  assert.deepEqual(dayTasks.map(task => task.id), ['scheduled-today', 'completed-today', 'recurring-today'])
  assert.deepEqual(pendingTasks.map(task => task.id), ['undated', 'available'])
  assert.deepEqual(allTasks.map(task => task.id), tasks.map(task => task.id))
  assert.equal(dayTasks[2].occurrenceDate, date)
  assert.equal(dayTasks[2].completed, completion)
})

test('task activity combines one-time completions with recorded recurring history and reflects undo', () => {
  const completion = { at: new Date(2026, 11, 2, 12).toISOString(), xp: 5 }
  const tasks = [
    { completed: completion },
    { completions: { '2026-12-02': completion, '2026-11-30': completion } },
    {},
  ]
  assert.deepEqual(getTaskActivity(tasks), { '2026-12-02': 2, '2026-11-30': 1 })
  tasks[0].completed = undefined
  delete tasks[1].completions['2026-11-30']
  assert.deepEqual(getTaskActivity(tasks), { '2026-12-02': 1 })
})

test('checking a one-time task awards task and project XP once and can be undone', async () => {
  const s = setup()
  await s.planner.saveGoal({ title: 'Practice', description: '' })
  await s.planner.saveTask({ ...input, goalId: s.data().goals[0].id })
  const id = s.task().id
  await s.planner.setTaskCompleted(id, true)
  const completion = s.task().completed
  assert.equal(completion.xp, taskXp)
  await s.planner.setTaskCompleted(id, true)
  assert.deepEqual(s.task().completed, completion)
  assert.equal(getProgress(s.data()).xp, taskXp + plannerConfig.goalCompletionXp)
  assert.deepEqual(s.rewards, ['goal'])
  await s.planner.setTaskCompleted(id, false)
  assert.equal(getProgress(s.data()).xp, 0)
})

test('recurring task checkboxes complete and undo individual scheduled dates', async () => {
  const s = setup()
  const today = localDate()
  const yesterday = addDays(today, -1)
  await s.planner.saveTask({ ...input, recurrence: { start: yesterday, interval: 1, unit: 'day' } })
  const id = s.task().id
  await s.planner.setTaskCompleted(id, true, yesterday)
  await s.planner.setTaskCompleted(id, true, today)
  await assert.rejects(s.planner.setTaskCompleted(id, true, addDays(today, 1)))
  await assert.rejects(s.planner.setTaskCompleted(id, true, addDays(yesterday, -1)))
  await s.planner.setTaskCompleted(id, false, today)
  assert.deepEqual(Object.keys(s.task().completions), [yesterday])
  assert.equal(getProgress(s.data()).xp, taskXp)
})

test('undated tasks can be created, scheduled, cleared, and restored', async () => {
  const s = setup()
  const { title, difficulty } = input
  await s.planner.saveTask({ title, difficulty })
  const id = s.task().id
  assert.equal(s.task().startDate, undefined)
  const tomorrow = addDays(localDate(), 1)
  await s.planner.saveTask({ title, difficulty, startDate: tomorrow }, id)
  assert.equal(s.task().startDate, tomorrow)
  await assert.rejects(s.planner.setTaskCompleted(id, true), /available on its start date/)
  await s.planner.saveTask({ title, difficulty }, id)
  const restored = setup()
  await restored.planner.restoreBackup(await s.planner.exportBackup())
  assert.equal(restored.task().startDate, undefined)
  await restored.planner.setTaskCompleted(id, true)
  assert.equal(getProgress(restored.data()).xp, taskXp)
})

test('clearing a recurring schedule keeps its history independent of one-time completion', async () => {
  const s = setup()
  const start = addDays(localDate(), -1)
  const { title, difficulty } = input
  await assert.rejects(s.planner.saveTask({ title, difficulty, recurrence: { start: '', interval: 1, unit: 'day' } }), /valid recurrence/)
  await s.planner.saveTask({ title, difficulty, recurrence: { start, interval: 1, unit: 'day' } })
  const id = s.task().id
  await s.planner.setTaskCompleted(id, true, start)
  const previous = s.task().completions[start]
  await s.planner.saveTask({ title, difficulty }, id)
  assert.equal(s.task().startDate, undefined)
  assert.equal(s.task().recurrence, undefined)
  assert.deepEqual(s.task().completions[start], previous)
  await assert.rejects(s.planner.setTaskCompleted(id, true, start), /valid occurrence/)
  await s.planner.setTaskCompleted(id, true)
  await s.planner.setTaskCompleted(id, false, start)
  assert.deepEqual(s.task().completions, {})
  assert.equal(s.task().completed.xp, taskXp)
  assert.equal(getProgress(s.data()).xp, taskXp)
})

test('task intervals honor daily counts, weekly days, and shorter months', () => {
  assert.deepEqual(recurrenceDates({ unit: 'day', start: '2026-01-01', interval: 2, count: 3 }, '2026-02-01'),
    ['2026-01-01', '2026-01-03', '2026-01-05'])
  assert.deepEqual(recurrenceDates({ unit: 'week', start: '2026-01-05', interval: 2, weekdays: [1, 3], end: '2026-01-19' }, '2026-02-01'),
    ['2026-01-05', '2026-01-07', '2026-01-19'])
  assert.deepEqual(recurrenceDates({ unit: 'month', start: '2026-01-31', interval: 1 }, '2026-03-31'),
    ['2026-01-31', '2026-02-28', '2026-03-31'])
})

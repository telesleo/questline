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
const { getProgress, localDate, addDays } = require(path.join(output, 'domain/planner.js'))
const { quantityCount } = require(path.join(output, 'domain/quantity.js'))
const { plannerConfig } = require(path.join(output, 'config/planner.js'))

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
const input = (overrides = {}) => ({ title: 'Exercises', difficulty: 'normal',
  startDate: localDate(), quantity: { target: 10, unit: 'exercises' }, ...overrides })

test('bulk entries, cap, undo, and project XP follow completion', async () => {
  const s = setup()
  await s.planner.saveGoal({ title: 'Practice', description: '' })
  await s.planner.saveTask(input({ goalId: s.data().goals[0].id }))
  const id = s.task().id
  await s.planner.recordTaskQuantity(id, 1)
  await s.planner.recordTaskQuantity(id, 4)
  assert.equal(quantityCount(s.task()), 5)
  assert.equal(getProgress(s.data()).xp, 0)
  await s.planner.recordTaskQuantity(id, 100)
  assert.equal(quantityCount(s.task()), 10)
  assert.equal(s.task().completed.xp, plannerConfig.xpByDifficulty.normal)
  const xp = getProgress(s.data()).xp
  assert.ok(xp > s.task().completed.xp)
  const completedAt = s.task().completed.at
  await s.planner.recordTaskQuantity(id, 1)
  assert.equal(getProgress(s.data()).xp, xp)
  assert.equal(s.task().completed.at, completedAt)
  assert.deepEqual(s.rewards, ['goal'])
  await s.planner.recordTaskQuantity(id, 'undo')
  assert.equal(quantityCount(s.task()), 5)
  assert.equal(getProgress(s.data()).xp, 0)
  assert.equal(s.task().completed, undefined)
  await s.planner.recordTaskQuantity(id, 'undo')
  assert.equal(quantityCount(s.task()), 1)
  await s.planner.recordTaskQuantity(id, 'undo')
  await s.planner.recordTaskQuantity(id, 'undo')
  assert.equal(quantityCount(s.task()), 0)
})

test('recurring occurrences keep independent counters and reject invalid dates', async () => {
  const s = setup()
  const today = localDate(), yesterday = addDays(today, -1), tomorrow = addDays(today, 1)
  await s.planner.saveTask(input({ recurrence: { start: yesterday, unit: 'day', interval: 1, count: 2 } }))
  const id = s.task().id
  await s.planner.recordTaskQuantity(id, 3, yesterday)
  await s.planner.recordTaskQuantity(id, 10, today)
  assert.equal(quantityCount(s.task(), yesterday), 3)
  assert.equal(quantityCount(s.task(), today), 10)
  assert.equal(s.task().completions[yesterday], undefined)
  assert.ok(s.task().completions[today])
  assert.equal(getProgress(s.data()).xp, plannerConfig.xpByDifficulty.normal)
  await assert.rejects(s.planner.recordTaskQuantity(id, 1, tomorrow))
  await assert.rejects(s.planner.recordTaskQuantity(id, 1, addDays(yesterday, -1)))
  await s.planner.recordTaskQuantity(id, 'undo', today)
  assert.equal(quantityCount(s.task(), yesterday), 3)
  assert.equal(getProgress(s.data()).xp, 0)
})

test('target edits preserve entries and recalculate completion', async () => {
  const s = setup()
  await s.planner.saveTask(input())
  const id = s.task().id
  await s.planner.recordTaskQuantity(id, 6)
  await s.planner.saveTask(input({ quantity: { target: 5 } }), id)
  assert.equal(quantityCount(s.task()), 6)
  assert.ok(s.task().completed)
  await s.planner.saveTask(input({ quantity: { target: 20 } }), id)
  assert.equal(quantityCount(s.task()), 6)
  assert.equal(s.task().completed, undefined)
  assert.equal(getProgress(s.data()).xp, 0)
})

test('progress and undo history survive backup, including legacy tasks', async () => {
  const s = setup()
  await s.planner.saveTask(input())
  await s.planner.recordTaskQuantity(s.task().id, 2)
  await s.planner.recordTaskQuantity(s.task().id, 3)
  const backup = await s.planner.exportBackup()
  const restored = setup()
  await restored.planner.restoreBackup(backup)
  assert.deepEqual(restored.data(), JSON.parse(JSON.stringify(s.data())))
  await restored.planner.recordTaskQuantity(restored.task().id, 'undo')
  assert.equal(quantityCount(restored.task()), 2)
  await s.planner.saveTask(input({ title: 'Simple', quantity: undefined }))
  assert.deepEqual(parseBackup(serializeBackup(s.data())), JSON.parse(JSON.stringify(s.data())))
  const invalid = JSON.parse(backup)
  invalid.data.tasks[0].quantityProgress.total = [-1]
  assert.throws(() => parseBackup(JSON.stringify(invalid)), /invalid/)
})

test('validation blocks invalid amounts, targets, and check bypass', async () => {
  const s = setup()
  for (const target of [0, -1, 1.5, 1000001, NaN]) {
    await assert.rejects(s.planner.saveTask(input({ quantity: { target } })))
  }
  await s.planner.saveTask(input({ startDate: addDays(localDate(), 1) }))
  const id = s.task().id
  assert.equal(s.task().startDate, undefined)
  await s.planner.saveTask(input(), id)
  for (const amount of [0, -1, 1.5, NaN, Infinity]) {
    await assert.rejects(s.planner.recordTaskQuantity(id, amount))
  }
  await assert.rejects(s.planner.setTaskCompleted(id, true))
  assert.equal(quantityCount(s.task()), 0)
  assert.equal(getProgress(s.data()).xp, 0)
})

test('quantity tasks ignore dates on create, update, and legacy backups', async () => {
  const s = setup()
  await s.planner.saveTask(input({ startDate: 'invalid-hidden-date' }))
  assert.equal(s.task().startDate, undefined)
  const id = s.task().id
  await s.planner.recordTaskQuantity(id, 2)
  const backup = JSON.parse(await s.planner.exportBackup())
  backup.data.tasks[0].startDate = addDays(localDate(), 30)
  await s.planner.restoreBackup(JSON.stringify(backup))
  await s.planner.recordTaskQuantity(id, 3)
  assert.equal(quantityCount(s.task()), 5)
  await s.planner.saveTask(input({ startDate: addDays(localDate(), 30) }), id)
  assert.equal(s.task().startDate, undefined)
  assert.equal(quantityCount(s.task()), 5)
})

test('completed simple tasks retain their reward when converted to quantity', async () => {
  const s = setup()
  await s.planner.saveTask(input({ quantity: undefined }))
  const id = s.task().id
  await s.planner.setTaskCompleted(id, true)
  const completion = { ...s.task().completed }
  await s.planner.saveTask(input(), id)
  assert.equal(quantityCount(s.task()), 10)
  assert.deepEqual(s.task().completed, completion)
  await s.planner.recordTaskQuantity(id, 'undo')
  assert.equal(getProgress(s.data()).xp, 0)
})

test('recurring target edits reconcile each occurrence and preserve partial history', async () => {
  const s = setup()
  const today = localDate(), yesterday = addDays(today, -1)
  const recurring = input({ recurrence: { start: yesterday, unit: 'day', interval: 1, count: 2 } })
  await s.planner.saveTask(recurring)
  const id = s.task().id
  await s.planner.recordTaskQuantity(id, 4, yesterday)
  await s.planner.recordTaskQuantity(id, 10, today)
  await s.planner.saveTask({ ...recurring, quantity: { target: 20 } }, id)
  assert.equal(quantityCount(s.task(), yesterday), 4)
  assert.equal(quantityCount(s.task(), today), 10)
  assert.equal(getProgress(s.data()).xp, 0)
  await s.planner.saveTask({ ...recurring, quantity: { target: 3 } }, id)
  assert.equal(getProgress(s.data()).xp, 2 * plannerConfig.xpByDifficulty.normal)
  const restored = setup()
  await restored.planner.restoreBackup(await s.planner.exportBackup())
  await restored.planner.recordTaskQuantity(id, 'undo', yesterday)
  assert.equal(quantityCount(restored.task(), yesterday), 0)
  assert.equal(quantityCount(restored.task(), today), 10)
})

test('saving a legacy recurring quantity task as cumulative preserves recorded entries', async () => {
  const s = setup()
  const today = localDate(), yesterday = addDays(today, -1)
  await s.planner.saveTask(input({ recurrence: { start: yesterday, unit: 'day', interval: 1 } }))
  const id = s.task().id
  await s.planner.recordTaskQuantity(id, 2, yesterday)
  await s.planner.recordTaskQuantity(id, 3, today)
  await s.planner.saveTask(input(), id)
  assert.equal(s.task().recurrence, undefined)
  assert.equal(quantityCount(s.task()), 5)
  await s.planner.recordTaskQuantity(id, 'undo')
  assert.equal(quantityCount(s.task()), 2)
  assert.equal(getProgress(s.data()).xp, 0)
})

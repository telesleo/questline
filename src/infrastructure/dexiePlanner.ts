import Dexie, { liveQuery, type Table } from 'dexie'
import type { PlannerRepository } from '../application/planner'
import { removeLegacyTaskQuantity } from '../domain/legacyTasks'
import { createEmptyPlannerData, type PlannerData } from '../domain/planner'

const storageKey = 'planner'
type StoredPlanner = { key: string; data: PlannerData }

const initialTaskIds = new Set(['example-0', 'example-1', 'example-2'])

export class DexiePlannerRepository implements PlannerRepository {
  private readonly database = new Dexie('questline')
  private readonly records: Table<StoredPlanner, string>
  private readonly ready: Promise<unknown>

  constructor() {
    this.database.version(1).stores({ records: 'key' })
    this.database.version(3).stores({ records: 'key' }).upgrade(async transaction => {
      const records = transaction.table<StoredPlanner, string>('records')
      const stored = await records.get(storageKey)
      if (!stored) return
      const tasks = stored.data.tasks.filter(task => !initialTaskIds.has(task.id))
      if (tasks.length === stored.data.tasks.length) return
      await records.put({ ...stored, data: { ...stored.data, tasks } })
    })
    this.database.version(4).stores({ records: 'key' }).upgrade(async transaction => {
      const records = transaction.table<StoredPlanner, string>('records')
      const stored = await records.get(storageKey)
      if (!stored) return
      const tasks = stored.data.tasks.map(removeLegacyTaskQuantity)
      await records.put({ ...stored, data: { ...stored.data, tasks } })
    })
    this.records = this.database.table('records')
    this.ready = this.database.transaction('rw', this.records, async () => {
      if (await this.records.get(storageKey)) return
      await this.records.add({
        key: storageKey,
        data: createEmptyPlannerData(),
      })
    })
  }

  observe(onData: (data: PlannerData) => void, onError: (error: unknown) => void) {
    const subscription = liveQuery(() => this.read()).subscribe({ next: onData, error: onError })
    return () => subscription.unsubscribe()
  }

  async read() {
    await this.ready
    return this.readRecord()
  }

  async update(change: (data: PlannerData) => PlannerData) {
    await this.ready
    await this.database.transaction('rw', this.records, async () => {
      const data = await this.readRecord()
      await this.records.put({ key: storageKey, data: change(data) })
    })
  }

  private async readRecord() {
    const record = await this.records.get(storageKey)
    if (!record) throw new Error('Planner data is unavailable.')
    return record.data
  }
}

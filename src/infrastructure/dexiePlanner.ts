import Dexie, { liveQuery, type Table } from 'dexie'
import type { PlannerRepository } from '../application/planner'
import { createEmptyPlannerData, type PlannerData } from '../domain/planner'

const storageKey = 'planner'
type StoredPlanner = { key: string; data: PlannerData }

export class DexiePlannerRepository implements PlannerRepository {
  private readonly database = new Dexie('questline')
  private readonly records: Table<StoredPlanner, string>
  private readonly ready: Promise<unknown>

  constructor() {
    this.database.version(4).stores({ records: 'key' })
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

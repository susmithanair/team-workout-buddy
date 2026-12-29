import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CHECK_IN_QUEUE_KEY,
  LocalRepository,
  createSupabaseClient,
  enqueueCheckIn,
  flushCheckInQueue,
  readSupabaseConfiguration,
} from './repository.ts'
import type { SessionLog } from '../types/workout.ts'

class MemoryStorage implements Pick<Storage, 'getItem' | 'setItem'> {
  private values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
}

const checkIn: SessionLog = {
  id: 'check-in-1',
  date: '2026-12-28',
  memberId: 'member-1',
  memberName: 'Teammate',
  completed: true,
  rpe: 6,
  soreness: 2,
  note: '',
  savedAt: '2026-12-28T12:00:00.000Z',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('repository configuration', () => {
  it('uses the local repository when Supabase environment variables are absent', async () => {
    const storage = new MemoryStorage()
    vi.stubGlobal('localStorage', storage)
    const configuration = readSupabaseConfiguration({})
    const repository = new LocalRepository()

    expect(configuration.status).toBe('missing')
    await expect(createSupabaseClient(configuration)).resolves.toBeNull()
    await expect(repository.load()).resolves.toMatchObject({
      roster: [],
      buddyGroups: [],
      groupAssignments: [],
      checkIns: [],
      dayOverrides: {},
    })
  })

  it('rejects partial, malformed, and service-role configuration', () => {
    expect(readSupabaseConfiguration({ VITE_SUPABASE_URL: 'https://project.supabase.co' }).status).toBe('invalid')
    expect(readSupabaseConfiguration({
      VITE_SUPABASE_URL: 'not a URL',
      VITE_SUPABASE_ANON_KEY: 'public-anon-key',
    }).status).toBe('invalid')
    expect(readSupabaseConfiguration({
      VITE_SUPABASE_URL: 'https://project.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'service_role_secret',
    }).status).toBe('invalid')
  })
})

describe('offline check-in queue', () => {
  it('keeps failed writes queued and removes them after a successful reconnect flush', async () => {
    const storage = new MemoryStorage()
    enqueueCheckIn(checkIn, storage)

    const failedFlush = await flushCheckInQueue(async () => {
      throw new Error('offline')
    }, storage)
    expect(failedFlush).toEqual({ sent: 0, remaining: 1 })

    const sent: SessionLog[] = []
    const reconnectedFlush = await flushCheckInQueue(async (entry) => {
      sent.push(entry)
    }, storage)
    expect(reconnectedFlush).toEqual({ sent: 1, remaining: 0 })
    expect(sent).toEqual([checkIn])
    expect(JSON.parse(storage.getItem(CHECK_IN_QUEUE_KEY) ?? '')).toEqual({ version: 1, pending: [] })
  })
})

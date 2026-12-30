import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_TEAM, DEFAULT_PREFS } from '../data/demo.ts'
import { exercises } from '../engine/catalog.ts'
import type {
  CustomExercise,
  GroupAssignment,
  SessionLog,
  SessionPlan,
} from '../types/workout.ts'
import {
  STORAGE_KEYS,
  checkKey,
  loadActiveMemberId,
  loadBuddyGroups,
  loadChecks,
  loadCustomExercises,
  loadDayOverrides,
  loadDemoTeamExplicitlySelected,
  loadGroupAssignments,
  loadLogs,
  loadPinnedPlans,
  loadPreferencesByMember,
  loadPrefs,
  loadRecommendationRuns,
  loadSwaps,
  loadTeam,
  loadYoutubeLinks,
  saveActiveMemberId,
  saveBuddyGroups,
  saveChecks,
  saveCustomExercises,
  saveDayOverrides,
  saveDemoTeamExplicitlySelected,
  saveGroupAssignments,
  saveLogs,
  savePinnedPlans,
  savePreferencesByMember,
  savePrefs,
  saveRecommendationRuns,
  saveSwaps,
  saveTeam,
  saveYoutubeLinks,
} from './storage.ts'

class MemoryStorage implements Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }
}

const log: SessionLog = {
  id: 'log-1',
  date: '2026-06-01',
  memberId: 'demo-alex',
  memberName: 'Alex',
  completed: true,
  rpe: 6,
  soreness: 2,
  note: '',
  savedAt: '2026-06-01T12:00:00.000Z',
}
const customExercise: CustomExercise = { ...exercises[0]!, id: 'custom-1', source: 'custom' }
const plan: SessionPlan = {
  date: '2026-06-01',
  emphasis: 'Strength',
  warmup: [],
  mainBlocks: [],
  finisher: [],
}
const group = { id: 'group-1', name: 'Crew', memberIds: ['demo-alex'] }
const assignment: GroupAssignment = {
  id: 'assignment-1',
  groupId: group.id,
  date: '2026-06-01',
  source: 'generated',
  workoutTitle: 'Strength',
  exerciseIds: ['squat'],
}

let storage: MemoryStorage

beforeEach(() => {
  storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('local storage persistence', () => {
  it('creates stable check-in keys and loads fallback defaults for empty stores', () => {
    expect(checkKey('2026-06-01', 'alex', 'slot-2', 1)).toBe('2026-06-01|alex|slot-2|1')
    expect(loadTeam()).toBeNull()
    expect(loadDemoTeamExplicitlySelected()).toBe(false)
    expect(loadActiveMemberId()).toBeNull()
    expect(loadSwaps()).toEqual({})
    expect(loadChecks()).toEqual({})
    expect(loadLogs()).toEqual([])
    expect(loadPrefs()).toEqual(DEFAULT_PREFS)
    expect(loadDayOverrides()).toEqual({})
    expect(loadRecommendationRuns()).toEqual({})
    expect(loadYoutubeLinks()).toEqual({})
    expect(loadCustomExercises()).toEqual([])
    expect(loadPreferencesByMember()).toEqual({})
    expect(loadBuddyGroups()).toEqual([])
    expect(loadGroupAssignments()).toEqual([])
    expect(loadPinnedPlans()).toEqual({})
  })

  it('round-trips every persisted store through its public save and load functions', () => {
    saveTeam(DEMO_TEAM)
    saveDemoTeamExplicitlySelected(true)
    saveActiveMemberId('demo-alex')
    saveSwaps({ '2026-06-01': { 'demo-alex': { 'slot-1': 'squat' } } })
    saveChecks({ completed: true })
    saveLogs([log])
    savePrefs({ sound: false, vibrate: true, autoRest: false })
    saveDayOverrides({ '2026-06-01': 2 })
    saveRecommendationRuns({ '2026-06-02': 3 })
    saveYoutubeLinks({ squat: 'https://youtu.be/VideoId12345' })
    saveCustomExercises([customExercise])
    savePreferencesByMember({ 'demo-alex': { squat: 'favorite' } })
    saveBuddyGroups([group])
    saveGroupAssignments([assignment])
    savePinnedPlans({ '2026-06-01': plan })

    expect(loadTeam()).toEqual(DEMO_TEAM)
    expect(loadDemoTeamExplicitlySelected()).toBe(true)
    expect(loadActiveMemberId()).toBe('demo-alex')
    expect(loadSwaps()).toEqual({ '2026-06-01': { 'demo-alex': { 'slot-1': 'squat' } } })
    expect(loadChecks()).toEqual({ completed: true })
    expect(loadLogs()).toEqual([log])
    expect(loadPrefs()).toEqual({ sound: false, vibrate: true, autoRest: false })
    expect(loadDayOverrides()).toEqual({ '2026-06-01': 2 })
    expect(loadRecommendationRuns()).toEqual({ '2026-06-02': 3 })
    expect(loadYoutubeLinks()).toEqual({ squat: 'https://youtu.be/VideoId12345' })
    expect(loadCustomExercises()).toEqual([customExercise])
    expect(loadPreferencesByMember()).toEqual({ 'demo-alex': { squat: 'favorite' } })
    expect(loadBuddyGroups()).toEqual([group])
    expect(loadGroupAssignments()).toEqual([assignment])
    expect(loadPinnedPlans()).toEqual({ '2026-06-01': plan })

    saveActiveMemberId(null)
    expect(loadActiveMemberId()).toBeNull()
  })

  it('filters malformed persisted values and invalid list entries', () => {
    storage.setItem(STORAGE_KEYS.checks, JSON.stringify({ yes: true, no: false, text: 'yes' }))
    storage.setItem(STORAGE_KEYS.logs, JSON.stringify([log, { ...log, rpe: 99 }]))
    storage.setItem(STORAGE_KEYS.prefs, JSON.stringify({ sound: 'yes' }))
    storage.setItem(STORAGE_KEYS.swaps, JSON.stringify({ one: { two: { slot: 3 } } }))
    storage.setItem(STORAGE_KEYS.dayOverrides, JSON.stringify({ 'not-a-date': 1 }))
    storage.setItem(STORAGE_KEYS.youtubeLinks, JSON.stringify({ squat: 'https://not-youtube.example/video' }))

    expect(loadChecks()).toEqual({ yes: true, no: false })
    expect(loadLogs()).toEqual([log])
    expect(loadPrefs()).toEqual(DEFAULT_PREFS)
    expect(loadSwaps()).toEqual({})
    expect(loadDayOverrides()).toEqual({})
    expect(loadYoutubeLinks()).toEqual({})

    storage.setItem(STORAGE_KEYS.team, '{broken')
    expect(loadTeam()).toBeNull()
    storage.setItem(STORAGE_KEYS.logs, JSON.stringify({ not: 'a list' }))
    expect(loadLogs()).toEqual([])
    storage.setItem(STORAGE_KEYS.checks, JSON.stringify(['not', 'a', 'record']))
    expect(loadChecks()).toEqual({})
  })

  it('tolerates storage APIs throwing in restricted or full storage contexts', () => {
    const unavailableStorage = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('full') },
      removeItem: () => { throw new Error('blocked') },
    }
    vi.stubGlobal('localStorage', unavailableStorage)

    expect(loadTeam()).toBeNull()
    expect(() => saveTeam(DEMO_TEAM)).not.toThrow()
    expect(() => saveActiveMemberId(null)).not.toThrow()
  })
})

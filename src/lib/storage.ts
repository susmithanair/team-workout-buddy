import { DEFAULT_PREFS } from '../data/demo.ts'
import {
  sessionLogSchema,
  teamConfigSchema,
  buddyGroupsSchema,
  customExerciseListSchema,
  dayOverrideStoreValidator,
  groupAssignmentsSchema,
  pinnedPlanStoreSchema,
  preferencesByMemberSchema,
  timerPrefsSchema,
  youtubeLinkStoreValidator,
  type DayOverrideStore,
  type BuddyGroup,
  type CustomExercise,
  type GroupAssignment,
  type PinnedPlanStore,
  type PreferencesByMember,
  type SessionLog,
  type TeamConfig,
  type TimerPrefs,
  type YoutubeLinkStore,
} from '../types/workout.ts'

export const STORAGE_KEYS = {
  team: 'twb.v1.team',
  demoTeamExplicit: 'twb.v1.demoTeamExplicit',
  activeMember: 'twb.v1.activeMember',
  swaps: 'twb.v1.swaps',
  checks: 'twb.v1.checks',
  logs: 'twb.v1.logs',
  prefs: 'twb.v1.prefs',
  dayOverrides: 'twb.v1.dayOverrides',
  recommendationRuns: 'twb.v1.recommendationRuns',
  youtubeLinks: 'twb.v1.youtubeLinks',
  customExercises: 'twb.v1.customExercises',
  preferencesByMember: 'twb.v1.preferencesByMember',
  buddyGroups: 'twb.v1.buddyGroups',
  groupAssignments: 'twb.v1.groupAssignments',
  pinnedPlans: 'twb.v1.pinnedPlans',
} as const

export type SwapStore = Record<string, Record<string, Record<string, string>>>
export type CheckStore = Record<string, boolean>

export function checkKey(date: string, memberId: string, slotId: string, setIndex: number): string {
  return `${date}|${memberId}|${slotId}|${setIndex}`
}

export function loadTeam(): TeamConfig | null {
  const parsed = teamConfigSchema.safeParse(readJson(STORAGE_KEYS.team))
  return parsed.success ? parsed.data : null
}

export function saveTeam(team: TeamConfig): void {
  writeJson(STORAGE_KEYS.team, team)
}

export function loadDemoTeamExplicitlySelected(): boolean {
  return readJson(STORAGE_KEYS.demoTeamExplicit) === true
}

export function saveDemoTeamExplicitlySelected(selected: boolean): void {
  writeJson(STORAGE_KEYS.demoTeamExplicit, selected)
}

export function loadActiveMemberId(): string | null {
  const value = readJson(STORAGE_KEYS.activeMember)
  return typeof value === 'string' && value.length > 0 ? value : null
}

export function saveActiveMemberId(id: string | null): void {
  if (id) {
    writeJson(STORAGE_KEYS.activeMember, id)
    return
  }
  try {
    localStorage.removeItem(STORAGE_KEYS.activeMember)
  } catch {
    // Private mode or a full disk should not take the workout screen down.
  }
}

export function loadSwaps(): SwapStore {
  const value = readJson(STORAGE_KEYS.swaps)
  return isSwapStore(value) ? value : {}
}

export function saveSwaps(swaps: SwapStore): void {
  writeJson(STORAGE_KEYS.swaps, swaps)
}

export function loadChecks(): CheckStore {
  const value = readJson(STORAGE_KEYS.checks)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const checks: CheckStore = {}
  for (const [key, checked] of Object.entries(value)) {
    if (typeof checked === 'boolean') checks[key] = checked
  }
  return checks
}

export function saveChecks(checks: CheckStore): void {
  writeJson(STORAGE_KEYS.checks, checks)
}

export function loadLogs(): SessionLog[] {
  const value = readJson(STORAGE_KEYS.logs)
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    const parsed = sessionLogSchema.safeParse(entry)
    return parsed.success ? [parsed.data] : []
  })
}

export function saveLogs(logs: SessionLog[]): void {
  writeJson(STORAGE_KEYS.logs, logs)
}

export function loadPrefs(): TimerPrefs {
  const parsed = timerPrefsSchema.safeParse(readJson(STORAGE_KEYS.prefs))
  return parsed.success ? parsed.data : { ...DEFAULT_PREFS }
}

export function savePrefs(prefs: TimerPrefs): void {
  writeJson(STORAGE_KEYS.prefs, prefs)
}

export function loadDayOverrides(): DayOverrideStore {
  const parsed = dayOverrideStoreValidator.safeParse(readJson(STORAGE_KEYS.dayOverrides))
  return parsed.success ? parsed.data : {}
}

export function saveDayOverrides(overrides: DayOverrideStore): void {
  writeJson(STORAGE_KEYS.dayOverrides, overrides)
}

export function loadRecommendationRuns(): DayOverrideStore {
  const parsed = dayOverrideStoreValidator.safeParse(readJson(STORAGE_KEYS.recommendationRuns))
  return parsed.success ? parsed.data : {}
}

export function saveRecommendationRuns(runs: DayOverrideStore): void {
  writeJson(STORAGE_KEYS.recommendationRuns, runs)
}

export function loadYoutubeLinks(): YoutubeLinkStore {
  const parsed = youtubeLinkStoreValidator.safeParse(readJson(STORAGE_KEYS.youtubeLinks))
  return parsed.success ? parsed.data : {}
}

export function saveYoutubeLinks(links: YoutubeLinkStore): void {
  writeJson(STORAGE_KEYS.youtubeLinks, links)
}

export function loadCustomExercises(): CustomExercise[] {
  const parsed = customExerciseListSchema.safeParse(readJson(STORAGE_KEYS.customExercises))
  return parsed.success ? parsed.data : []
}

export function saveCustomExercises(exercises: CustomExercise[]): void {
  writeJson(STORAGE_KEYS.customExercises, exercises)
}

export function loadPreferencesByMember(): PreferencesByMember {
  const parsed = preferencesByMemberSchema.safeParse(readJson(STORAGE_KEYS.preferencesByMember))
  return parsed.success ? parsed.data : {}
}

export function savePreferencesByMember(preferences: PreferencesByMember): void {
  writeJson(STORAGE_KEYS.preferencesByMember, preferences)
}

export function loadBuddyGroups(): BuddyGroup[] {
  const parsed = buddyGroupsSchema.safeParse(readJson(STORAGE_KEYS.buddyGroups))
  return parsed.success ? parsed.data : []
}

export function saveBuddyGroups(groups: BuddyGroup[]): void {
  writeJson(STORAGE_KEYS.buddyGroups, groups)
}

export function loadGroupAssignments(): GroupAssignment[] {
  const parsed = groupAssignmentsSchema.safeParse(readJson(STORAGE_KEYS.groupAssignments))
  return parsed.success ? parsed.data : []
}

export function saveGroupAssignments(assignments: GroupAssignment[]): void {
  writeJson(STORAGE_KEYS.groupAssignments, assignments)
}

export function loadPinnedPlans(): PinnedPlanStore {
  const parsed = pinnedPlanStoreSchema.safeParse(readJson(STORAGE_KEYS.pinnedPlans))
  return parsed.success ? parsed.data : {}
}

export function savePinnedPlans(plans: PinnedPlanStore): void {
  writeJson(STORAGE_KEYS.pinnedPlans, plans)
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private mode or a full disk should not take the workout screen down.
  }
}

function isSwapStore(value: unknown): value is SwapStore {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.values(value).every((byMember) => {
    if (!byMember || typeof byMember !== 'object' || Array.isArray(byMember)) return false
    return Object.values(byMember).every((bySlot) => {
      if (!bySlot || typeof bySlot !== 'object' || Array.isArray(bySlot)) return false
      return Object.values(bySlot).every((exerciseId) => typeof exerciseId === 'string')
    })
  })
}

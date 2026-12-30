import { z } from 'zod'

export const LEVELS = ['beginner', 'intermediate', 'scaled'] as const
export const EQUIPMENT_LEVELS = ['bodyweight', 'dumbbells', 'full_gym'] as const
export const FOCUS_OPTIONS = ['full_body', 'upper_lower', 'push_pull_legs', 'circuit'] as const
export const PATTERNS = ['push', 'pull', 'hinge', 'squat', 'lunge', 'core', 'conditioning'] as const
export const JOINTS = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'low_back', 'neck'] as const
export const DURATIONS = [20, 30, 45, 60] as const
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export const WEEKDAY_FOCUS_RULES = [
  'auto',
  'manual',
  'full_body',
  'upper',
  'lower',
  'push',
  'pull',
  'conditioning',
  'rest',
] as const

export type Level = (typeof LEVELS)[number]
export type Equipment = (typeof EQUIPMENT_LEVELS)[number]
export type Focus = (typeof FOCUS_OPTIONS)[number]
export type Pattern = (typeof PATTERNS)[number]
export type Joint = (typeof JOINTS)[number]
export type DurationMinutes = (typeof DURATIONS)[number]
export type Weekday = (typeof WEEKDAYS)[number]
export type WeekdayFocusRule = (typeof WEEKDAY_FOCUS_RULES)[number]
export type WeekdayFocusMap = Partial<Record<Weekday, WeekdayFocusRule>>
export type WeekdayEquipmentMap = Partial<Record<Weekday, Equipment>>
export type Section = 'warmup' | 'main' | 'finisher'

export interface Member {
  id: string
  name: string
  level: Level
  equipment: Equipment
  excludedJoints: string[]
}

export interface TeamSettings {
  daysPerWeek: number
  durationMinutes: DurationMinutes
  focus: Focus
  weekdayFocus?: WeekdayFocusMap
  excludedExerciseIds?: string[]
}

export interface TeamConfig {
  version: 1
  roster: Member[]
  settings: TeamSettings
}

export interface BuddyGroup {
  id: string
  name: string
  memberIds: string[]
  focus?: Focus
  durationMinutes?: DurationMinutes
  daysPerWeek?: number
  trainingDays?: Weekday[]
  weekdayEquipment?: WeekdayEquipmentMap
  weekdayFocus?: WeekdayFocusMap
  excludedExerciseIds?: string[]
}

export interface GroupAssignment {
  id: string
  groupId: string
  date: string
  source: 'generated' | 'library'
  workoutTitle: string
  exerciseIds: string[]
  note?: string
}

export type DayOverrideStore = Record<string, number>
export type YoutubeLinkStore = Record<string, string>
export type ExerciseYoutubeLinkType = 'top_pick' | 'alternative'
export interface ExerciseYoutubeLink {
  title: string
  url: string
  views?: number
  type: ExerciseYoutubeLinkType
  notes?: string
}
export type ExercisePreference = 'favorite' | 'neutral' | 'avoid'
export type PreferencesByMember = Record<string, Record<string, ExercisePreference>>

export interface Exercise {
  id: string
  name: string
  pattern: Pattern
  muscles: string[]
  equipment: Equipment
  jointFlags: string[]
  cue: string
  cuesByLevel: Record<Level, string>
  swapIds: string[]
  youtubeUrl?: string
  youtube_links?: ExerciseYoutubeLink[]
  source?: 'custom'
}

export interface CustomExercise extends Exercise {
  source: 'custom'
}

export interface PlannedSlot {
  slotId: string
  section: Section
  blockTitle: string
  exerciseId: string
}

export interface MainBlock {
  id: string
  title: string
  items: PlannedSlot[]
}

export interface SessionPlan {
  date: string
  emphasis: string
  focusMuscles?: string[]
  warmup: PlannedSlot[]
  mainBlocks: MainBlock[]
  finisher: PlannedSlot[]
  source?: 'manual'
}

export type PinnedPlanStore = Record<string, SessionPlan>

export interface Prescription {
  sets: number
  reps: string
  load: string
  restSeconds: number
  cue: string
}

export interface SessionLog {
  id: string
  date: string
  memberId: string
  memberName: string
  completed: boolean
  rpe: number
  soreness: number
  note: string
  savedAt: string
}

export interface TimerPrefs {
  sound: boolean
  vibrate: boolean
  autoRest: boolean
}

const levelSchema = z.enum(LEVELS)
const equipmentSchema = z.enum(EQUIPMENT_LEVELS)
const focusSchema = z.enum(FOCUS_OPTIONS)
const patternSchema = z.enum(PATTERNS)
const weekdayFocusRuleSchema = z.enum(WEEKDAY_FOCUS_RULES)
const weekdayFocusMapSchema = z.partialRecord(z.enum(WEEKDAYS), weekdayFocusRuleSchema)
const excludedExerciseIdsSchema = z.array(z.string().trim().min(1).max(100)).max(500)

export const memberSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(40),
  level: levelSchema,
  equipment: equipmentSchema,
  excludedJoints: z.array(z.string().trim().min(1).max(40)).max(12),
})

export const teamSettingsSchema = z.object({
  daysPerWeek: z.number().int().min(2).max(6),
  durationMinutes: z.union([z.literal(20), z.literal(30), z.literal(45), z.literal(60)]),
  focus: focusSchema,
  weekdayFocus: weekdayFocusMapSchema.optional(),
  excludedExerciseIds: excludedExerciseIdsSchema.optional(),
})

const teamBaseSchema = z.object({
  version: z.literal(1),
  roster: z.array(memberSchema).max(16),
  settings: teamSettingsSchema,
})

const dayOverrideStoreSchema = z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/u), z.number().int().min(0))
const youtubeLinkStoreSchema = z.record(z.string().min(1), z.string().url().refine(isAllowedYoutubeUrl, {
  message: 'Use a YouTube watch, youtu.be, or Shorts URL.',
}))

function checkUniqueMemberIds(team: { roster: Member[] }, ctx: z.RefinementCtx): void {
  const ids = team.roster.map((member) => member.id)
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: 'custom', message: 'Roster has duplicate member ids.' })
  }
}

const buddyGroupSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(60),
  memberIds: z.array(z.string().min(1)).max(16),
  focus: focusSchema.optional(),
  durationMinutes: z.union([z.literal(20), z.literal(30), z.literal(45), z.literal(60)]).optional(),
  daysPerWeek: z.number().int().min(2).max(7).optional(),
  trainingDays: z.array(z.enum(WEEKDAYS)).max(7).optional(),
  weekdayEquipment: z.partialRecord(z.enum(WEEKDAYS), equipmentSchema).optional(),
  weekdayFocus: weekdayFocusMapSchema.optional(),
  excludedExerciseIds: excludedExerciseIdsSchema.optional(),
}).superRefine((group, ctx) => {
  if (new Set(group.memberIds).size !== group.memberIds.length) {
    ctx.addIssue({ code: 'custom', message: 'A buddy group cannot contain duplicate member ids.' })
  }
  if (group.trainingDays && new Set(group.trainingDays).size !== group.trainingDays.length) {
    ctx.addIssue({ code: 'custom', message: 'Buddy group training days must be unique.' })
  }
})

export const groupAssignmentSchema = z.object({
  id: z.string().trim().min(1).max(80),
  groupId: z.string().trim().min(1).max(80),
  date: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/u), z.literal('weekStart')]),
  source: z.enum(['generated', 'library']),
  workoutTitle: z.string().trim().min(1).max(100),
  exerciseIds: z.array(z.string().min(1)).min(1).max(100),
  note: z.string().max(500).optional(),
})

export const buddyGroupsSchema = z.array(buddyGroupSchema).max(32).superRefine((groups, ctx) => {
  if (new Set(groups.map((group) => group.id)).size !== groups.length) {
    ctx.addIssue({ code: 'custom', message: 'Buddy group ids must be unique.' })
  }
})

export const groupAssignmentsSchema = z.array(groupAssignmentSchema).max(500).superRefine((assignments, ctx) => {
  if (new Set(assignments.map((assignment) => assignment.id)).size !== assignments.length) {
    ctx.addIssue({ code: 'custom', message: 'Group assignment ids must be unique.' })
  }
})

const plannedSlotSchema = z.object({
  slotId: z.string().min(1),
  section: z.enum(['warmup', 'main', 'finisher']),
  blockTitle: z.string(),
  exerciseId: z.string().min(1),
})

export const sessionPlanSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  emphasis: z.string(),
  focusMuscles: z.array(z.string().min(1)).optional(),
  warmup: z.array(plannedSlotSchema),
  mainBlocks: z.array(z.object({
    id: z.string().min(1),
    title: z.string(),
    items: z.array(plannedSlotSchema),
  })),
  finisher: z.array(plannedSlotSchema),
  source: z.literal('manual').optional(),
})

export const pinnedPlanStoreSchema = z.record(
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  sessionPlanSchema,
)

export const teamConfigSchema = teamBaseSchema.superRefine(checkUniqueMemberIds)

export const teamBackupSchema = teamBaseSchema
  .extend({
    dayOverrides: dayOverrideStoreSchema.optional(),
    youtubeLinks: youtubeLinkStoreSchema.optional(),
    buddyGroups: buddyGroupsSchema.optional(),
    groupAssignments: groupAssignmentsSchema.optional(),
  })
  .superRefine(checkUniqueMemberIds)

export const dayOverrideStoreValidator = dayOverrideStoreSchema
export const youtubeLinkStoreValidator = youtubeLinkStoreSchema

export const youtubeUrlSchema = z.string().url().refine(isAllowedYoutubeUrl, {
  message: 'Use a YouTube watch, youtu.be, or Shorts URL.',
})

export const exerciseYoutubeLinkSchema = z.object({
  title: z.string().min(1),
  url: youtubeUrlSchema,
  views: z.number().int().nonnegative().optional(),
  type: z.enum(['top_pick', 'alternative']),
  notes: z.string().max(500).optional(),
})

export const exerciseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  pattern: patternSchema,
  muscles: z.array(z.string().min(1)).min(1),
  equipment: equipmentSchema,
  jointFlags: z.array(z.string()),
  cue: z.string().min(1),
  cuesByLevel: z.object({
    beginner: z.string().min(1),
    intermediate: z.string().min(1),
    scaled: z.string().min(1),
  }),
  swapIds: z.array(z.string()),
  youtubeUrl: youtubeUrlSchema.optional(),
  youtube_links: z.array(exerciseYoutubeLinkSchema).optional(),
})

export const customExerciseSchema = exerciseSchema.extend({
  source: z.literal('custom'),
})

export const customExerciseListSchema = z.array(customExerciseSchema).max(500).superRefine((items, ctx) => {
  const ids = items.map((exercise) => exercise.id)
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: 'custom', message: 'Custom exercise ids must be unique.' })
  }
})

export const exerciseListSchema = z.array(exerciseSchema).min(24)
export const preferencesByMemberSchema = z.record(
  z.string().min(1),
  z.record(z.string().min(1), z.enum(['favorite', 'neutral', 'avoid'])),
)
export const libraryBackupSchema = z.object({
  version: z.literal(1),
  customExercises: customExerciseListSchema,
  preferencesByMember: preferencesByMemberSchema,
})

export const sessionLogSchema = z.object({
  id: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  memberId: z.string().min(1),
  memberName: z.string().min(1).max(40),
  completed: z.boolean(),
  rpe: z.number().int().min(1).max(10),
  soreness: z.number().int().min(1).max(5),
  note: z.string().max(500),
  savedAt: z.string().min(1),
})

export const timerPrefsSchema = z.object({
  sound: z.boolean(),
  vibrate: z.boolean(),
  autoRest: z.boolean(),
})

export type DecodeResult =
  | { ok: true; team: TeamConfig }
  | { ok: false; error: string }

export function isJoint(value: string): value is Joint {
  return (JOINTS as readonly string[]).includes(value)
}

function isAllowedYoutubeUrl(value: string): boolean {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:') return false
    if (url.hostname === 'www.youtube.com' && url.pathname === '/watch') {
      return Boolean(url.searchParams.get('v'))
    }
    if (url.hostname === 'youtu.be') {
      return /^\/[^/]+\/?$/u.test(url.pathname)
    }
    return url.hostname === 'www.youtube.com' && /^\/shorts\/[^/]+\/?$/u.test(url.pathname)
  } catch {
    return false
  }
}

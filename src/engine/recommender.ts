import type {
  Equipment,
  Exercise,
  Member,
  PinnedPlanStore,
  PreferencesByMember,
  SessionLog,
  SessionPlan,
  TeamSettings,
  WeekdayEquipmentMap,
} from '../types/workout.ts'
import { addDays, allSlots, compileSession, weekdayFocusForDate, weekdayForDate } from './planner.ts'
import { preferenceFor } from './preferences.ts'
import { resolveExercise } from './resolve.ts'
import { equipmentAllows, memberForEquipmentLimit } from './scaling.ts'

export interface DayRecommendationInput {
  catalog: readonly Exercise[]
  settings: TeamSettings
  date: string
  weekdayEquipment?: WeekdayEquipmentMap
  members?: readonly Member[]
  preferencesByMember?: PreferencesByMember
  recentCheckIns?: readonly SessionLog[]
  variation?: number
  previousVariations?: Readonly<Record<string, number>>
  recentExerciseIds?: readonly string[]
  plansByDate?: Readonly<Record<string, SessionPlan>>
  excludedExerciseIds?: readonly string[]
}

export interface DayRecommendation {
  plan: SessionPlan
  reasonsBySlot: Record<string, string[]>
  conflicts: string[]
}

export interface WeekRecommendationInput extends Omit<DayRecommendationInput, 'date'> {
  anchorDate: string
  days?: number
  pinnedPlans?: PinnedPlanStore
  overriddenPlans?: Readonly<Record<string, SessionPlan>>
  manualOverrideDates?: readonly string[]
}

export interface RecommendedDay extends DayRecommendation {
  date: string
  pinned: boolean
  overridden: boolean
}

export interface WeekRecommendation {
  days: RecommendedDay[]
  conflicts: string[]
}

const DURATIONS = [20, 30, 45, 60] as const
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u

export function recommendDayPlan(input: DayRecommendationInput): DayRecommendation {
  const excludedIds = [...new Set([
    ...(input.settings.excludedExerciseIds ?? []),
    ...(input.excludedExerciseIds ?? []),
  ])]
  const excluded = new Set(excludedIds)
  const equipmentLimit: Equipment | undefined = input.weekdayEquipment?.[weekdayForDate(input.date)]
  const availableCatalog = input.catalog.filter((exercise) =>
    !excluded.has(exercise.id) && (!equipmentLimit || equipmentAllows(equipmentLimit, exercise.equipment)),
  )
  const preferences = input.preferencesByMember ?? {}
  const members = (input.members ?? []).map((member) => memberForEquipmentLimit(member, equipmentLimit))
  const conflicts: string[] = []

  if (!DATE_PATTERN.test(input.date)) {
    throw new Error('Date must be YYYY-MM-DD.')
  }
  const rule = weekdayFocusForDate(input.settings, input.date)

  if (rule === 'manual') {
    return {
      plan: emptyPlan(input.date, 'Manual workout'),
      reasonsBySlot: {},
      conflicts: [],
    }
  }

  if (rule !== 'rest' && availableCatalog.length === 0) {
    return {
      plan: emptyPlan(input.date, 'No available movements'),
      reasonsBySlot: {},
      conflicts: [equipmentLimit
        ? `No catalog exercises fit the ${equipmentLimit.replaceAll('_', ' ')} availability and exercise exclusions.`
        : 'Every catalog exercise is explicitly excluded. Remove an exclusion to build a plan.'],
    }
  }

  const fatigue = fatigueAdjustment(
    input.recentCheckIns ?? [],
    members,
    input.date,
    input.settings.durationMinutes,
  )
  const adjustedSettings = fatigue.reduced
    ? { ...input.settings, durationMinutes: fatigue.duration }
    : input.settings
  if (fatigue.reduced) {
    conflicts.push(
      `Recent high effort or soreness: session volume reduced to ${fatigue.duration} minutes.`,
    )
  } else if (fatigue.detected) {
    conflicts.push('Recent high effort or soreness noted; session already uses the 20-minute minimum.')
  }

  const plan = rule === 'rest'
    ? emptyPlan(input.date, 'Rest day')
    : compileSession(
        availableCatalog,
        adjustedSettings,
        input.date,
        input.variation ?? 0,
        input.previousVariations ?? {},
        preferences,
        {
          recentExerciseIds: input.recentExerciseIds,
          plansByDate: input.plansByDate,
        },
      )

  const recentIds = new Set(input.recentExerciseIds ?? [])
  for (const [planDate, recentPlan] of Object.entries(input.plansByDate ?? {})) {
    if (planDate < input.date) {
      for (const slot of allSlots(recentPlan)) recentIds.add(slot.exerciseId)
    }
  }
  const reasonsBySlot: Record<string, string[]> = {}
  for (const slot of allSlots(plan)) {
    const programmed = input.catalog.find((exercise) => exercise.id === slot.exerciseId)
    if (!programmed) continue
    const reasons: string[] = []
    if (rule !== 'auto') reasons.push(`Focus: ${rule.replaceAll('_', ' ')}`)
    if (recentIds.size > 0) {
      reasons.push(recentIds.has(programmed.id) ? 'Recent move retained' : 'Recent repetition avoided')
    }

    const favoriteCount = members.filter(
      (member) => preferenceFor(preferences, member.id, programmed.id) === 'favorite',
    ).length
    const avoidCount = members.filter(
      (member) => preferenceFor(preferences, member.id, programmed.id) === 'avoid',
    ).length
    if (favoriteCount > 0) reasons.push('Crew favorite')
    if (avoidCount > 0) reasons.push('Avoid preference')

    for (const member of members) {
      const resolution = resolveExercise(
        programmed,
        member,
        input.catalog,
        undefined,
        preferences,
        excludedIds,
      )
      if (resolution.status === 'blocked') {
        conflicts.push(`${member.name}: ${resolution.reason}`)
      } else if (resolution.swapped && resolution.exercise) {
        reasons.push(`Safety/preference swap for ${member.name}`)
      } else if (resolution.reason.includes('marked avoid')) {
        reasons.push(`Avoid retained for ${member.name}; no safe alternative`)
      }
    }
    reasonsBySlot[slot.slotId] = reasons.length > 0 ? reasons : ['Fits the selected weekday focus and preferences']
  }

  return { plan, reasonsBySlot, conflicts: [...new Set(conflicts)] }
}

export function recommendWeekPlan(input: WeekRecommendationInput): WeekRecommendation {
  if (!DATE_PATTERN.test(input.anchorDate)) {
    throw new Error('Anchor date must be YYYY-MM-DD.')
  }
  const days = input.days ?? 7
  if (!Number.isInteger(days) || days < 1 || days > 14) {
    throw new Error('Week recommendations must contain 1 to 14 days.')
  }

  const plansByDate: Record<string, SessionPlan> = {
    ...input.pinnedPlans,
    ...input.overriddenPlans,
  }
  const recentIds = new Set(input.recentExerciseIds ?? [])
  for (const [date, plan] of Object.entries(plansByDate)) {
    if (date >= input.anchorDate) continue
    const ageDays = Math.floor(
      (Date.parse(`${input.anchorDate}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000,
    )
    if (ageDays >= 1 && ageDays <= input.settings.daysPerWeek) {
      for (const slot of allSlots(plan)) recentIds.add(slot.exerciseId)
    }
  }
  const results: RecommendedDay[] = []
  for (let offset = 0; offset < days; offset += 1) {
    const date = addDays(input.anchorDate, offset)
    const override = input.overriddenPlans?.[date]
    const pinned = input.pinnedPlans?.[date]
    const preservedPlan = override ?? pinned
    if (preservedPlan) {
      plansByDate[date] = preservedPlan
      for (const slot of allSlots(preservedPlan)) recentIds.add(slot.exerciseId)
      results.push({
        date,
        plan: preservedPlan,
        reasonsBySlot: Object.fromEntries(
          allSlots(preservedPlan).map((slot) => [
            slot.slotId,
            [override ? 'Saved day override preserved' : 'Pinned day preserved'],
          ]),
        ),
        conflicts: [],
        pinned: Boolean(pinned),
        overridden: Boolean(override),
      })
      continue
    }

    const recommendation = recommendDayPlan({
      ...input,
      date,
      variation: input.previousVariations?.[date] ?? input.variation ?? 0,
      plansByDate,
      recentExerciseIds: [...recentIds],
    })
    plansByDate[date] = recommendation.plan
    for (const slot of allSlots(recommendation.plan)) recentIds.add(slot.exerciseId)
    const manualOverride = input.manualOverrideDates?.includes(date) ?? false
    const reasonsBySlot = manualOverride
      ? Object.fromEntries(Object.entries(recommendation.reasonsBySlot).map(([slotId, reasons]) => [
          slotId,
          ['Saved day variation preserved', ...reasons],
        ]))
      : recommendation.reasonsBySlot
    results.push({
      ...recommendation,
      reasonsBySlot,
      date,
      pinned: false,
      overridden: manualOverride,
    })
  }

  return {
    days: results,
    conflicts: [...new Set(results.flatMap((day) => day.conflicts))],
  }
}

function emptyPlan(date: string, emphasis: string): SessionPlan {
  return { date, emphasis, warmup: [], mainBlocks: [], finisher: [] }
}

function fatigueAdjustment(
  logs: readonly SessionLog[],
  members: readonly Member[],
  date: string,
  durationMinutes: TeamSettings['durationMinutes'],
): { detected: boolean; reduced: boolean; duration: TeamSettings['durationMinutes'] } {
  const memberIds = new Set(members.map((member) => member.id))
  const recentFatigue = logs.some((log) => {
    if (log.date >= date || (memberIds.size > 0 && !memberIds.has(log.memberId))) return false
    const ageDays = Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${log.date}T00:00:00Z`)) / 86_400_000)
    return ageDays <= 7 && (log.rpe >= 9 || log.soreness >= 4)
  })
  if (!recentFatigue) return { detected: false, reduced: false, duration: durationMinutes }
  const index = DURATIONS.indexOf(durationMinutes)
  const duration = DURATIONS[Math.max(0, index - 1)] ?? 20
  return { detected: true, reduced: duration < durationMinutes, duration }
}

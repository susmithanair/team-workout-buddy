import type { Exercise, ExercisePreference, Member, PreferencesByMember } from '../types/workout.ts'
import { exerciseById } from './catalog.ts'
import { preferenceFor } from './preferences.ts'
import { equipmentAllows } from './scaling.ts'

export interface Resolution {
  exercise: Exercise | null
  programmed: Exercise
  reason: string
  swapped: boolean
  status: 'ready' | 'blocked'
}

export interface SwapOption {
  exercise: Exercise
  note: string
  preference: ExercisePreference
}

export function isSafe(exercise: Exercise, member: Member): boolean {
  if (!equipmentAllows(member.equipment, exercise.equipment)) return false
  return !exercise.jointFlags.some((joint) => member.excludedJoints.includes(joint))
}

export function resolveExercise(
  programmed: Exercise,
  member: Member,
  catalog: readonly Exercise[],
  overrideId?: string,
  preferencesByMember: PreferencesByMember = {},
  excludedExerciseIds: readonly string[] = [],
): Resolution {
  if (overrideId) {
    const chosen = exerciseById(catalog, overrideId)
    if (chosen && !excludedExerciseIds.includes(chosen.id) && isSafe(chosen, member)) {
      return {
        exercise: chosen,
        programmed,
        reason: 'You picked this swap for today.',
        swapped: chosen.id !== programmed.id,
        status: 'ready',
      }
    }
  }

  const programmedSafe = !excludedExerciseIds.includes(programmed.id) && isSafe(programmed, member)
  const programmedPreference = preferenceFor(preferencesByMember, member.id, programmed.id)
  if (programmedSafe && programmedPreference !== 'avoid') {
    return {
      exercise: programmed,
      programmed,
      reason: 'Matches the team plan.',
      swapped: false,
      status: 'ready',
    }
  }

  const safeAlternatives = catalog.filter(
    (exercise) =>
      exercise.id !== programmed.id
      && !excludedExerciseIds.includes(exercise.id)
      && isSafe(exercise, member),
  )
  const nonAvoided = safeAlternatives.filter(
    (exercise) => preferenceFor(preferencesByMember, member.id, exercise.id) !== 'avoid',
  )

  if (programmedSafe && safeAlternatives.length === 0) {
    return {
      exercise: programmed,
      programmed,
      reason: 'This movement is marked avoid, but no other safe exercise is available.',
      swapped: false,
      status: 'ready',
    }
  }

  const candidates = nonAvoided.length > 0 ? nonAvoided : safeAlternatives
  const preferred = candidates.sort((a, b) => {
    const preferenceDelta =
      preferenceRank(preferenceFor(preferencesByMember, member.id, a.id)) -
      preferenceRank(preferenceFor(preferencesByMember, member.id, b.id))
    if (preferenceDelta !== 0) return preferenceDelta
    const patternDelta =
      Number(b.pattern === programmed.pattern) - Number(a.pattern === programmed.pattern)
    if (patternDelta !== 0) return patternDelta
    return a.name.localeCompare(b.name)
  })
  const alternative = preferred[0]
  if (alternative) {
    return {
      exercise: alternative,
      programmed,
      reason: programmedSafe
        ? `Avoided ${programmed.name}; using a safe alternative you have not marked avoid.`
        : substitutionReason(programmed, member, excludedExerciseIds),
      swapped: true,
      status: 'ready',
    }
  }

  return {
    exercise: null,
    programmed,
    reason: `Blocked: no safe, allowed alternative for ${programmed.name} matches ${member.name}'s equipment and joint exclusions. Skip this exercise.`,
    swapped: false,
    status: 'blocked',
  }
}

export function listSafeSwaps(
  programmed: Exercise,
  currentId: string,
  member: Member,
  catalog: readonly Exercise[],
  preferences: Readonly<Record<string, ExercisePreference>> = {},
  includeAvoid = false,
  excludedExerciseIds: readonly string[] = [],
): SwapOption[] {
  const related = new Set([programmed.id, ...programmed.swapIds])
  return catalog
    .filter((exercise) => exercise.id !== currentId && isSafe(exercise, member))
    .filter((exercise) => !excludedExerciseIds.includes(exercise.id))
    .filter((exercise) => exercise.pattern === programmed.pattern || related.has(exercise.id))
    .filter((exercise) => includeAvoid || preferences[exercise.id] !== 'avoid')
    .sort((a, b) => {
      const preferenceDelta =
        preferenceRank(preferences[a.id] ?? 'neutral') -
        preferenceRank(preferences[b.id] ?? 'neutral')
      if (preferenceDelta !== 0) return preferenceDelta
      const patternDelta =
        Number(b.pattern === programmed.pattern) - Number(a.pattern === programmed.pattern)
      if (patternDelta !== 0) return patternDelta
      return a.name.localeCompare(b.name)
    })
    .map((exercise) => ({
      exercise,
        preference: preferences[exercise.id] ?? 'neutral',
      note:
        exercise.pattern === programmed.pattern
          ? `Same ${programmed.pattern} pattern. ${exercise.cue}`
          : `Related substitute. ${exercise.cue}`,
    }))
}

function preferenceRank(preference: ExercisePreference): number {
  if (preference === 'favorite') return 0
  if (preference === 'avoid') return 2
  return 1
}

function substitutionReason(
  programmed: Exercise,
  member: Member,
  excludedExerciseIds: readonly string[],
): string {
  const reasons: string[] = []
  if (excludedExerciseIds.includes(programmed.id)) reasons.push('this movement is explicitly excluded')
  if (!equipmentAllows(member.equipment, programmed.equipment)) {
    reasons.push(`needs equipment beyond ${member.name}'s available setup`)
  }
  const joints = programmed.jointFlags.filter((joint) => member.excludedJoints.includes(joint))
  if (joints.length > 0) reasons.push(`avoids ${joints.join(', ')}`)
  if (reasons.length === 0) return `A safer match than ${programmed.name}.`
  return `Instead of ${programmed.name}: ${reasons.join(' and ')}.`
}

import type { Exercise, ExercisePreference, PreferencesByMember } from '../types/workout.ts'

export function preferenceFor(
  preferences: PreferencesByMember,
  memberId: string,
  exerciseId: string,
): ExercisePreference {
  return preferences[memberId]?.[exerciseId] ?? 'neutral'
}

export function crewPreferenceScore(
  preferences: PreferencesByMember,
  exerciseId: string,
): number {
  let score = 0
  for (const memberPreferences of Object.values(preferences)) {
    const preference = memberPreferences[exerciseId]
    if (preference === 'favorite') score += 1
    if (preference === 'avoid') score -= 1
  }
  return score
}

export function sortByMemberPreference(
  exercises: readonly Exercise[],
  preferences: Readonly<Record<string, ExercisePreference>>,
): Exercise[] {
  const rank: Record<ExercisePreference, number> = {
    favorite: 0,
    neutral: 1,
    avoid: 2,
  }
  return [...exercises].sort((a, b) => {
    const preferenceDelta =
      rank[preferences[a.id] ?? 'neutral'] - rank[preferences[b.id] ?? 'neutral']
    if (preferenceDelta !== 0) return preferenceDelta
    return a.name.localeCompare(b.name)
  })
}

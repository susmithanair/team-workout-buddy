import { describe, expect, it } from 'vitest'
import { exercises } from './catalog.ts'
import { crewPreferenceScore, preferenceFor, sortByMemberPreference } from './preferences.ts'

describe('exercise preferences', () => {
  it('defaults missing preferences to neutral and scores each member preference', () => {
    expect(preferenceFor({}, 'member', 'squat')).toBe('neutral')
    expect(preferenceFor({ member: { squat: 'favorite' } }, 'member', 'squat')).toBe('favorite')
    expect(crewPreferenceScore({
      one: { squat: 'favorite' },
      two: { squat: 'avoid' },
      three: { hinge: 'favorite' },
    }, 'squat')).toBe(0)
  })

  it('sorts favorites first, avoids last, and ties alphabetically without mutating input', () => {
    const input = exercises.slice(0, 3)
    const result = sortByMemberPreference(input, {
      [input[0]!.id]: 'avoid',
      [input[1]!.id]: 'favorite',
    })

    expect(result.map((exercise) => exercise.id)).toEqual([
      input[1]!.id,
      ...[input[0]!, input[2]!].sort((a, b) => a.name.localeCompare(b.name)).map((exercise) => exercise.id),
    ])
    expect(input[0]?.id).toBe(exercises[0]?.id)
  })
})

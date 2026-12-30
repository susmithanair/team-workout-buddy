import { describe, expect, it } from 'vitest'
import { DEMO_TEAM } from '../data/demo.ts'
import { exercises } from './catalog.ts'
import { equipmentAllows, memberForEquipmentLimit, prescribe } from './scaling.ts'
import type { Equipment, Level, Section, TeamSettings } from '../types/workout.ts'

const levels: Level[] = ['beginner', 'intermediate', 'scaled']
const equipment: Equipment[] = ['bodyweight', 'dumbbells', 'full_gym']
const sections: Section[] = ['warmup', 'main', 'finisher']

function member(level: Level, available: Equipment) {
  return { ...DEMO_TEAM.roster[0]!, id: `${level}-${available}`, level, equipment: available }
}

function exercise(pattern: 'conditioning' | 'core' | 'push', required: Equipment) {
  return {
    ...exercises[0]!,
    pattern,
    equipment: required,
    cuesByLevel: { beginner: 'beginner cue', intermediate: 'intermediate cue', scaled: 'scaled cue' },
  }
}

describe('equipment scaling and prescriptions', () => {
  it('allows members to use equipment at or below their available level', () => {
    const rank = { bodyweight: 0, dumbbells: 1, full_gym: 2 }
    for (const available of equipment) {
      for (const required of equipment) {
        expect(equipmentAllows(available, required)).toBe(rank[available] >= rank[required])
      }
    }
  })

  it('keeps a member unchanged when no downgrade is needed and caps higher equipment', () => {
    const fullGymMember = member('intermediate', 'full_gym')
    expect(memberForEquipmentLimit(fullGymMember)).toBe(fullGymMember)
    expect(memberForEquipmentLimit(fullGymMember, 'full_gym')).toBe(fullGymMember)
    expect(memberForEquipmentLimit(fullGymMember, 'dumbbells')).toEqual({
      ...fullGymMember,
      equipment: 'dumbbells',
    })
  })

  it('covers warmup, finisher, and main prescriptions across levels, durations, patterns, and equipment', () => {
    for (const level of levels) {
      for (const durationMinutes of [20, 30, 45, 60] as const) {
        for (const daysPerWeek of [3, 5] as const) {
          for (const focus of ['full_body', 'circuit'] as const) {
            const settings: TeamSettings = { daysPerWeek, durationMinutes, focus }
            for (const pattern of ['conditioning', 'core', 'push'] as const) {
              for (const exerciseEquipment of equipment) {
                for (const memberEquipment of equipment) {
                  const movement = exercise(pattern, exerciseEquipment)
                  const teammate = member(level, memberEquipment)
                  for (const section of sections) {
                    const result = prescribe(movement, teammate, settings, section)
                    expect(result.sets).toBeGreaterThan(0)
                    expect(result.restSeconds).toBeGreaterThan(0)
                    expect(result.cue).toBe(`${level} cue`)
                    expect(result.reps).not.toBe('')
                    expect(result.load).not.toBe('')
                  }
                }
              }
            }
          }
        }
      }
    }
  })
})

import { describe, expect, it } from 'vitest'
import { DEMO_TEAM, isDemoTeam } from './demo.ts'

describe('isDemoTeam', () => {
  it('recognizes the exact demo roster and settings', () => {
    expect(isDemoTeam(DEMO_TEAM)).toBe(true)
  })

  it('rejects differences in team settings and member fields', () => {
    expect(isDemoTeam({ ...DEMO_TEAM, settings: { ...DEMO_TEAM.settings, daysPerWeek: 4 } })).toBe(false)
    expect(isDemoTeam({
      ...DEMO_TEAM,
      roster: DEMO_TEAM.roster.map((member, index) => (
        index === 0 ? { ...member, name: 'Different' } : member
      )),
    })).toBe(false)
    expect(isDemoTeam({
      ...DEMO_TEAM,
      roster: DEMO_TEAM.roster.map((member, index) => (
        index === 0 ? { ...member, excludedJoints: ['knee'] } : member
      )),
    })).toBe(false)
    expect(isDemoTeam({ ...DEMO_TEAM, roster: [] })).toBe(false)
  })
})

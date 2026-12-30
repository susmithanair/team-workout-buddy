import { describe, expect, it } from 'vitest'
import { DEMO_TEAM } from '../data/demo.ts'
import { buildGroupRecap } from './recap.ts'

describe('buildGroupRecap', () => {
  const settings = DEMO_TEAM.settings
  const member = DEMO_TEAM.roster[0]!

  it('includes no-check-in status and trims the final recap', () => {
    const result = buildGroupRecap({
      dateLabel: 'Monday, June 1',
      settings,
      emphasis: 'Steady strength',
      entries: [{ member, lines: ['Goblet squat', 'Push-up'] }],
    })

    expect(result).toContain('Team Workout Buddy — Monday, June 1')
    expect(result).toContain('No check-in yet')
    expect(result).toContain('• Goblet squat')
    expect(result.endsWith('\n')).toBe(false)
  })

  it('includes completed and partial logs with notes only when nonempty', () => {
    const completed = {
      id: 'log-1', date: '2026-06-01', memberId: member.id, memberName: member.name,
      completed: true, rpe: 7, soreness: 2, note: '  Felt strong  ', savedAt: 'now',
    }
    const partial = { ...completed, completed: false, note: '   ' }

    const recap = buildGroupRecap({
      dateLabel: 'Monday',
      settings,
      emphasis: 'Full body',
      entries: [
        { member, lines: [], log: completed },
        { member, lines: [], log: partial },
      ],
    })

    expect(recap).toContain('Done · RPE 7/10 · Soreness 2/5')
    expect(recap).toContain('Partial · RPE 7/10 · Soreness 2/5')
    expect(recap).toContain('Note: Felt strong')
    expect(recap).not.toContain('Note:    ')
  })
})

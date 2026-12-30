import { describe, expect, it } from 'vitest'
import { DEMO_TEAM } from '../data/demo.ts'
import { decodeTeamHash, encodeTeam } from './share.ts'

describe('team sharing', () => {
  it('round-trips Unicode team member names through a URL-safe payload', () => {
    const team = {
      ...DEMO_TEAM,
      roster: DEMO_TEAM.roster.map((member, index) => (
        index === 0 ? { ...member, name: 'Zoë 🏋️' } : member
      )),
    }
    const encoded = encodeTeam(team)

    expect(encoded).toMatch(/^team=[A-Za-z0-9_-]+$/u)
    expect(decodeTeamHash(`#${encoded}`)).toEqual({ ok: true, team })
  })

  it('returns a distinct error for missing, malformed, and invalid payloads', () => {
    expect(decodeTeamHash('#other=value')).toEqual({
      ok: false,
      error: 'That invite link is missing a team payload.',
    })
    expect(decodeTeamHash('#team=%%%')).toEqual({
      ok: false,
      error: 'That invite link could not be read. Your saved team was kept.',
    })
    expect(decodeTeamHash(`#team=${btoa('{}')}`)).toEqual({
      ok: false,
      error: 'That invite link could not be read. Your saved team was kept.',
    })
  })
})

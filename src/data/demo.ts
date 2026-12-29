import type { TeamConfig } from '../types/workout.ts'

export const EMPTY_TEAM: TeamConfig = {
  version: 1,
  roster: [],
  settings: {
    daysPerWeek: 3,
    durationMinutes: 45,
    focus: 'full_body',
  },
}

export const DEMO_TEAM: TeamConfig = {
  version: 1,
  roster: [
    {
      id: 'demo-alex',
      name: 'Alex',
      level: 'beginner',
      equipment: 'bodyweight',
      excludedJoints: ['wrist'],
    },
    {
      id: 'demo-jordan',
      name: 'Jordan',
      level: 'intermediate',
      equipment: 'dumbbells',
      excludedJoints: [],
    },
    {
      id: 'demo-sam',
      name: 'Sam',
      level: 'scaled',
      equipment: 'full_gym',
      excludedJoints: ['knee'],
    },
  ],
  settings: {
    daysPerWeek: 3,
    durationMinutes: 45,
    focus: 'full_body',
  },
}

export function isDemoTeam(team: TeamConfig): boolean {
  return team.version === DEMO_TEAM.version
    && team.settings.daysPerWeek === DEMO_TEAM.settings.daysPerWeek
    && team.settings.durationMinutes === DEMO_TEAM.settings.durationMinutes
    && team.settings.focus === DEMO_TEAM.settings.focus
    && team.roster.length === DEMO_TEAM.roster.length
    && team.roster.every((member, index) => {
      const demoMember = DEMO_TEAM.roster[index]
      return demoMember !== undefined
        && member.id === demoMember.id
        && member.name === demoMember.name
        && member.level === demoMember.level
        && member.equipment === demoMember.equipment
        && member.excludedJoints.length === demoMember.excludedJoints.length
        && member.excludedJoints.every((joint, jointIndex) => joint === demoMember.excludedJoints[jointIndex])
    })
}

export const DEFAULT_PREFS = {
  sound: true,
  vibrate: true,
  autoRest: true,
} as const

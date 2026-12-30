import { describe, expect, it } from 'vitest'
import { exercises } from './catalog.ts'
import {
  assignmentToPlan,
  manualWorkoutPlan,
  removeMemberFromBuddyGroups,
  trainingDaysForGroup,
} from './groups.ts'
import { WEEKDAYS } from '../types/workout.ts'

describe('buddy group helpers', () => {
  it('uses group schedule overrides and validates explicit training days', () => {
    expect(trainingDaysForGroup({ daysPerWeek: 7 }, 3)).toEqual(WEEKDAYS)
    expect(trainingDaysForGroup({ daysPerWeek: 2, trainingDays: ['mon', 'fri'] }, 3))
      .toEqual(['mon', 'fri'])
    expect(trainingDaysForGroup({ trainingDays: ['mon', 'fri'] }, 3)).toBeNull()
    expect(trainingDaysForGroup({ daysPerWeek: 2, trainingDays: ['mon', 'mon'] }, 3)).toBeNull()
  })

  it('removes one member from every group without mutating input', () => {
    const groups = [
      { id: 'one', name: 'One', memberIds: ['a', 'b'] },
      { id: 'two', name: 'Two', memberIds: ['b'] },
    ]

    expect(removeMemberFromBuddyGroups(groups, 'b').map((group) => group.memberIds))
      .toEqual([['a'], []])
    expect(groups[0]?.memberIds).toEqual(['a', 'b'])
  })

  it('builds assigned and manual plans, grouping adjacent patterns and skipping unknown IDs', () => {
    const push = exercises.find((exercise) => exercise.pattern === 'push')!
    const otherPush = exercises.find((exercise) => exercise.pattern === 'push' && exercise.id !== push.id)!
    const pull = exercises.find((exercise) => exercise.pattern === 'pull')!
    const assignment = {
      id: 'assignment-1', groupId: 'group-1', date: 'weekStart' as const, source: 'generated' as const,
      workoutTitle: 'Team strength', exerciseIds: [push.id, otherPush.id, 'missing', pull.id],
    }

    const assigned = assignmentToPlan(assignment, exercises, '2026-06-01')
    expect(assigned.date).toBe('2026-06-01')
    expect(assigned.mainBlocks).toHaveLength(2)
    expect(assigned.mainBlocks[0]?.items).toHaveLength(2)
    expect(assigned.source).toBeUndefined()
    expect(assignmentToPlan({ ...assignment, date: '2026-06-02' }, exercises).date).toBe('2026-06-02')
    expect(assignmentToPlan({ ...assignment, exerciseIds: ['missing'] }, exercises).mainBlocks).toEqual([])

    const manual = manualWorkoutPlan('2026-06-03', 'Solo session', [push.id], exercises)
    expect(manual.source).toBe('manual')
    expect(manual.emphasis).toBe('Solo session')
  })
})

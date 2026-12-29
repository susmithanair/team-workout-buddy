import { PATTERN_LABEL } from '../lib/labels.ts'
import { WEEKDAYS } from '../types/workout.ts'
import type { BuddyGroup, Exercise, GroupAssignment, PlannedSlot, SessionPlan, Weekday } from '../types/workout.ts'

export function trainingDaysForGroup(
  group: Pick<BuddyGroup, 'daysPerWeek' | 'trainingDays'>,
  teamDaysPerWeek: number,
): Weekday[] | null {
  const daysPerWeek = group.daysPerWeek ?? teamDaysPerWeek
  if (daysPerWeek === 7) return [...WEEKDAYS]
  const days = group.trainingDays
  if (!days || days.length !== daysPerWeek || new Set(days).size !== days.length) return null
  return days
}

export function removeMemberFromBuddyGroups(
  groups: readonly BuddyGroup[],
  memberId: string,
): BuddyGroup[] {
  return groups.map((group) => ({
    ...group,
    memberIds: group.memberIds.filter((id) => id !== memberId),
  }))
}

export function assignmentToPlan(
  assignment: GroupAssignment,
  catalog: readonly Exercise[],
  displayDate = assignment.date === 'weekStart' ? '' : assignment.date,
): SessionPlan {
  return planFromExerciseIds(
    displayDate || assignment.date,
    assignment.workoutTitle,
    assignment.exerciseIds,
    catalog,
    `assignment:${assignment.id}`,
  )
}

export function manualWorkoutPlan(
  date: string,
  title: string,
  exerciseIds: readonly string[],
  catalog: readonly Exercise[],
): SessionPlan {
  return planFromExerciseIds(date, title, exerciseIds, catalog, `manual:${date}`, 'manual')
}

function planFromExerciseIds(
  date: string,
  title: string,
  exerciseIds: readonly string[],
  catalog: readonly Exercise[],
  slotPrefix: string,
  source?: SessionPlan['source'],
): SessionPlan {
  const blocks: SessionPlan['mainBlocks'] = []
  for (const [index, exerciseId] of exerciseIds.entries()) {
    const exercise = catalog.find((candidate) => candidate.id === exerciseId)
    if (!exercise) continue
    const title = PATTERN_LABEL[exercise.pattern]
    const slot: PlannedSlot = {
      slotId: `${slotPrefix}:${index}`,
      section: 'main',
      blockTitle: title,
      exerciseId: exercise.id,
    }
    const last = blocks[blocks.length - 1]
    if (last?.title === title) {
      last.items.push(slot)
    } else {
      blocks.push({ id: `${slotPrefix}-block-${blocks.length}`, title, items: [slot] })
    }
  }
  return {
    date,
    emphasis: title,
    warmup: [],
    mainBlocks: blocks,
    finisher: [],
    ...(source ? { source } : {}),
  }
}

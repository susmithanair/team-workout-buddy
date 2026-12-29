import { PATTERN_LABEL } from '../lib/labels.ts'
import type { BuddyGroup, Exercise, GroupAssignment, PlannedSlot, SessionPlan } from '../types/workout.ts'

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
  const blocks: SessionPlan['mainBlocks'] = []
  for (const [index, exerciseId] of assignment.exerciseIds.entries()) {
    const exercise = catalog.find((candidate) => candidate.id === exerciseId)
    if (!exercise) continue
    const title = PATTERN_LABEL[exercise.pattern]
    const slot: PlannedSlot = {
      slotId: `assignment:${assignment.id}:${index}`,
      section: 'main',
      blockTitle: title,
      exerciseId: exercise.id,
    }
    const last = blocks[blocks.length - 1]
    if (last?.title === title) {
      last.items.push(slot)
    } else {
      blocks.push({ id: `assignment-block-${blocks.length}`, title, items: [slot] })
    }
  }
  return {
    date: displayDate || assignment.date,
    emphasis: assignment.workoutTitle,
    warmup: [],
    mainBlocks: blocks,
    finisher: [],
  }
}

import type {
  Exercise,
  Equipment,
  Level,
  Member,
  Pattern,
  Prescription,
  Section,
  TeamSettings,
} from '../types/workout.ts'

const EQUIPMENT_RANK = {
  bodyweight: 0,
  dumbbells: 1,
  full_gym: 2,
} as const

export function equipmentAllows(memberEquipment: Member['equipment'], exerciseEquipment: Exercise['equipment']): boolean {
  return EQUIPMENT_RANK[memberEquipment] >= EQUIPMENT_RANK[exerciseEquipment]
}

export function memberForEquipmentLimit(member: Member, equipmentLimit?: Equipment): Member {
  if (!equipmentLimit || EQUIPMENT_RANK[member.equipment] <= EQUIPMENT_RANK[equipmentLimit]) return member
  return { ...member, equipment: equipmentLimit }
}

export function prescribe(
  exercise: Exercise,
  member: Member,
  settings: TeamSettings,
  section: Section,
): Prescription {
  return {
    sets: setCount(member.level, settings, section),
    reps: repText(exercise.pattern, member.level, section),
    load: loadText(exercise, member),
    restSeconds: restSeconds(member.level, settings, section),
    cue: exercise.cuesByLevel[member.level],
  }
}

function setCount(level: Level, settings: TeamSettings, section: Section): number {
  if (section === 'warmup') return 1
  if (section === 'finisher') return level === 'beginner' ? 1 : 2
  const table: Record<TeamSettings['durationMinutes'], Record<Level, number>> = {
    20: { beginner: 2, intermediate: 2, scaled: 2 },
    30: { beginner: 2, intermediate: 3, scaled: 3 },
    45: { beginner: 3, intermediate: 3, scaled: 4 },
    60: { beginner: 3, intermediate: 4, scaled: 4 },
  }
  let sets = table[settings.durationMinutes][level]
  if (settings.daysPerWeek >= 5 && sets > 2) sets -= 1
  return sets
}

function repText(pattern: Pattern, level: Level, section: Section): string {
  if (section === 'warmup') {
    return pattern === 'conditioning' ? '30 sec easy' : '5 easy reps'
  }
  if (section === 'finisher' || pattern === 'conditioning') {
    if (level === 'beginner') return '20 sec'
    if (level === 'intermediate') return '30 sec'
    return '40 sec'
  }
  if (pattern === 'core') {
    if (level === 'beginner') return '8-10'
    if (level === 'intermediate') return '10-15'
    return '12-20'
  }
  if (level === 'beginner') return '8-12'
  if (level === 'intermediate') return '6-10'
  return '5-8'
}

function loadText(exercise: Exercise, member: Member): string {
  const usingBodyweight =
    exercise.equipment === 'bodyweight' || member.equipment === 'bodyweight'
  if (usingBodyweight) {
    if (member.level === 'beginner') return 'Bodyweight, leave about 3 reps in reserve'
    if (member.level === 'intermediate') return 'Bodyweight, leave about 2 reps in reserve'
    return 'Bodyweight or a slower tempo, leave about 1 rep in reserve'
  }
  if (member.equipment === 'dumbbells' || exercise.equipment === 'dumbbells') {
    if (member.level === 'beginner') return 'Light dumbbells you can pause and control'
    if (member.level === 'intermediate') return 'Moderate dumbbells, last reps should feel honest'
    return 'Challenging dumbbells, stop before form breaks'
  }
  if (member.level === 'beginner') return 'Empty bar or the lightest stack, crisp reps'
  if (member.level === 'intermediate') return 'A load you could still add a rep or two to'
  return 'Working load, leave 1-2 reps in reserve'
}

function restSeconds(level: Level, settings: TeamSettings, section: Section): number {
  if (section === 'warmup') return 20
  if (section === 'finisher') return 30
  let rest = level === 'beginner' ? 60 : level === 'intermediate' ? 75 : 90
  if (settings.focus === 'circuit') rest -= 20
  if (settings.durationMinutes <= 20) rest = Math.min(rest, 45)
  return Math.max(25, rest)
}

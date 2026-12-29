import { EQUIPMENT_LABEL, FOCUS_LABEL, LEVEL_LABEL } from '../lib/labels.ts'
import type { Member, SessionLog, TeamSettings } from '../types/workout.ts'

export interface RecapEntry {
  member: Member
  lines: string[]
  log?: SessionLog | null
}

export function buildGroupRecap(input: {
  dateLabel: string
  settings: TeamSettings
  emphasis: string
  entries: RecapEntry[]
}): string {
  const header = [
    `Team Workout Buddy — ${input.dateLabel}`,
    `${FOCUS_LABEL[input.settings.focus]} · ${input.emphasis} · ${input.settings.durationMinutes} min · ${input.settings.daysPerWeek} days/week`,
    '',
  ]
  const body = input.entries.flatMap((entry) => {
    const who = `${entry.member.name} (${LEVEL_LABEL[entry.member.level]}, ${EQUIPMENT_LABEL[entry.member.equipment]})`
    const status = entry.log
      ? `${entry.log.completed ? 'Done' : 'Partial'} · RPE ${entry.log.rpe}/10 · Soreness ${entry.log.soreness}/5`
      : 'No check-in yet'
    const moves = entry.lines.map((line) => `• ${line}`)
    const note = entry.log?.note.trim() ? [`Note: ${entry.log.note.trim()}`] : []
    return [who, status, ...moves, ...note, '']
  })
  return [...header, ...body].join('\n').trim()
}

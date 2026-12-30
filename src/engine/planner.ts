import { PATTERN_LABEL } from '../lib/labels.ts'
import { crewPreferenceScore } from './preferences.ts'
import { WEEKDAYS } from '../types/workout.ts'
import type {
  Exercise,
  Pattern,
  PlannedSlot,
  PreferencesByMember,
  SessionPlan,
  TeamSettings,
  Weekday,
  WeekdayFocusRule,
} from '../types/workout.ts'

const EPOCH = '2026-01-01'
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u
type ExercisePools = Record<Pattern, Exercise[]>

function indexCatalog(catalog: readonly Exercise[]): ExercisePools {
  const pools: ExercisePools = {
    push: [],
    pull: [],
    hinge: [],
    squat: [],
    lunge: [],
    core: [],
    conditioning: [],
  }
  for (const exercise of catalog) pools[exercise.pattern].push(exercise)
  return pools
}

export function addDays(iso: string, delta: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1))
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

export function weekStartMonday(iso: string): string {
  return addDays(iso, -WEEKDAYS.indexOf(weekdayForDate(iso)))
}

export function weekdayForDate(iso: string): Weekday {
  const [year, month, day] = iso.split('-').map(Number)
  const weekday = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).getUTCDay()
  return (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const)[weekday] ?? 'mon'
}

export function weekdayFocusForDate(settings: TeamSettings, date: string): WeekdayFocusRule {
  return settings.weekdayFocus?.[weekdayForDate(date)] ?? 'auto'
}

export function dayOfYear(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number)
  const start = Date.UTC(year ?? 1970, 0, 1)
  const current = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)
  return Math.floor((current - start) / 86_400_000)
}

export function emphasisFor(
  settings: TeamSettings,
  date: string,
  weekdayFocus = weekdayFocusForDate(settings, date),
): string {
  switch (weekdayFocus) {
    case 'full_body': return 'Full body'
    case 'upper': return 'Upper body'
    case 'lower': return 'Lower body'
    case 'push': return 'Push day'
    case 'pull': return 'Pull day'
    case 'conditioning': return 'Conditioning'
    case 'rest': return 'Rest day'
    case 'manual': return 'Manual workout'
    case 'auto': break
  }
  const day = dayOfYear(date)
  switch (settings.focus) {
    case 'full_body':
      return day % 2 === 0 ? 'Squat emphasis' : 'Hinge emphasis'
    case 'upper_lower':
      return day % 2 === 0 ? 'Upper body' : 'Lower body'
    case 'push_pull_legs':
      return ['Push day', 'Pull day', 'Leg day'][day % 3] ?? 'Push day'
    case 'circuit':
      return 'Mixed circuit'
  }
}

export function compileSession(
  catalog: readonly Exercise[],
  settings: TeamSettings,
  date: string,
  variation = 0,
  previousVariations: Readonly<Record<string, number>> = {},
  preferencesByMember: PreferencesByMember = {},
  options: {
    recentExerciseIds?: readonly string[]
    plansByDate?: Readonly<Record<string, SessionPlan>>
  } = {},
): SessionPlan {
  if (!DATE_PATTERN.test(date)) {
    throw new Error('Date must be YYYY-MM-DD.')
  }
  if (!Number.isInteger(variation) || variation < 0) {
    throw new Error('Plan variation must be a non-negative integer.')
  }
  if (catalog.length === 0) {
    throw new Error('Exercise catalog is empty.')
  }

  const start = date < EPOCH ? addDays(date, -21) : EPOCH
  let cursor = start
  const history: { ids: string[]; muscles: Set<string> }[] = []
  const exercisePools = indexCatalog(catalog)
  const exercisesById = new Map(catalog.map((exercise) => [exercise.id, exercise]))
  const preferenceScores = Object.fromEntries(
    catalog.map((exercise) => [
      exercise.id,
      crewPreferenceScore(preferencesByMember, exercise.id),
    ]),
  )
  let plan: SessionPlan | null = null
  let guard = 0

  while (cursor <= date && guard < 4000) {
    const recentIds = new Set(history.slice(-settings.daysPerWeek).flatMap((entry) => entry.ids))
    if (cursor === date) {
      for (const id of options.recentExerciseIds ?? []) recentIds.add(id)
    }
    const blocked = history.length > 0
      ? new Set(history[history.length - 1]?.muscles)
      : new Set<string>()
    const dayVariation = cursor === date ? variation : (previousVariations[cursor] ?? 0)
    if (!Number.isInteger(dayVariation) || dayVariation < 0) {
      throw new Error('Plan variations must be non-negative integers.')
    }
    const preservedPlan = cursor === date ? undefined : options.plansByDate?.[cursor]
    plan = preservedPlan ?? assemblePlan(
        catalog,
        exercisePools,
        settings,
        cursor,
        blocked,
        recentIds,
        dayVariation,
        preferenceScores,
      )
    history.push({ ids: slotIds(plan), muscles: mainPrimariesFromIndex(plan, exercisesById) })
    cursor = addDays(cursor, 1)
    guard += 1
  }

  if (!plan) throw new Error('Unable to build a session.')
  return plan
}

export function primaryMuscles(plan: SessionPlan, catalog: readonly Exercise[]): string[] {
  return [...mainPrimaries(plan, catalog)]
}

export function exercisesForMuscles(
  catalog: readonly Exercise[],
  muscles: readonly string[],
): Exercise[] {
  const selected = new Set(muscles)
  return selected.size === 0
    ? []
    : catalog.filter((exercise) => exercise.muscles.some((muscle) => selected.has(muscle)))
}

export function canChangeDayMuscleFocus(
  plan: SessionPlan,
  isGroupMode: boolean,
  hasGroupAssignment: boolean,
): boolean {
  return !isGroupMode && !hasGroupAssignment && allSlots(plan).length > 0
}

export function canApplyMuscleFocus(
  selectedMuscles: readonly string[],
  catalog: readonly Exercise[],
): boolean {
  return selectedMuscles.length > 0 && selectedMuscles.every((muscle) =>
    catalog.some((exercise) => exercise.muscles.includes(muscle)),
  )
}

export function focusPlanOnMuscles(
  plan: SessionPlan,
  selectedMuscles: readonly string[],
  catalog: readonly Exercise[],
  availableCatalog: readonly Exercise[] = catalog,
): SessionPlan {
  const muscles = [...new Set(selectedMuscles.map((muscle) => muscle.trim()).filter(Boolean))]
  if (muscles.length === 0) throw new Error('Select at least one muscle group.')
  const available = exercisesForMuscles(availableCatalog, muscles)
  const unavailable = muscles.filter((muscle) =>
    !available.some((exercise) => exercise.muscles.includes(muscle)),
  )
  if (unavailable.length > 0) {
    throw new Error(`No available exercises for: ${unavailable.join(', ')}.`)
  }

  const slots = allSlots(plan)
  if (slots.length === 0) throw new Error('Cannot change the focus of an empty day.')
  const usedIds = new Set<string>()
  const replacements = new Map<string, Exercise>()
  for (const [index, slot] of slots.entries()) {
    const muscle = muscles[index % muscles.length]
    if (!muscle) continue
    const muscleOptions = available.filter((exercise) => exercise.muscles.includes(muscle))
    const planned = catalog.find((exercise) => exercise.id === slot.exerciseId)
    const samePattern = muscleOptions.filter((exercise) => exercise.pattern === planned?.pattern)
    const options = samePattern.length > 0 ? samePattern : muscleOptions
    const replacement = options.find((exercise) => !usedIds.has(exercise.id))
      ?? options[index % options.length]
    if (!replacement) throw new Error(`No available exercises for ${muscle}.`)
    usedIds.add(replacement.id)
    replacements.set(slot.slotId, replacement)
  }

  const replaceSlots = (items: readonly PlannedSlot[], blockTitle: string) =>
    items.map((slot) => ({
      ...slot,
      blockTitle,
      exerciseId: replacements.get(slot.slotId)?.id ?? slot.exerciseId,
    }))
  const mainItems = plan.mainBlocks.flatMap((block) => replaceSlots(block.items, 'Muscle focus'))

  return {
    ...plan,
    emphasis: `Muscle focus: ${muscles.join(', ')}`,
    focusMuscles: muscles,
    warmup: replaceSlots(plan.warmup, 'Warm-up'),
    mainBlocks: mainItems.length > 0
      ? [{ id: `muscle-focus-${plan.date}`, title: 'Muscle focus', items: mainItems }]
      : [],
    finisher: replaceSlots(plan.finisher, 'Finisher'),
  }
}

export function allSlots(plan: SessionPlan): PlannedSlot[] {
  return [
    ...plan.warmup,
    ...plan.mainBlocks.flatMap((block) => block.items),
    ...plan.finisher,
  ]
}

function patternsFor(settings: TeamSettings, date: string, weekdayFocus: WeekdayFocusRule): Pattern[] {
  const day = dayOfYear(date)
  switch (weekdayFocus) {
    case 'full_body':
      return day % 2 === 0
        ? ['squat', 'push', 'pull', 'core']
        : ['hinge', 'lunge', 'push', 'pull', 'core']
    case 'upper':
      return ['push', 'pull', 'push', 'core']
    case 'lower':
      return ['squat', 'hinge', 'lunge', 'core']
    case 'push':
      return ['push', 'push', 'core']
    case 'pull':
      return ['pull', 'pull', 'core']
    case 'conditioning':
      return ['conditioning', 'conditioning', 'core']
    case 'manual':
      return []
    case 'rest':
    case 'auto':
      break
  }
  switch (settings.focus) {
    case 'full_body':
      return day % 2 === 0
        ? ['squat', 'push', 'pull', 'core']
        : ['hinge', 'lunge', 'push', 'pull', 'core']
    case 'upper_lower':
      return day % 2 === 0 ? ['push', 'pull', 'push', 'core'] : ['squat', 'hinge', 'lunge', 'core']
    case 'push_pull_legs': {
      const cycle: Pattern[][] = [
        ['push', 'push', 'core'],
        ['pull', 'pull', 'core'],
        ['squat', 'hinge', 'lunge', 'core'],
      ]
      return cycle[day % 3] ?? ['push', 'push', 'core']
    }
    case 'circuit':
      return day % 2 === 0
        ? ['squat', 'push', 'pull', 'core', 'conditioning']
        : ['hinge', 'lunge', 'push', 'pull', 'conditioning']
  }
}

function volume(duration: TeamSettings['durationMinutes']): {
  warmup: number
  main: number
  finisher: number
} {
  switch (duration) {
    case 20:
      return { warmup: 2, main: 3, finisher: 1 }
    case 30:
      return { warmup: 2, main: 4, finisher: 1 }
    case 45:
      return { warmup: 3, main: 5, finisher: 1 }
    case 60:
      return { warmup: 3, main: 6, finisher: 2 }
  }
}

function expandPatterns(patterns: readonly Pattern[], count: number): Pattern[] {
  const expanded: Pattern[] = []
  for (let index = 0; expanded.length < count; index += 1) {
    const pattern = patterns[index % patterns.length]
    if (!pattern) break
    expanded.push(pattern)
  }
  return expanded
}

function mixPrefix(prefix: string): number {
  let hash = 2_166_136_261
  for (let index = 0; index < prefix.length; index += 1) {
    hash ^= prefix.charCodeAt(index)
    hash = Math.imul(hash, 16_777_619)
  }
  return hash
}

function mixCandidate(prefixHash: number, id: string, suffix: string): number {
  let hash = prefixHash
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index)
    hash = Math.imul(hash, 16_777_619)
  }
  for (let index = 0; index < suffix.length; index += 1) {
    hash ^= suffix.charCodeAt(index)
    hash = Math.imul(hash, 16_777_619)
  }
  return hash >>> 0
}

function pick(args: {
  catalog: readonly Exercise[]
  exercisePools: ExercisePools
  pattern: Pattern
  date: string
  slotKey: string
  used: Set<string>
  blockedMuscles: Set<string>
  recentIds: Set<string>
  variation: number
  preferenceScores: Readonly<Record<string, number>>
  preferLowJoints?: boolean
}): Exercise {
  const pool = args.exercisePools[args.pattern]
  const source = pool.length > 0 ? pool : args.catalog
  const tieBreakPrefix = mixPrefix(`${args.date}|${args.slotKey}|`)
  const tieBreakSuffix = args.variation === 0 ? '' : `|${args.variation}`
  const score = (exercise: Exercise) => {
    let value = 0
    if (args.used.has(exercise.id)) value += 200
    if (args.recentIds.has(exercise.id)) value += 30
    const primary = exercise.muscles[0] ?? ''
    if (args.blockedMuscles.has(primary)) value += 50
    for (const muscle of exercise.muscles) {
      if (args.blockedMuscles.has(muscle)) value += 8
    }
    if (args.preferLowJoints) value += exercise.jointFlags.length * 6
    value -= (args.preferenceScores[exercise.id] ?? 0) * 15
    return value
  }

  let best = source[0]
  if (!best) throw new Error('Exercise catalog is empty.')
  let bestScore = score(best)
  for (let index = 1; index < source.length; index += 1) {
    const candidate = source[index]
    if (!candidate) continue
    const candidateScore = score(candidate)
    if (candidateScore < bestScore) {
      best = candidate
      bestScore = candidateScore
      continue
    }
    if (candidateScore === bestScore) {
      const bestMix = mixCandidate(tieBreakPrefix, best.id, tieBreakSuffix)
      const candidateMix = mixCandidate(tieBreakPrefix, candidate.id, tieBreakSuffix)
      if (candidateMix < bestMix) best = candidate
    }
  }
  args.used.add(best.id)
  return best
}

function selectDay(
  catalog: readonly Exercise[],
  exercisePools: ExercisePools,
  settings: TeamSettings,
  date: string,
  blockedMuscles: Set<string>,
  recentIds: Set<string>,
  variation: number,
  preferenceScores: Readonly<Record<string, number>>,
  weekdayFocus: WeekdayFocusRule,
): { warmup: Exercise[]; main: Exercise[]; finisher: Exercise[] } {
  const counts = volume(settings.durationMinutes)
  const used = new Set<string>()
  const main = expandPatterns(patternsFor(settings, date, weekdayFocus), counts.main).map((pattern, index) =>
    pick({
      catalog,
      exercisePools,
      pattern,
      date,
      slotKey: `main:${index}:${pattern}`,
      used,
      blockedMuscles,
      recentIds,
      variation,
      preferenceScores,
    }),
  )
  const warmup = expandPatterns(['conditioning', 'hinge', 'core', 'squat'], counts.warmup).map(
    (pattern, index) =>
      pick({
        catalog,
        exercisePools,
        pattern,
        date,
        slotKey: `warmup:${index}:${pattern}`,
        used,
        blockedMuscles,
        recentIds,
        variation,
        preferenceScores,
        preferLowJoints: true,
      }),
  )
  const finisher = Array.from({ length: counts.finisher }, (_, index) =>
    pick({
      catalog,
      exercisePools,
      pattern: 'conditioning',
      date,
      slotKey: `finisher:${index}`,
      used,
      blockedMuscles,
      recentIds,
      variation,
      preferenceScores,
    }),
  )
  return { warmup, main, finisher }
}

function toSlots(
  section: PlannedSlot['section'],
  items: readonly Exercise[],
  blockTitle: string,
): PlannedSlot[] {
  return items.map((exercise, index) => ({
    slotId: `${section}:${index}`,
    section,
    blockTitle,
    exerciseId: exercise.id,
  }))
}

function assemblePlan(
  catalog: readonly Exercise[],
  exercisePools: ExercisePools,
  settings: TeamSettings,
  date: string,
  blockedMuscles: Set<string>,
  recentIds: Set<string>,
  variation: number,
  preferenceScores: Readonly<Record<string, number>>,
): SessionPlan {
  const weekdayFocus = weekdayFocusForDate(settings, date)
  if (weekdayFocus === 'rest' || weekdayFocus === 'manual') {
    return {
      date,
      emphasis: emphasisFor(settings, date, weekdayFocus),
      warmup: [],
      mainBlocks: [],
      finisher: [],
    }
  }
  const selected = selectDay(
    catalog,
    exercisePools,
    settings,
    date,
    blockedMuscles,
    recentIds,
    variation,
    preferenceScores,
    weekdayFocus,
  )
  const blocks: SessionPlan['mainBlocks'] = []
  for (const [index, exercise] of selected.main.entries()) {
    const title = PATTERN_LABEL[exercise.pattern]
    const slot: PlannedSlot = {
      slotId: `main:${index}`,
      section: 'main',
      blockTitle: title,
      exerciseId: exercise.id,
    }
    const last = blocks[blocks.length - 1]
    if (!last || last.title !== title) {
      blocks.push({ id: `block-${blocks.length}`, title, items: [slot] })
    } else {
      last.items.push(slot)
    }
  }

  return {
    date,
    emphasis: emphasisFor(settings, date, weekdayFocus),
    warmup: toSlots('warmup', selected.warmup, 'Warm-up'),
    mainBlocks: blocks,
    finisher: toSlots('finisher', selected.finisher, 'Finisher'),
  }
}

function slotIds(plan: SessionPlan): string[] {
  return allSlots(plan).map((slot) => slot.exerciseId)
}

function mainPrimaries(plan: SessionPlan, catalog: readonly Exercise[]): Set<string> {
  return mainPrimariesFromIndex(plan, new Map(catalog.map((exercise) => [exercise.id, exercise])))
}

function mainPrimariesFromIndex(
  plan: SessionPlan,
  exercisesById: ReadonlyMap<string, Exercise>,
): Set<string> {
  const muscles = new Set<string>()
  for (const block of plan.mainBlocks) {
    for (const item of block.items) {
      const primary = exercisesById.get(item.exerciseId)?.muscles[0]
      if (primary) muscles.add(primary)
    }
  }
  return muscles
}

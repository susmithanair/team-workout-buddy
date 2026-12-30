import { describe, expect, it } from 'vitest'
import { DEMO_TEAM, EMPTY_TEAM, isDemoTeam } from '../data/demo.ts'
import { decodeTeamHash, encodeTeam } from '../lib/share.ts'
import { exercises } from './catalog.ts'
import {
  addDays,
  allSlots,
  canApplyMuscleFocus,
  canChangeDayMuscleFocus,
  compileSession,
  emphasisFor,
  exercisesForMuscles,
  focusPlanOnMuscles,
  primaryMuscles,
  weekStartMonday,
} from './planner.ts'
import { buildGroupRecap } from './recap.ts'
import { assignmentToPlan, manualWorkoutPlan, removeMemberFromBuddyGroups, trainingDaysForGroup } from './groups.ts'
import { recommendDayPlan, recommendWeekPlan } from './recommender.ts'
import { mergeCatalog } from './library.ts'
import { crewPreferenceScore, sortByMemberPreference } from './preferences.ts'
import { isSafe, listSafeSwaps, resolveExercise } from './resolve.ts'
import { memberForEquipmentLimit, prescribe } from './scaling.ts'
import {
  buddyGroupsSchema,
  teamBackupSchema,
  teamConfigSchema,
  pinnedPlanStoreSchema,
  youtubeUrlSchema,
  type CustomExercise,
  type Focus,
  type SessionPlan,
  type TeamSettings,
} from '../types/workout.ts'

const focuses: Focus[] = ['full_body', 'upper_lower', 'push_pull_legs', 'circuit']

describe('date navigation', () => {
  it('moves backward across month and year boundaries', () => {
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('2026-12-28', -1)).toBe('2026-12-27')
  })

  it('keeps the selected date within its Monday-to-Sunday week', () => {
    expect(weekStartMonday('2026-12-30')).toBe('2026-12-28')
    expect(weekStartMonday('2027-01-03')).toBe('2026-12-28')
  })
})

describe('compileSession', () => {
  it('is deterministic for the same date and settings', () => {
    const settings = DEMO_TEAM.settings
    const first = compileSession(exercises, settings, '2026-06-15')
    const second = compileSession(exercises, settings, '2026-06-15')
    expect(second).toEqual(first)
  })

  it('keeps default plans unchanged and supports deterministic per-day variations', () => {
    const settings = DEMO_TEAM.settings
    const date = '2026-06-15'
    const baseline = compileSession(exercises, settings, date)
    expect(compileSession(exercises, settings, date, 0)).toEqual(baseline)
    expect(compileSession(exercises, settings, date, 1)).toEqual(
      compileSession(exercises, settings, date, 1),
    )
    const variations = Array.from({ length: 8 }, (_, index) =>
      allSlots(compileSession(exercises, settings, date, index + 1)).map((slot) => slot.exerciseId).join('|'),
    )
    expect(new Set(variations).size).toBeGreaterThan(1)

    const variation = 1
    const overriddenToday = compileSession(exercises, settings, date, variation)
    const nextDay = compileSession(exercises, settings, addDays(date, 1), 0, { [date]: variation })
    const nextMuscles = new Set(primaryMuscles(nextDay, exercises))
    expect(primaryMuscles(overriddenToday, exercises).filter((muscle) => nextMuscles.has(muscle))).toEqual([])
  })

  it('builds a shorter main session for 20 minutes than for 60', () => {
    const base: TeamSettings = { daysPerWeek: 3, durationMinutes: 20, focus: 'full_body' }
    const shortPlan = compileSession(exercises, base, '2026-06-15')
    const longPlan = compileSession(
      exercises,
      { ...base, durationMinutes: 60 },
      '2026-06-15',
    )
    const shortMain = shortPlan.mainBlocks.flatMap((block) => block.items)
    const longMain = longPlan.mainBlocks.flatMap((block) => block.items)
    expect(shortMain).toHaveLength(3)
    expect(longMain).toHaveLength(6)
    expect(shortPlan.warmup).toHaveLength(2)
    expect(longPlan.finisher).toHaveLength(2)
  })

  it('rotates push, pull, and leg days', () => {
    const settings: TeamSettings = { daysPerWeek: 3, durationMinutes: 30, focus: 'push_pull_legs' }
    const labels = [0, 1, 2].map((offset) =>
      emphasisFor(settings, addDays('2026-01-01', offset)),
    )
    expect(new Set(labels).size).toBe(3)
  })

  it('avoids repeating heavy main-muscle groups on consecutive days', () => {
    for (const focus of focuses) {
      for (const durationMinutes of [30, 45, 60] as const) {
        const settings: TeamSettings = { daysPerWeek: 4, durationMinutes, focus }
        const plansByDate: Record<string, SessionPlan> = {}
        let previousPlan: SessionPlan | undefined
        for (let offset = 0; offset < 8; offset += 1) {
          const date = addDays('2026-06-01', offset)
          const today = compileSession(exercises, settings, date, 0, {}, {}, { plansByDate })
          plansByDate[date] = today
          if (previousPlan) {
            const previousMuscles = new Set(primaryMuscles(previousPlan, exercises))
            const overlap = primaryMuscles(today, exercises).filter((muscle) =>
              previousMuscles.has(muscle),
            )
            expect(overlap, `${focus} ${durationMinutes} ${date}`).toEqual([])
          }
          previousPlan = today
        }
      }
    }
  }, 20_000)

  it('steps across month boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
  })
})

describe('recommendations', () => {
  it('limits generated exercises to the equipment available on that weekday', () => {
    const recommendation = recommendDayPlan({
      catalog: exercises,
      settings: DEMO_TEAM.settings,
      date: '2026-12-28',
      weekdayEquipment: { mon: 'bodyweight' },
      members: DEMO_TEAM.roster,
    })

    expect(allSlots(recommendation.plan).every((slot) => (
      exercises.find((exercise) => exercise.id === slot.exerciseId)?.equipment === 'bodyweight'
    ))).toBe(true)
  })

  it('honors weekday focus overrides, including rest days', () => {
    const settings: TeamSettings = {
      ...DEMO_TEAM.settings,
      weekdayFocus: { mon: 'rest', tue: 'lower' },
    }
    const rest = recommendDayPlan({ catalog: exercises, settings, date: '2026-12-28' })
    const lower = recommendDayPlan({ catalog: exercises, settings, date: '2026-12-29' })
    const lowerPatterns = new Set(['squat', 'hinge', 'lunge', 'core'])

    expect(rest.plan.emphasis).toBe('Rest day')
    expect(allSlots(rest.plan)).toHaveLength(0)
    expect(lower.plan.emphasis).toBe('Lower body')
    expect(allSlots(lower.plan).filter((slot) => slot.section === 'main').every((slot) => {
      const exercise = exercises.find((candidate) => candidate.id === slot.exerciseId)
      return exercise && lowerPatterns.has(exercise.pattern)
    })).toBe(true)
  })

  it('leaves manual weekdays empty and skips their automatic recommendation', () => {
    const settings: TeamSettings = {
      ...DEMO_TEAM.settings,
      weekdayFocus: { mon: 'manual' },
    }
    const recommendation = recommendDayPlan({
      catalog: exercises,
      settings,
      date: '2026-12-28',
    })
    const week = recommendWeekPlan({
      catalog: exercises,
      settings,
      anchorDate: '2026-12-28',
    })

    expect(recommendation.plan.emphasis).toBe('Manual workout')
    expect(allSlots(recommendation.plan)).toHaveLength(0)
    expect(recommendation.conflicts).toEqual([])
    expect(week.days[0]?.plan.emphasis).toBe('Manual workout')
  })

  it('regenerates a day without reusing its current exercises when alternatives exist', () => {
    const input = {
      catalog: exercises,
      settings: DEMO_TEAM.settings,
      date: '2026-12-29',
    }
    const current = recommendDayPlan(input)
    const currentIds = allSlots(current.plan).map((slot) => slot.exerciseId)
    const regenerated = recommendDayPlan({
      ...input,
      variation: 1,
      excludedExerciseIds: currentIds,
      plansByDate: { [input.date]: current.plan },
    })

    expect(allSlots(regenerated.plan)).not.toHaveLength(0)
    expect(allSlots(regenerated.plan).some((slot) => currentIds.includes(slot.exerciseId))).toBe(false)
  })

  it('returns deterministic recommendations for identical inputs', () => {
    const input = {
      catalog: exercises,
      settings: DEMO_TEAM.settings,
      date: '2026-12-28',
      preferencesByMember: {
        'demo-alex': { 'push-up': 'favorite' as const },
      },
    }

    expect(recommendDayPlan(input)).toEqual(recommendDayPlan(input))
    expect(recommendWeekPlan({
      catalog: exercises,
      settings: DEMO_TEAM.settings,
      anchorDate: '2026-12-28',
    })).toEqual(recommendWeekPlan({
      catalog: exercises,
      settings: DEMO_TEAM.settings,
      anchorDate: '2026-12-28',
    }))
  })

  it('omits explicitly excluded movements from recommendations', () => {
    const excludedExercise = exercises[0]
    if (!excludedExercise) throw new Error('missing exercise')
    const result = recommendDayPlan({
      catalog: exercises,
      settings: {
        ...DEMO_TEAM.settings,
        excludedExerciseIds: [excludedExercise.id],
      },
      date: '2026-12-28',
    })

    expect(allSlots(result.plan).some((slot) => slot.exerciseId === excludedExercise.id)).toBe(false)
  })

  it('keeps joint exclusions hard even when an unsafe exercise is preferred', () => {
    const programmed = exercises.find((exercise) => exercise.jointFlags.includes('shoulder'))
    if (!programmed) throw new Error('missing shoulder-flagged exercise')
    const alternative = exercises.find(
      (exercise) => exercise.pattern === programmed.pattern
        && !exercise.jointFlags.includes('shoulder')
        && exercise.equipment === 'bodyweight',
    )
    if (!alternative) throw new Error('missing safe alternative')
    const member = {
      ...DEMO_TEAM.roster[0]!,
      excludedJoints: ['shoulder'],
    }
    const result = resolveExercise(programmed, member, [programmed, alternative], undefined, {
      [member.id]: { [programmed.id]: 'favorite', [alternative.id]: 'avoid' },
    })

    expect(result.exercise?.id).toBe(alternative.id)
    if (!result.exercise) throw new Error('joint exclusion was not resolved')
    expect(isSafe(result.exercise, member)).toBe(true)
  })

  it('reduces session duration after a recent high-effort or sore check-in', () => {
    const member = DEMO_TEAM.roster[0]
    if (!member) throw new Error('missing member')
    const input = {
      catalog: exercises,
      settings: { ...DEMO_TEAM.settings, durationMinutes: 60 as const },
      date: '2026-12-28',
      members: [member],
    }
    const normal = recommendDayPlan(input)
    const fatigued = recommendDayPlan({
      ...input,
      recentCheckIns: [{
        id: 'checkin',
        date: '2026-12-27',
        memberId: member.id,
        memberName: member.name,
        completed: true,
        rpe: 9,
        soreness: 4,
        note: '',
        savedAt: '2026-12-27T18:00:00.000Z',
      }],
    })

    expect(allSlots(fatigued.plan).filter((slot) => slot.section === 'main').length)
      .toBeLessThan(allSlots(normal.plan).filter((slot) => slot.section === 'main').length)
    expect(fatigued.conflicts[0]).toContain('volume reduced')
  })

  it('preserves pinned days during week re-recommendation', () => {
    const pinned: SessionPlan = {
      date: '2026-12-28',
      emphasis: 'Pinned crew session',
      warmup: [],
      mainBlocks: [],
      finisher: [],
    }
    const assigned: SessionPlan = {
      ...pinned,
      date: '2026-12-29',
      emphasis: 'Assigned crew session',
    }
    const result = recommendWeekPlan({
      catalog: exercises,
      settings: DEMO_TEAM.settings,
      anchorDate: '2026-12-28',
      days: 2,
      pinnedPlans: { '2026-12-28': pinned },
      overriddenPlans: { '2026-12-29': assigned },
    })

    expect(result.days[0]?.plan).toEqual(pinned)
    expect(result.days[0]?.pinned).toBe(true)
    expect(result.days[1]?.plan).toEqual(assigned)
    expect(result.days[1]?.overridden).toBe(true)
  })
})

describe('member scaling', () => {
  const settings: TeamSettings = { daysPerWeek: 3, durationMinutes: 45, focus: 'full_body' }

  it('caps a teammate profile to the equipment available on a group workout day', () => {
    const member = { ...DEMO_TEAM.roster[0]!, equipment: 'full_gym' as const }
    const limited = memberForEquipmentLimit(member, 'bodyweight')

    expect(limited.equipment).toBe('bodyweight')
    expect(member.equipment).toBe('full_gym')
  })

  it('keeps each demo profile on safe exercises', () => {
    const plan = compileSession(exercises, settings, '2026-06-02')
    for (const member of DEMO_TEAM.roster) {
      for (const slot of allSlots(plan)) {
        const programmed = exercises.find((exercise) => exercise.id === slot.exerciseId)
        expect(programmed).toBeTruthy()
        if (!programmed) continue
        const resolved = resolveExercise(programmed, member, exercises)
        expect(resolved.status).toBe('ready')
        expect(resolved.exercise).not.toBeNull()
        if (resolved.exercise) expect(isSafe(resolved.exercise, member)).toBe(true)
      }
    }
  })

  it('blocks an unsafe movement when no safe alternative is available', () => {
    const programmed = exercises.find((exercise) => exercise.jointFlags.length > 0)
    if (!programmed) throw new Error('missing exercise with joint flags')
    const member = {
      ...DEMO_TEAM.roster[0]!,
      equipment: 'bodyweight' as const,
      excludedJoints: [...new Set(programmed.jointFlags)],
    }

    const result = resolveExercise(programmed, member, [programmed])

    expect(result.status).toBe('blocked')
    expect(result.exercise).toBeNull()
    expect(result.reason).toContain('Skip this exercise')
  })

  it('resolves assigned exercises against each member safety profile', () => {
    const programmed = exercises.find((exercise) => exercise.jointFlags.length > 0)
    if (!programmed) throw new Error('missing exercise with joint flags')
    const assignment = {
      id: 'assignment-one',
      groupId: 'group-one',
      date: '2026-12-28',
      source: 'library' as const,
      workoutTitle: 'Crew workout',
      exerciseIds: [programmed.id],
    }
    const assignedPlan = assignmentToPlan(assignment, exercises)
    const slot = allSlots(assignedPlan)[0]
    if (!slot) throw new Error('assignment did not create a slot')
    const unsafeMember = {
      ...DEMO_TEAM.roster[0]!,
      equipment: programmed.equipment,
      excludedJoints: [...new Set(programmed.jointFlags)],
    }
    const safeMember = { ...unsafeMember, excludedJoints: [] }

    expect(resolveExercise(programmed, unsafeMember, [programmed]).status).toBe('blocked')
    expect(resolveExercise(programmed, safeMember, [programmed]).status).toBe('ready')
  })

  it('drops a main set when the group trains five or more days', () => {
    const exercise = exercises[0]
    if (!exercise) throw new Error('missing exercise')
    const member = DEMO_TEAM.roster[1]
    if (!member) throw new Error('missing member')
    const fewerDays = prescribe(exercise, member, settings, 'main')
    const moreDays = prescribe(
      exercise,
      member,
      { ...settings, daysPerWeek: 6 },
      'main',
    )
    expect(moreDays.sets).toBeLessThan(fewerDays.sets)
  })
})

describe('exercise library preferences', () => {
  it('limits safe swaps to exercises with the same primary muscle', () => {
    const programmed = exercises.find((exercise) => exercise.id === 'push-up')
    const member = DEMO_TEAM.roster.find((candidate) => candidate.id === 'demo-jordan')
    if (!programmed || !member) throw new Error('missing test exercise or member')

    const options = listSafeSwaps(programmed, programmed.id, member, exercises, {}, true)

    expect(options.length).toBeGreaterThan(0)
    expect(options.every((option) => option.exercise.muscles[0] === programmed.muscles[0])).toBe(true)
    expect(options.every((option) => isSafe(option.exercise, member))).toBe(true)

    const excludedId = options[0]?.exercise.id
    if (!excludedId) throw new Error('missing safe swap candidate')
    expect(listSafeSwaps(programmed, programmed.id, member, exercises, {}, true, [excludedId])
      .some((option) => option.exercise.id === excludedId)).toBe(false)
  })

  it('lists catalog exercises matching selected muscles', () => {
    const matching = exercisesForMuscles(exercises, ['chest'])

    expect(matching.length).toBeGreaterThan(0)
    expect(matching.every((exercise) => exercise.muscles.includes('chest'))).toBe(true)
  })

  it('regenerates a day from chosen muscles without mutating its source plan', () => {
    const member = DEMO_TEAM.roster[0]
    const otherMuscleExercises = exercises.filter((exercise) => !exercise.muscles.includes('chest')).slice(0, 3)
    if (!member) throw new Error('missing test member')
    const safeCatalog = exercises.filter((exercise) => isSafe(exercise, member))
    const excludedChestExercise = safeCatalog.find((exercise) => exercise.muscles.includes('chest'))
    if (!excludedChestExercise) throw new Error('missing safe chest exercise')
    const availableCatalog = safeCatalog.filter((exercise) => exercise.id !== excludedChestExercise.id)
    const original = manualWorkoutPlan(
      '2026-12-29',
      'Original focus',
      otherMuscleExercises.map((exercise) => exercise.id),
      exercises,
    )
    const originalIds = allSlots(original).map((slot) => slot.exerciseId)

    const focused = focusPlanOnMuscles(original, ['chest'], exercises, availableCatalog)
    const focusedIds = allSlots(focused).map((slot) => slot.exerciseId)

    expect(focused.focusMuscles).toEqual(['chest'])
    expect(focused.emphasis).toBe('Muscle focus: chest')
    expect(focusedIds).toHaveLength(originalIds.length)
    expect(focusedIds.every((id) => exercises.find((exercise) => exercise.id === id)?.muscles.includes('chest'))).toBe(true)
    expect(focusedIds.every((id) => availableCatalog.some((exercise) => exercise.id === id))).toBe(true)
    expect(focusedIds).not.toContain(excludedChestExercise.id)
    expect(focusedIds).not.toEqual(originalIds)
    expect(allSlots(original).map((slot) => slot.exerciseId)).toEqual(originalIds)
  })

  it('rejects empty and unavailable focus selections and blocks group or empty days', () => {
    const plan = manualWorkoutPlan(
      '2026-12-29',
      'Original focus',
      exercises.slice(0, 2).map((exercise) => exercise.id),
      exercises,
    )
    const emptyPlan = manualWorkoutPlan('2026-12-29', 'Empty', [], exercises)

    expect(() => focusPlanOnMuscles(plan, [], exercises)).toThrow('Select at least one muscle group.')
    expect(() => focusPlanOnMuscles(plan, ['missing muscle'], exercises)).toThrow('No available exercises')
    expect(canApplyMuscleFocus([], exercises)).toBe(false)
    expect(canApplyMuscleFocus(['missing muscle'], exercises)).toBe(false)
    expect(canApplyMuscleFocus(['chest'], exercises)).toBe(true)
    expect(canChangeDayMuscleFocus(plan, false, false)).toBe(true)
    expect(canChangeDayMuscleFocus(plan, true, false)).toBe(false)
    expect(canChangeDayMuscleFocus(plan, false, true)).toBe(false)
    expect(canChangeDayMuscleFocus(emptyPlan, false, false)).toBe(false)
  })

  it('merges custom create, edit, clone, and deletion without mutating the base catalog', () => {
    const baseExercise = exercises[0]
    if (!baseExercise) throw new Error('missing base exercise')
    const custom: CustomExercise = {
      ...baseExercise,
      id: 'custom-copy',
      name: `${baseExercise.name} copy`,
      source: 'custom',
    }
    const edited: CustomExercise = { ...custom, name: 'Edited movement' }
    const customOverride: CustomExercise = {
      ...baseExercise,
      name: 'Custom version of built-in',
      source: 'custom',
    }
    const originalBase = { ...baseExercise }

    const merged = mergeCatalog(exercises, [edited, customOverride])

    expect(merged.find((item) => item.id === custom.id)?.name).toBe('Edited movement')
    expect(merged.find((item) => item.id === baseExercise.id)?.name).toBe('Custom version of built-in')
    expect(mergeCatalog(exercises, []).some((item) => item.id === custom.id)).toBe(false)
    expect(baseExercise).toEqual(originalBase)
  })

  it('filters avoided safe swaps by default while keeping them available behind the toggle', () => {
    const programmed = exercises.find((exercise) => exercise.id === 'push-up')
    const member = DEMO_TEAM.roster.find((candidate) => candidate.id === 'demo-jordan')
    if (!programmed || !member) throw new Error('missing test exercise or member')
    const allSafe = listSafeSwaps(programmed, programmed.id, member, exercises, {}, true)
    const avoided = allSafe[0]?.exercise
    if (!avoided) throw new Error('no safe alternative available')
    const preferences = { [avoided.id]: 'avoid' as const }

    expect(listSafeSwaps(programmed, programmed.id, member, exercises, preferences).some(
      (option) => option.exercise.id === avoided.id,
    )).toBe(false)
    expect(listSafeSwaps(programmed, programmed.id, member, exercises, preferences, true).some(
      (option) => option.exercise.id === avoided.id,
    )).toBe(true)
    expect(resolveExercise(programmed, member, exercises, undefined, {
      [member.id]: { [programmed.id]: 'avoid' },
    }).exercise?.id).not.toBe(programmed.id)
  })

  it('ranks favorites above neutral and avoided exercises', () => {
    const entries = exercises.filter((exercise) =>
      ['push-up', 'knee-push-up', 'incline-push-up'].includes(exercise.id),
    )
    const preferences = {
      'demo-jordan': {
        'push-up': 'avoid' as const,
        'knee-push-up': 'favorite' as const,
      },
    }
    const ranked = sortByMemberPreference(entries, preferences['demo-jordan'] ?? {})

    expect(ranked[0]?.id).toBe('knee-push-up')
    expect(ranked.at(-1)?.id).toBe('push-up')
    expect(crewPreferenceScore(preferences, 'knee-push-up')).toBe(1)
    expect(crewPreferenceScore(preferences, 'push-up')).toBe(-1)
  })
})

describe('share links', () => {
  it('starts with an empty roster and accepts it as valid team state', () => {
    expect(EMPTY_TEAM.roster).toEqual([])
    expect(teamConfigSchema.safeParse(EMPTY_TEAM).success).toBe(true)
    expect(teamConfigSchema.safeParse({
      ...DEMO_TEAM,
      settings: {
        ...DEMO_TEAM.settings,
        weekdayFocus: { mon: 'rest', fri: 'conditioning' },
        excludedExerciseIds: ['push-up'],
      },
    }).success).toBe(true)
    expect(isDemoTeam(DEMO_TEAM)).toBe(true)
    expect(isDemoTeam(EMPTY_TEAM)).toBe(false)
  })

  it('validates weekday-specific buddy group equipment settings', () => {
    expect(buddyGroupsSchema.safeParse([{
      id: 'crew',
      name: 'Crew',
      memberIds: ['demo-alex'],
      daysPerWeek: 2,
      trainingDays: ['mon', 'fri'],
      weekdayEquipment: { mon: 'bodyweight', fri: 'dumbbells' },
    }]).success).toBe(true)
    expect(buddyGroupsSchema.safeParse([{
      id: 'crew',
      name: 'Crew',
      memberIds: ['demo-alex'],
      weekdayEquipment: { mon: 'kettlebells' },
    }]).success).toBe(false)
  })

  it('round-trips the demo team through a url-safe hash', () => {
    const encoded = encodeTeam(DEMO_TEAM)
    expect(encoded).toMatch(/^team=[A-Za-z0-9_-]+$/u)
    const decoded = decodeTeamHash(`#${encoded}`)
    expect(decoded).toEqual({ ok: true, team: DEMO_TEAM })
  })

  it('fails gracefully on a malformed hash', () => {
    expect(decodeTeamHash('#team=@@@').ok).toBe(false)
    expect(decodeTeamHash('#team=').ok).toBe(false)
    expect(decodeTeamHash('').ok).toBe(false)
    const incomplete = decodeTeamHash(`#team=${btoa('{"version":1}')}`)
    expect(incomplete.ok).toBe(false)
  })
})

describe('YouTube links and backups', () => {
  it('accepts supported YouTube formats and rejects other hosts or paths', () => {
    expect(youtubeUrlSchema.safeParse('https://www.youtube.com/watch?v=abc123').success).toBe(true)
    expect(youtubeUrlSchema.safeParse('https://youtu.be/abc123').success).toBe(true)
    expect(youtubeUrlSchema.safeParse('https://www.youtube.com/shorts/abc123').success).toBe(true)
    expect(youtubeUrlSchema.safeParse('https://youtube.com/watch?v=abc123').success).toBe(false)
    expect(youtubeUrlSchema.safeParse('https://www.youtube.com.evil.example/watch?v=abc123').success).toBe(false)
    expect(youtubeUrlSchema.safeParse('http://youtu.be/abc123').success).toBe(false)
  })

  it('keeps every catalog YouTube URL valid when a link is available', () => {
    const links = exercises.flatMap((exercise) => [
      ...(exercise.youtubeUrl ? [exercise.youtubeUrl] : []),
      ...(exercise.youtube_links?.map((link) => link.url) ?? []),
    ])
    expect(links.length).toBeGreaterThan(0)
    expect(links.every((url) => youtubeUrlSchema.safeParse(url).success)).toBe(true)
  })

  it('uses exercise-matched videos and shares the base demo across exact movement variants', () => {
    const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]))
    expect(byId.get('cable-pull-through')?.youtubeUrl).toBe(
      'https://www.youtube.com/watch?v=DbSF7ipBh5Y',
    )
    expect(byId.get('db-chest-supported-row-pause')?.youtubeUrl).toBe(
      'https://www.youtube.com/watch?v=nl2MnK1i504',
    )
    expect(byId.get('ski-erg-intervals-pause')?.youtubeUrl).toBe(
      'https://www.youtube.com/watch?v=B0lIgT5PHc8',
    )
    expect(byId.get('cable-pull-through')?.youtube_links?.[0]).toMatchObject({
      title: 'How to PROPERLY Perform a Glute Pull Through | Fix Your Cable Pull Through Form NOW!',
      views: 993_958,
      type: 'top_pick',
    })
    expect(byId.get('tempo-push-up')?.youtubeUrl).toBe('https://youtu.be/WDIpL0pjun0')
    expect(byId.get('tempo-squat')?.youtubeUrl).toBe('https://youtu.be/8uoaYwS6iFM')
    expect(byId.get('cable-crunches')?.youtubeUrl).toBe('https://www.youtube.com/watch?v=ToJeyhydUxU')
    expect(byId.get('hanging-leg-raises')?.youtubeUrl).toBe('https://www.youtube.com/watch?v=Pr1ieGZ5atk')
  })

  it('includes the new core exercises from the exercise update', () => {
    expect(exercises).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'cable-crunches',
        name: 'Cable Crunches',
        youtubeUrl: 'https://www.youtube.com/watch?v=ToJeyhydUxU',
        youtube_links: expect.arrayContaining([
          expect.objectContaining({
            title: 'Cable Crunch: Do It Right! – T-Nation',
            url: 'https://www.youtube.com/watch?v=ToJeyhydUxU',
            views: 1_300_000,
            type: 'top_pick',
          }),
        ]),
      }),
      expect.objectContaining({
        id: 'hanging-leg-raises',
        name: 'Hanging Leg Raises',
        youtubeUrl: 'https://www.youtube.com/watch?v=Pr1ieGZ5atk',
        youtube_links: expect.arrayContaining([
          expect.objectContaining({
            title: 'Hanging Leg Raise | HOW-TO – ATHLEAN-X™',
            url: 'https://www.youtube.com/watch?v=Pr1ieGZ5atk',
            views: 1_600_000,
            type: 'top_pick',
          }),
        ]),
      }),
    ]))
  })

  it('includes the expanded exercise catalog and its movement variations', () => {
    expect(exercises).toHaveLength(442)
    expect(exercises).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'ab-wheel-rollout' }),
      expect.objectContaining({ id: 'pull-up-slow-eccentric' }),
      expect.objectContaining({ id: 'sled-push' }),
    ]))
  })

  it('imports old team backups and validates optional versioned feature data', () => {
    expect(teamBackupSchema.safeParse(DEMO_TEAM).success).toBe(true)
    expect(teamBackupSchema.safeParse({
      ...DEMO_TEAM,
      dayOverrides: { '2026-12-28': 2 },
      youtubeLinks: { 'push-up': 'https://youtu.be/abc123' },
    }).success).toBe(true)
    expect(teamBackupSchema.safeParse({
      ...DEMO_TEAM,
      youtubeLinks: { 'push-up': 'https://example.com/video' },
    }).success).toBe(false)
    expect(teamBackupSchema.safeParse({
      ...DEMO_TEAM,
      buddyGroups: [{
        id: 'group-one',
        name: 'Morning Crew',
        memberIds: [DEMO_TEAM.roster[0]!.id],
        focus: 'circuit',
        durationMinutes: 30,
        weekdayFocus: { mon: 'rest' },
        excludedExerciseIds: ['push-up'],
      }],
      groupAssignments: [{
        id: 'assignment-one',
        groupId: 'group-one',
        date: '2026-12-28',
        source: 'library',
        workoutTitle: 'Crew workout',
        exerciseIds: ['push-up'],
        note: 'Bring water',
      }],
    }).success).toBe(true)
  })
})

describe('buddy groups', () => {
  it('builds and validates a saved manual workout from selected catalog exercises', () => {
    const selected = exercises.filter((exercise) => exercise.pattern === 'push').slice(0, 2)
    const plan = manualWorkoutPlan(
      '2026-12-29',
      'Upper body',
      selected.map((exercise) => exercise.id),
      exercises,
    )

    expect(plan.source).toBe('manual')
    expect(plan.emphasis).toBe('Upper body')
    expect(allSlots(plan).map((slot) => slot.exerciseId)).toEqual(selected.map((exercise) => exercise.id))
    expect(pinnedPlanStoreSchema.safeParse({ [plan.date]: plan }).success).toBe(true)
  })

  it('accepts focused saved plans and legacy plans without muscle metadata', () => {
    const plan = manualWorkoutPlan(
      '2026-12-29',
      'Muscle focus: chest',
      exercises.filter((exercise) => exercise.muscles.includes('chest')).slice(0, 2).map((exercise) => exercise.id),
      exercises,
    )
    const focusedPlan: SessionPlan = { ...plan, focusMuscles: ['chest'] }
    const legacyPlan = { ...plan }
    delete legacyPlan.focusMuscles

    expect(pinnedPlanStoreSchema.safeParse({ [plan.date]: focusedPlan }).success).toBe(true)
    expect(pinnedPlanStoreSchema.safeParse({ [plan.date]: legacyPlan }).success).toBe(true)
  })

  it('requires a complete selected schedule unless the group trains every day', () => {
    expect(trainingDaysForGroup({ daysPerWeek: 3, trainingDays: ['mon', 'wed'] }, 4)).toBeNull()
    expect(trainingDaysForGroup({ daysPerWeek: 3, trainingDays: ['mon', 'wed', 'fri'] }, 4))
      .toEqual(['mon', 'wed', 'fri'])
    expect(trainingDaysForGroup({ daysPerWeek: 7 }, 4))
      .toEqual(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
  })

  it('validates unique workout days in imported buddy groups', () => {
    const backup = {
      ...EMPTY_TEAM,
      buddyGroups: [{
        id: 'crew',
        name: 'Crew',
        memberIds: [],
        daysPerWeek: 2,
        trainingDays: ['mon', 'mon'],
      }],
    }
    expect(teamBackupSchema.safeParse(backup).success).toBe(false)
  })

  it('removes deleted members from every group without mutating the input', () => {
    const groups = [
      { id: 'morning', name: 'Morning', memberIds: ['a', 'b'] },
      { id: 'evening', name: 'Evening', memberIds: ['b'] },
    ]

    expect(removeMemberFromBuddyGroups(groups, 'b')).toEqual([
      { id: 'morning', name: 'Morning', memberIds: ['a'] },
      { id: 'evening', name: 'Evening', memberIds: [] },
    ])
    expect(groups[0]?.memberIds).toEqual(['a', 'b'])
  })
})

describe('group recap', () => {
  it('includes the roster, effort, and a note', () => {
    const member = DEMO_TEAM.roster[0]
    if (!member) throw new Error('missing member')
    const text = buildGroupRecap({
      dateLabel: 'Mon, Jun 1',
      settings: DEMO_TEAM.settings,
      emphasis: 'Squat emphasis',
      entries: [
        {
          member,
          lines: ['Wall Chest Press — 3 x 8-12'],
          log: {
            id: 'log-1',
            date: '2026-06-01',
            memberId: member.id,
            memberName: member.name,
            completed: true,
            rpe: 6,
            soreness: 2,
            note: 'Wrists felt fine',
            savedAt: '2026-06-01T12:00:00.000Z',
          },
        },
      ],
    })
    expect(text).toContain('Alex')
    expect(text).toContain('RPE 6/10')
    expect(text).toContain('Wrists felt fine')
    expect(text).toContain('Wall Chest Press')
  })
})

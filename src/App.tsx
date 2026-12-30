import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { AppStateProvider, useAppState } from './context/AppState.tsx'
import { CloudSyncPanel } from './data/CloudSyncPanel.tsx'
import {
  CloudRepository,
  LocalRepository,
  type RepositorySnapshot,
} from './data/repository.ts'
import { isDemoTeam } from './data/demo.ts'
import { InlineYoutubePreview } from './components/InlineYoutubePreview.tsx'
import { exercises, exerciseById } from './engine/catalog.ts'
import {
  addDays,
  allSlots,
  canApplyMuscleFocus,
  canChangeDayMuscleFocus,
  exercisesForMuscles,
  focusPlanOnMuscles,
  primaryMuscles,
  weekdayFocusForDate,
  weekdayForDate,
  weekStartMonday,
} from './engine/planner.ts'
import { recommendDayPlan, recommendWeekPlan } from './engine/recommender.ts'
import { mergeCatalog } from './engine/library.ts'
import { preferenceFor, sortByMemberPreference } from './engine/preferences.ts'
import { assignmentToPlan, manualWorkoutPlan, removeMemberFromBuddyGroups, trainingDaysForGroup } from './engine/groups.ts'
import { buildGroupRecap } from './engine/recap.ts'
import { isSafe, listSafeSwaps, resolveExercise } from './engine/resolve.ts'
import { memberForEquipmentLimit, prescribe } from './engine/scaling.ts'
import { formatClock, formatLongDate, todayISO } from './lib/dates.ts'
import { primeAudio, playTimerChime, pulseVibration } from './lib/feedback.ts'
import {
  buildSuggestionIssueUrl,
  buildSuggestionJsonPatch,
  normalizeYoutubeUrl,
} from '../scripts/youtube-suggestion.mjs'
import type { VideoSuggestion } from '../scripts/youtube-suggestion.mjs'
import {
  EQUIPMENT_LABEL,
  FOCUS_LABEL,
  JOINT_LABEL,
  LEVEL_LABEL,
  PATTERN_LABEL,
} from './lib/labels.ts'
import { encodeTeam } from './lib/share.ts'
import {
  checkKey,
  loadDayOverrides,
  loadBuddyGroups,
  loadCustomExercises,
  loadGroupAssignments,
  loadPinnedPlans,
  loadRecommendationRuns,
  loadPreferencesByMember,
  loadYoutubeLinks,
  saveDemoTeamExplicitlySelected,
  savePinnedPlans,
  saveRecommendationRuns,
  saveYoutubeLinks,
} from './lib/storage.ts'
import { primaryYoutubeUrl } from './lib/youtube.ts'
import {
  DURATIONS,
  EQUIPMENT_LEVELS,
  FOCUS_OPTIONS,
  JOINTS,
  LEVELS,
  PATTERNS,
  WEEKDAY_FOCUS_RULES,
  WEEKDAYS,
  customExerciseSchema,
  libraryBackupSchema,
  groupAssignmentSchema,
  teamBackupSchema,
  youtubeUrlSchema,
  type CustomExercise,
  type BuddyGroup,
  type DayOverrideStore,
  type Equipment,
  type ExercisePreference,
  type Exercise,
  type GroupAssignment,
  type Member,
  type PinnedPlanStore,
  type Pattern,
  type PlannedSlot,
  type PreferencesByMember,
  type Section,
  type SessionLog,
  type SessionPlan,
  type TeamSettings,
  type WeekdayEquipmentMap,
  type Weekday,
  type WeekdayFocusRule,
  type WeekdayFocusMap,
  type YoutubeLinkStore,
} from './types/workout.ts'
import './App.css'

type Tab = 'team' | 'plan' | 'recap' | 'library'
const SUGGESTION_REPOSITORY_URL = 'https://github.com/susmithanair/team-workout-buddy'
const WEEKDAY_NAMES: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
}

function App() {
  return (
    <AppStateProvider>
      <WorkoutBuddy />
    </AppStateProvider>
  )
}

function WorkoutBuddy() {
  const {
    team,
    replaceTeam,
    updateMember,
    addMember,
    removeMember,
    activeMemberId,
    setActiveMemberId,
    activeMember,
    swaps,
    setSwap,
    checks,
    toggleCheck,
    logs,
    saveLog,
    replaceLogs,
    notice,
    setNotice,
  } = useAppState()
  const [tab, setTab] = useState<Tab>('team')
  const [date, setDate] = useState(todayISO())
  const [selectedGroupId, setSelectedGroupId] = useState('all')
  const [teammateManagerOpen, setTeammateManagerOpen] = useState(false)
  const [assignGroupId, setAssignGroupId] = useState<string | null>(null)
  const [manualWorkoutOpen, setManualWorkoutOpen] = useState(false)
  const [swapSlot, setSwapSlot] = useState<PlannedSlot | null>(null)
  const [muscleFocusOpen, setMuscleFocusOpen] = useState(false)
  const [youtubeExercise, setYoutubeExercise] = useState<Exercise | null>(null)
  const [videoSuggestionExercise, setVideoSuggestionExercise] = useState<Exercise | null>(null)
  const [exerciseDraft, setExerciseDraft] = useState<CustomExercise | null>(null)
  const [dayOverrides, setDayOverrides] = useState<DayOverrideStore>(loadDayOverrides)
  const [recommendationRuns, setRecommendationRuns] = useState<DayOverrideStore>(loadRecommendationRuns)
  const [cloudRepository, setCloudRepository] = useState<CloudRepository | null>(null)
  const localRepository = useMemo(() => new LocalRepository(), [])
  const [pinnedPlans, setPinnedPlans] = useState<PinnedPlanStore>(loadPinnedPlans)
  const [youtubeLinks, setYoutubeLinks] = useState<YoutubeLinkStore>(loadYoutubeLinks)
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>(loadCustomExercises)
  const [preferencesByMember, setPreferencesByMember] = useState<PreferencesByMember>(loadPreferencesByMember)
  const [buddyGroups, setBuddyGroups] = useState<BuddyGroup[]>(loadBuddyGroups)
  const [groupAssignments, setGroupAssignments] = useState<GroupAssignment[]>(loadGroupAssignments)
  const [librarySearch, setLibrarySearch] = useState('')
  const [patternFilter, setPatternFilter] = useState<Pattern | 'all'>('all')
  const [equipmentFilter, setEquipmentFilter] = useState<Member['equipment'] | 'all'>('all')
  const [timerSeconds, setTimerSeconds] = useState(0)
  const [timerRunning, setTimerRunning] = useState(false)
  const skipFirstCloudSave = useRef(false)
  const cloudSaveQueue = useRef<Promise<void>>(Promise.resolve())

  const catalog = useMemo(() => mergeCatalog(exercises, customExercises), [customExercises])
  const repositorySnapshot = useMemo<RepositorySnapshot>(() => ({
    roster: team.roster,
    settings: team.settings,
    buddyGroups,
    groupAssignments,
    customExercises,
    preferencesByMember,
    checkIns: logs,
    dayOverrides,
  }), [
    buddyGroups,
    customExercises,
    dayOverrides,
    groupAssignments,
    logs,
    preferencesByMember,
    team.roster,
    team.settings,
  ])
  const variationCounts = useMemo(() => {
    const dates = new Set([...Object.keys(dayOverrides), ...Object.keys(recommendationRuns)])
    return Object.fromEntries([...dates].map((day) => [
      day,
      (dayOverrides[day] ?? 0) + (recommendationRuns[day] ?? 0),
    ]))
  }, [dayOverrides, recommendationRuns])
  const selectedGroup = buddyGroups.find((group) => group.id === selectedGroupId)
  const groupTrainingDays = useMemo(
    () => selectedGroup ? trainingDaysForGroup(selectedGroup, team.settings.daysPerWeek) : null,
    [selectedGroup, team.settings.daysPerWeek],
  )
  const groupScheduleReady = !selectedGroup || groupTrainingDays !== null
  const visibleMembers = selectedGroup
    ? team.roster.filter((member) => selectedGroup.memberIds.includes(member.id))
    : team.roster
  const equipmentLimitForDate = selectedGroup?.weekdayEquipment?.[weekdayForDate(date)]
  const planMember = activeMember
    ? memberForEquipmentLimit(activeMember, equipmentLimitForDate)
    : null
  const plannerPreferences = useMemo(
    () => selectedGroup ? {} : preferencesByMember,
    [preferencesByMember, selectedGroup],
  )
  const plannerSettings = useMemo(
    () => selectedGroup
      ? (() => {
          const weekdayFocus: WeekdayFocusMap = {}
          for (const weekday of WEEKDAYS) {
            if (!groupTrainingDays?.includes(weekday)) {
              weekdayFocus[weekday] = 'rest'
              continue
            }
            const rule = selectedGroup.weekdayFocus?.[weekday] ?? team.settings.weekdayFocus?.[weekday] ?? 'auto'
            weekdayFocus[weekday] = rule === 'rest' ? 'auto' : rule
          }
          return {
            ...team.settings,
            focus: selectedGroup.focus ?? team.settings.focus,
            durationMinutes: selectedGroup.durationMinutes ?? team.settings.durationMinutes,
            daysPerWeek: selectedGroup.daysPerWeek ?? team.settings.daysPerWeek,
            weekdayFocus,
            excludedExerciseIds: [...new Set([
              ...(team.settings.excludedExerciseIds ?? []),
              ...(selectedGroup.excludedExerciseIds ?? []),
            ])],
          }
        })()
      : team.settings,
    [groupTrainingDays, selectedGroup, team.settings],
  )
  const weekStartDate = weekStartMonday(date)
  const assignmentPlans = useMemo(
    () => Object.fromEntries(
      groupAssignments
        .filter((assignment) => selectedGroup && assignment.groupId === selectedGroup.id && assignment.date !== 'weekStart')
        .map((assignment) => [
          assignment.date,
          assignmentToPlan(assignment, catalog, assignment.date),
        ]),
    ),
    [catalog, groupAssignments, selectedGroup],
  )
  const groupAssignment = selectedGroup
    ? groupAssignments.find((assignment) => assignment.groupId === selectedGroup.id && assignment.date === date)
    : undefined
  const manualRecommendation = weekdayFocusForDate(plannerSettings, date) === 'manual'
  const manualDateOptOut = !groupAssignment && pinnedPlans[date]?.emphasis === 'No workout today'
  const savedManualPlan = !groupAssignment && pinnedPlans[date]?.source === 'manual'
    ? pinnedPlans[date]
    : undefined
  const weekRecommendation = useMemo(
    () => recommendWeekPlan({
      catalog,
      settings: plannerSettings,
      anchorDate: weekStartDate,
      weekdayEquipment: selectedGroup?.weekdayEquipment,
      members: visibleMembers,
      preferencesByMember: plannerPreferences,
      recentCheckIns: logs,
      variation: variationCounts[date] ?? 0,
      previousVariations: variationCounts,
      manualOverrideDates: Object.keys(dayOverrides),
      pinnedPlans,
      overriddenPlans: assignmentPlans,
    }),
    [
      assignmentPlans,
      catalog,
      date,
      weekStartDate,
      dayOverrides,
      logs,
      pinnedPlans,
      plannerPreferences,
      plannerSettings,
      selectedGroup?.weekdayEquipment,
      visibleMembers,
      variationCounts,
    ],
  )
  const selectedRecommendation = weekRecommendation.days.find((day) => day.date === date)
  const plan = selectedRecommendation?.plan
    ?? recommendDayPlan({
      catalog,
      settings: plannerSettings,
      date,
      weekdayEquipment: selectedGroup?.weekdayEquipment,
      members: visibleMembers,
      preferencesByMember: plannerPreferences,
      recentCheckIns: logs,
      variation: variationCounts[date] ?? 0,
      previousVariations: variationCounts,
    }).plan
  const reasonsBySlot = selectedRecommendation?.reasonsBySlot ?? {}
  const planSlots = useMemo(
    () => [
      ...plan.warmup,
      ...plan.mainBlocks.flatMap((block) => block.items),
      ...plan.finisher,
    ],
    [plan],
  )
  const muscleFocusCatalog = useMemo(
    () => catalog.filter((exercise) =>
      !(plannerSettings.excludedExerciseIds ?? []).includes(exercise.id)
      && visibleMembers.every((member) =>
        isSafe(exercise, memberForEquipmentLimit(member, equipmentLimitForDate)),
      ),
    ),
    [catalog, equipmentLimitForDate, plannerSettings.excludedExerciseIds, visibleMembers],
  )
  const canFocusDay = canChangeDayMuscleFocus(plan, Boolean(selectedGroup), Boolean(groupAssignment))
  const activeLog = activeMember
    ? logs.find((log) => log.date === date && log.memberId === activeMember.id)
    : undefined
  const weekDays = useMemo(
    () => weekRecommendation.days.filter((recommendation) =>
      !selectedGroup || groupTrainingDays?.includes(weekdayForDate(recommendation.date)),
    ).map((recommendation) => {
      const completionMembers = selectedGroup ? visibleMembers : team.roster
      const completionMemberIds = new Set(completionMembers.map((member) => member.id))
      const dayLogs = logs.filter(
        (log) => log.date === recommendation.date && completionMemberIds.has(log.memberId),
      )
      const checkedSets = Object.entries(checks).some(
        ([key, checked]) => checked && key.startsWith(`${recommendation.date}|`),
      )
      const completedMemberIds = new Set(dayLogs.filter((log) => log.completed).map((log) => log.memberId))
      const completedCount = completedMemberIds.size
      const status =
        completionMembers.length > 0 && completionMembers.every((member) => completedMemberIds.has(member.id))
          ? 'done'
          : completedCount > 0 || dayLogs.length > 0 || checkedSets
            ? 'in-progress'
            : 'planned'
      const selectedRule = weekdayFocusForDate(plannerSettings, recommendation.date)
      const noWorkoutToday = !assignmentPlans[recommendation.date]
        && pinnedPlans[recommendation.date]?.emphasis === 'No workout today'
      return {
        ...recommendation,
        count: allSlots(recommendation.plan).length,
        manualDateOptOut: noWorkoutToday,
        pinned: recommendation.pinned && !noWorkoutToday,
        ruleLabel: noWorkoutToday
          ? 'Manual for this date'
          : recommendation.plan.source === 'manual'
            ? 'Manual workout'
            : selectedRule === 'auto'
            ? `Auto · ${FOCUS_LABEL[plannerSettings.focus]}`
            : selectedRule.replaceAll('_', ' '),
        status,
        completedCount,
      }
    }),
    [assignmentPlans, checks, groupTrainingDays, logs, pinnedPlans, plannerSettings, selectedGroup, team.roster, visibleMembers, weekRecommendation],
  )

  const weekSummary = [
    `Team Workout Buddy — week starting ${formatLongDate(weekStartDate)}`,
    `${selectedGroup ? `${selectedGroup.name} · ` : ''}${plannerSettings.daysPerWeek} training days · ${plannerSettings.durationMinutes} min sessions · ${FOCUS_LABEL[plannerSettings.focus]}`,
    '',
    ...weekDays.map((day) => {
      const state =
        day.status === 'done'
          ? 'Complete'
          : day.status === 'in-progress'
            ? `In progress${day.completedCount ? ` (${day.completedCount}/${selectedGroup ? visibleMembers.length : team.roster.length} check-ins)` : ''}`
            : 'Planned'
      const summaryState = day.manualDateOptOut
        ? 'No workout scheduled'
        : day.plan.source === 'manual'
          ? 'Manual workout'
          : state
      return `${formatLongDate(day.date)} — ${day.plan.emphasis} · ${day.count} exercises · ${summaryState}`
    }),
  ].join('\n')
  const libraryExercises = useMemo(() => {
    const query = librarySearch.trim().toLocaleLowerCase()
    return catalog.filter((exercise) => {
      if (patternFilter !== 'all' && exercise.pattern !== patternFilter) return false
      if (equipmentFilter !== 'all' && exercise.equipment !== equipmentFilter) return false
      if (!query) return true
      return [
        exercise.name,
        exercise.pattern,
        ...exercise.muscles,
        exercise.cue,
      ].some((value) => value.toLocaleLowerCase().includes(query))
    })
  }, [catalog, equipmentFilter, librarySearch, patternFilter])

  useEffect(() => {
    if (!timerRunning) return
    const timer = window.setInterval(() => {
      setTimerSeconds((remaining) => {
        if (remaining <= 1) {
          window.clearInterval(timer)
          setTimerRunning(false)
          pulseVibration()
          playTimerChime()
          return 0
        }
        return remaining - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [timerRunning])

  useEffect(() => {
    saveRecommendationRuns(recommendationRuns)
  }, [recommendationRuns])

  useEffect(() => {
    savePinnedPlans(pinnedPlans)
  }, [pinnedPlans])

  useEffect(() => {
    saveYoutubeLinks(youtubeLinks)
  }, [youtubeLinks])

  useEffect(() => {
    void localRepository.save(repositorySnapshot)
  }, [localRepository, repositorySnapshot])

  const connectCloudRepository = useCallback((
    repository: CloudRepository,
    snapshot: RepositorySnapshot,
  ) => {
    skipFirstCloudSave.current = true
    replaceTeam({ version: 1, roster: snapshot.roster, settings: snapshot.settings })
    setBuddyGroups(snapshot.buddyGroups)
    setGroupAssignments(snapshot.groupAssignments)
    setCustomExercises(snapshot.customExercises)
    setPreferencesByMember(snapshot.preferencesByMember)
    setDayOverrides(snapshot.dayOverrides)
    replaceLogs(snapshot.checkIns)
    setCloudRepository(repository)
    setNotice({ tone: 'ok', text: 'Cloud team loaded. Changes sync when you are online.' })
  }, [replaceLogs, replaceTeam, setNotice])

  const disconnectCloudRepository = useCallback(() => {
    setCloudRepository(null)
  }, [])

  useEffect(() => {
    if (!cloudRepository) return
    if (skipFirstCloudSave.current) {
      skipFirstCloudSave.current = false
      return
    }
    const timeout = window.setTimeout(() => {
      cloudSaveQueue.current = cloudSaveQueue.current
        .catch(() => undefined)
        .then(async () => {
          try {
            await cloudRepository.save(repositorySnapshot)
          } catch (reason) {
            setNotice({
              tone: 'bad',
              text: `Cloud sync failed. Your local copy is safe. ${reason instanceof Error ? reason.message : ''}`.trim(),
            })
          }
        })
    }, 500)
    return () => window.clearTimeout(timeout)
  }, [
    cloudRepository,
    repositorySnapshot,
    setNotice,
  ])

  useEffect(() => {
    if (!cloudRepository) return
    const flush = () => {
      void cloudRepository.flushQueuedCheckIns().then(({ remaining }) => {
        if (remaining > 0) {
          setNotice({ tone: 'bad', text: `${remaining} check-in(s) are still waiting for a connection.` })
        }
      }).catch((reason: unknown) => {
        setNotice({
          tone: 'bad',
          text: `Could not flush queued check-ins. ${reason instanceof Error ? reason.message : ''}`.trim(),
        })
      })
    }
    window.addEventListener('online', flush)
    flush()
    return () => window.removeEventListener('online', flush)
  }, [cloudRepository, setNotice])

  const startRest = (seconds: number) => {
    primeAudio()
    setTimerSeconds(seconds)
    setTimerRunning(true)
  }

  const showError = (text: string) => setNotice({ tone: 'bad', text })
  const showSuccess = (text: string) => setNotice({ tone: 'ok', text })

  const setExercisePreference = (
    memberId: string,
    exerciseId: string,
    preference: ExercisePreference,
  ) => {
    setPreferencesByMember((current) => ({
      ...current,
      [memberId]: {
        ...current[memberId],
        [exerciseId]: current[memberId]?.[exerciseId] === preference ? 'neutral' : preference,
      },
    }))
  }

  const createBuddyGroup = () => {
    if (buddyGroups.length >= 32) {
      showError('You can create up to 32 buddy groups.')
      return
    }
    setBuddyGroups((current) => [
      ...current,
      { id: crypto.randomUUID(), name: 'New buddy group', memberIds: [] },
    ])
  }

  const addTeammateToGroup = (groupId: string) => {
    const memberId = addMember()
    if (!memberId) {
      showError('A team can have up to 16 teammates.')
      return
    }
    setBuddyGroups((current) => current.map((group) =>
      group.id === groupId && !group.memberIds.includes(memberId)
        ? { ...group, memberIds: [...group.memberIds, memberId] }
        : group,
    ))
    setSelectedGroupId(groupId)
    setTeammateManagerOpen(true)
  }

  const updateBuddyGroup = (groupId: string, patch: Partial<BuddyGroup>) => {
    if (
      selectedGroupId === groupId
      && patch.memberIds
      && (!activeMemberId || !patch.memberIds.includes(activeMemberId))
    ) {
      if (patch.memberIds.length === 0) setSelectedGroupId('all')
      else setActiveMemberId(patch.memberIds[0])
    }
    setBuddyGroups((current) =>
      current.map((group) => group.id === groupId ? { ...group, ...patch } : group),
    )
  }

  const deleteBuddyGroup = (groupId: string) => {
    setBuddyGroups((current) => current.filter((group) => group.id !== groupId))
    setGroupAssignments((current) => current.filter((assignment) => assignment.groupId !== groupId))
    if (selectedGroupId === groupId) setSelectedGroupId('all')
  }

  const removeRosterMember = (memberId: string) => {
    const activeGroup = buddyGroups.find((group) => group.id === selectedGroupId)
    if (activeMemberId === memberId && activeGroup?.memberIds.includes(memberId)) {
      const nextGroupMember = activeGroup.memberIds.find(
        (id) => id !== memberId && team.roster.some((member) => member.id === id),
      )
      if (nextGroupMember) setActiveMemberId(nextGroupMember)
      else setSelectedGroupId('all')
    }
    removeMember(memberId)
    setBuddyGroups((current) => removeMemberFromBuddyGroups(current, memberId))
    setPreferencesByMember((current) => {
      const next = { ...current }
      delete next[memberId]
      return next
    })
  }

  const saveGroupAssignment = (assignment: GroupAssignment) => {
    setGroupAssignments((current) => [
      ...current.filter((item) => item.groupId !== assignment.groupId || item.date !== assignment.date),
      assignment,
    ])
    setAssignGroupId(null)
    setSelectedGroupId(assignment.groupId)
    showSuccess('Workout assigned and saved on this device.')
  }

  const selectPlanGroup = (groupId: string) => {
    setSelectedGroupId(groupId)
    if (groupId === 'all') return
    const group = buddyGroups.find((item) => item.id === groupId)
    const firstMemberId = group?.memberIds.find((id) => team.roster.some((member) => member.id === id))
    if (firstMemberId) setActiveMemberId(firstMemberId)
  }

  const copyText = async (text: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text)
      showSuccess(successMessage)
    } catch {
      showError('Could not access the clipboard. Check your browser permissions and try again.')
    }
  }

  const copyInvite = () => {
    const link = `${window.location.origin}${window.location.pathname}${window.location.search}#${encodeTeam(team)}`
    void copyText(link, 'Invite link copied. Anyone opening it can import this roster and these settings.')
  }

  const exportTeam = () => {
    const backup = { ...team, dayOverrides, youtubeLinks, buddyGroups, groupAssignments }
    const file = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(file)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'team-workout-buddy.json'
    anchor.click()
    URL.revokeObjectURL(url)
    showSuccess('Team backup downloaded.')
  }

  const importTeam = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    try {
      const payload: unknown = JSON.parse(await file.text())
      const result = teamBackupSchema.safeParse(payload)
      if (!result.success) {
        showError(`Import rejected: ${result.error.issues[0]?.message ?? 'invalid team data'}`)
        return
      }
      const {
        dayOverrides: importedDayOverrides,
        youtubeLinks: importedYoutubeLinks,
        buddyGroups: importedBuddyGroups,
        groupAssignments: importedGroupAssignments,
        ...importedTeam
      } = result.data
      saveDemoTeamExplicitlySelected(isDemoTeam(importedTeam))
      replaceTeam(importedTeam)
      setDayOverrides(importedDayOverrides ?? {})
      setYoutubeLinks(importedYoutubeLinks ?? {})
      const rosterIds = new Set(importedTeam.roster.map((member) => member.id))
      const nextGroups = (importedBuddyGroups ?? buddyGroups).map((group) => ({
        ...group,
        memberIds: group.memberIds.filter((memberId) => rosterIds.has(memberId)),
      }))
      setBuddyGroups(nextGroups)
      const groupIds = new Set(nextGroups.map((group) => group.id))
      setGroupAssignments((importedGroupAssignments ?? groupAssignments)
        .filter((assignment) => groupIds.has(assignment.groupId)))
      showSuccess('Team imported and saved on this device.')
    } catch {
      showError('Import failed: choose a readable JSON team backup.')
    }
  }

  const exportLibrary = () => {
    const backup = { version: 1, customExercises, preferencesByMember }
    const file = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(file)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'team-workout-buddy-library.json'
    anchor.click()
    URL.revokeObjectURL(url)
    showSuccess('Exercise library exported.')
  }

  const importLibrary = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    try {
      const payload: unknown = JSON.parse(await file.text())
      const result = libraryBackupSchema.safeParse(payload)
      if (!result.success) {
        showError(`Library import rejected: ${result.error.issues[0]?.message ?? 'invalid library data'}`)
        return
      }
      setCustomExercises((current) => {
        const merged = new Map(current.map((exercise) => [exercise.id, exercise]))
        for (const exercise of result.data.customExercises) merged.set(exercise.id, exercise)
        return [...merged.values()]
      })
      setPreferencesByMember((current) => mergePreferences(current, result.data.preferencesByMember))
      showSuccess('Custom exercises and preferences imported.')
    } catch {
      showError('Library import failed: choose a readable library JSON backup.')
    }
  }

  const editExercise = (exercise?: Exercise) => {
    if (!exercise) {
      setExerciseDraft(createCustomExercise())
      return
    }
    const isClone = exercise.source !== 'custom'
    setExerciseDraft({
      ...exercise,
      id: isClone ? createCustomExerciseId(exercise.name) : exercise.id,
      name: isClone ? `${exercise.name} copy` : exercise.name,
      source: 'custom',
    })
  }

  const cloneExercise = (exercise: Exercise) => {
    setExerciseDraft({
      ...exercise,
      id: createCustomExerciseId(exercise.name),
      name: `${exercise.name} copy`,
      source: 'custom',
    })
  }

  const saveLibraryExercise = (exercise: CustomExercise) => {
    setCustomExercises((current) => [
      ...current.filter((item) => item.id !== exercise.id),
      exercise,
    ])
    setExerciseDraft(null)
    showSuccess('Custom exercise saved in your library.')
  }

  const saveExerciseVideo = (exercise: Exercise, url: string | null) => {
    if (exercise.source === 'custom') {
      setCustomExercises((current) => current.map((item) => (
        item.id === exercise.id ? { ...item, youtubeUrl: url ?? undefined } : item
      )))
      setYoutubeLinks((current) => {
        const next = { ...current }
        delete next[exercise.id]
        return next
      })
    } else {
      setYoutubeLinks((current) => {
        if (url) return { ...current, [exercise.id]: url }
        const next = { ...current }
        delete next[exercise.id]
        return next
      })
    }
    setYoutubeExercise(null)
    showSuccess(url ? 'Exercise video link saved on this device.' : 'Exercise video link removed.')
  }

  const deleteLibraryExercise = (exerciseId: string) => {
    setCustomExercises((current) => current.filter((item) => item.id !== exerciseId))
    setYoutubeLinks((current) => {
      const next = { ...current }
      delete next[exerciseId]
      return next
    })
    setPreferencesByMember((current) => {
      const next = { ...current }
      for (const [memberId, prefs] of Object.entries(current)) {
        const memberPrefs = { ...prefs }
        delete memberPrefs[exerciseId]
        next[memberId] = memberPrefs
      }
      return next
    })
    showSuccess('Custom exercise removed.')
  }

  const recapText = buildGroupRecap({
    dateLabel: formatLongDate(date),
    settings: plannerSettings,
    emphasis: plan.emphasis,
    entries: (selectedGroup ? visibleMembers : team.roster).map((member) => {
      const effectiveMember = selectedGroup
        ? memberForEquipmentLimit(member, equipmentLimitForDate)
        : member
      const lines = planSlots.map((slot) => {
        const programmed = exerciseById(catalog, slot.exerciseId)
        if (!programmed) return 'Unavailable exercise'
        const override = swaps[date]?.[member.id]?.[slot.slotId]
        const result = resolveExercise(
          programmed,
          effectiveMember,
          catalog,
          override,
          preferencesByMember,
          plannerSettings.excludedExerciseIds ?? [],
        )
        if (!result.exercise) return `${programmed.name} — skipped (blocked)`
        const prescription = prescribe(result.exercise, effectiveMember, plannerSettings, slot.section)
        return `${result.exercise.name} — ${prescription.sets} x ${prescription.reps}`
      })
      const log = logs.find((entry) => entry.date === date && entry.memberId === member.id)
      return { member, lines, log }
    }),
  })

  const changeDate = (offset: number) => {
    setMuscleFocusOpen(false)
    setDate(addDays(date, offset))
  }

  const regenerateDay = () => {
    if (groupAssignment) return
    if (manualDateOptOut) {
      showSuccess('This date is opted out, so no recommendation was generated.')
      return
    }
    if (manualRecommendation) {
      showSuccess('This weekday is set to Manual, so no recommendation was generated.')
      return
    }
    const variation = (variationCounts[date] ?? 0) + 1
    const priorPlans = Object.fromEntries(
      weekRecommendation.days
        .filter((day) => day.date < date)
        .map((day) => [day.date, day.plan]),
    )
    const recommendation = recommendDayPlan({
      catalog,
      settings: plannerSettings,
      date,
      weekdayEquipment: selectedGroup?.weekdayEquipment,
      members: visibleMembers,
      preferencesByMember: plannerPreferences,
      recentCheckIns: logs,
      variation,
      previousVariations: variationCounts,
      excludedExerciseIds: allSlots(plan).map((slot) => slot.exerciseId),
      plansByDate: { ...pinnedPlans, ...priorPlans },
    })
    setDayOverrides((current) => ({ ...current, [date]: variation }))
    setRecommendationRuns((current) => {
      const next = { ...current }
      delete next[date]
      return next
    })
    setPinnedPlans((current) => ({ ...current, [date]: recommendation.plan }))
    showSuccess('This day was regenerated and locked as a local override.')
  }

  const recommendWeek = () => {
    setRecommendationRuns((current) => {
      const next = { ...current }
      for (const day of weekRecommendation.days) {
        if (
          pinnedPlans[day.date]
          || assignmentPlans[day.date]
          || dayOverrides[day.date]
          || weekdayFocusForDate(plannerSettings, day.date) === 'manual'
        ) continue
        next[day.date] = (next[day.date] ?? 0) + 1
      }
      return next
    })
    showSuccess('Week recommendations refreshed. Manual, pinned, overridden, and assigned days were left unchanged.')
  }

  const togglePinDay = () => {
    if (pinnedPlans[date]) {
      setPinnedPlans((current) => {
        const next = { ...current }
        delete next[date]
        return next
      })
      setDayOverrides((current) => {
        const next = { ...current }
        delete next[date]
        return next
      })
      setRecommendationRuns((current) => {
        const next = { ...current }
        delete next[date]
        return next
      })
      showSuccess('Day unlocked. Its saved variation was cleared so it can be recommended again.')
      return
    }

    setPinnedPlans((current) => {
      return { ...current, [date]: plan }
    })
    showSuccess('Day pinned and saved on this device.')
  }

  const saveMuscleFocus = (muscles: string[]) => {
    if (!canChangeDayMuscleFocus(plan, Boolean(selectedGroup), Boolean(groupAssignment))) return
    const focusedPlan = focusPlanOnMuscles(plan, muscles, catalog, muscleFocusCatalog)
    setPinnedPlans((current) => ({ ...current, [date]: focusedPlan }))
    setMuscleFocusOpen(false)
    showSuccess(`Day updated to focus on ${muscles.join(', ')} and saved on this device.`)
  }

  const toggleDayRecommendation = () => {
    if (groupAssignment) {
      setGroupAssignments((current) => current.filter((assignment) => assignment.id !== groupAssignment.id))
      setPinnedPlans((current) => ({
        ...current,
        [date]: {
          date,
          emphasis: 'No workout today',
          warmup: [],
          mainBlocks: [],
          finisher: [],
        },
      }))
      setDayOverrides((current) => {
        const next = { ...current }
        delete next[date]
        return next
      })
      setRecommendationRuns((current) => {
        const next = { ...current }
        delete next[date]
        return next
      })
      showSuccess('Group assignment cleared. No workout is scheduled for this date.')
      return
    }
    if (manualDateOptOut) {
      setPinnedPlans((current) => {
        const next = { ...current }
        delete next[date]
        return next
      })
      setDayOverrides((current) => {
        const next = { ...current }
        delete next[date]
        return next
      })
      setRecommendationRuns((current) => {
        const next = { ...current }
        delete next[date]
        return next
      })
      showSuccess(manualRecommendation
        ? 'Date override removed; this weekday’s Manual rule still applies.'
        : 'Recommendation restored for this date.')
      return
    }

    setPinnedPlans((current) => ({
      ...current,
      [date]: {
        date,
        emphasis: 'No workout today',
        warmup: [],
        mainBlocks: [],
        finisher: [],
      },
    }))
    setDayOverrides((current) => {
      const next = { ...current }
      delete next[date]
      return next
    })
    setRecommendationRuns((current) => {
      const next = { ...current }
      delete next[date]
      return next
    })
    showSuccess('Automatic recommendation removed for this date only.')
  }

  const saveManualWorkout = (workout: SessionPlan) => {
    if (groupAssignment) return
    setPinnedPlans((current) => ({ ...current, [date]: workout }))
    setDayOverrides((current) => {
      const next = { ...current }
      delete next[date]
      return next
    })
    setRecommendationRuns((current) => {
      const next = { ...current }
      delete next[date]
      return next
    })
    setManualWorkoutOpen(false)
    showSuccess('Manual workout saved for this date.')
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">YOUR CREW, YOUR PACE</p>
          <h1>Team Workout Buddy</h1>
          <p className="header-caption">One plan. Room for everybody.</p>
        </div>
        <div className="header-mark" aria-hidden="true">TW</div>
      </header>

      <nav className="tab-bar" aria-label="Main navigation">
        {([
          ['team', 'Team Setup'],
          ['plan', 'Workout Planner'],
          ['library', 'Library'],
          ['recap', 'Check-In & Recap'],
        ] as const).map(([id, label]) => (
          <button
            className={`tab-button ${tab === id ? 'selected' : ''}`}
            key={id}
            type="button"
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {notice && (
        <div className={`notice ${notice.tone}`} role="status">
          <span>{notice.text}</span>
          <button type="button" className="icon-button" aria-label="Dismiss message" onClick={() => setNotice(null)}>×</button>
        </div>
      )}

      <main>
        {tab === 'team' && (
          <section className="page-section" aria-labelledby="team-title">
            <CloudSyncPanel
              settings={team.settings}
              onConnected={connectCloudRepository}
              onDisconnected={disconnectCloudRepository}
            />
            <div className="section-heading">
              <div>
                <p className="eyebrow">THE PEOPLE</p>
                <h2 id="team-title">Set up your team</h2>
              </div>
              <span className="count-pill">{team.roster.length} / 16 people</span>
            </div>

            <BuddyGroupsManager
              groups={buddyGroups}
              members={team.roster}
              teamSettings={team.settings}
              assignments={groupAssignments}
              catalog={catalog}
              onCreate={createBuddyGroup}
              onAddMember={addTeammateToGroup}
              onUpdate={updateBuddyGroup}
              onDelete={deleteBuddyGroup}
              onAssign={(groupId) => setAssignGroupId(groupId)}
            />
            <div className="panel teammate-management">
              <div>
                <h3>Teammates</h3>
                <p className="muted">{team.roster.length} / 16 people. Create groups first, then add teammates to one or more groups.</p>
              </div>
              <button className="button secondary" type="button" onClick={() => setTeammateManagerOpen(true)}>
                Manage teammates
              </button>
            </div>
            {teammateManagerOpen && (
              <TeammateManagerModal
                members={team.roster}
                onAdd={addMember}
                onClose={() => setTeammateManagerOpen(false)}
                onChange={updateMember}
                onRemove={removeRosterMember}
              />
            )}
            {assignGroupId && buddyGroups.some((group) => group.id === assignGroupId) && (
              <AssignWorkoutModal
                group={buddyGroups.find((group) => group.id === assignGroupId)!}
                catalog={catalog}
                teamSettings={team.settings}
                dayOverrides={variationCounts}
                preferencesByMember={plannerPreferences}
                members={team.roster.filter((member) => buddyGroups.find((group) => group.id === assignGroupId)?.memberIds.includes(member.id))}
                recentCheckIns={logs}
                initialDate={date}
                onClose={() => setAssignGroupId(null)}
                onSave={saveGroupAssignment}
              />
            )}

            <div className="panel">
              <p className="eyebrow">TAKE YOUR TEAM WITH YOU</p>
              <h3>Invite or back up</h3>
              <p className="muted">JSON backups include day variations, video links, custom groups, and workout assignments. Invite links share the roster and settings; check-ins stay on each device.</p>
              <div className="button-row">
                <button className="button primary" type="button" onClick={copyInvite}>Copy Invite Link</button>
                <button className="button secondary" type="button" onClick={exportTeam}>Export JSON</button>
                <label className="button secondary file-button">
                  Import JSON
                  <input type="file" accept="application/json,.json" onChange={(event) => void importTeam(event)} />
                </label>
              </div>
            </div>
          </section>
        )}

        {tab === 'library' && (
          <section className="page-section" aria-labelledby="library-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">YOUR MOVEMENT MENU</p>
                <h2 id="library-title">Exercise library</h2>
                <p className="muted">{catalog.length} exercises · search, filter, and preview movements</p>
              </div>
            </div>
            <div className="panel library-tools">
              <label className="field">
                <span>Search exercises</span>
                <input value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} placeholder="Name, muscle, cue…" />
              </label>
              <div className="field-grid">
                <label className="field">
                  <span>Pattern</span>
                  <select value={patternFilter} onChange={(event) => setPatternFilter(event.target.value as Pattern | 'all')}>
                    <option value="all">All patterns</option>
                    {PATTERNS.map((pattern) => <option value={pattern} key={pattern}>{PATTERN_LABEL[pattern]}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>Equipment</span>
                  <select value={equipmentFilter} onChange={(event) => setEquipmentFilter(event.target.value as Member['equipment'] | 'all')}>
                    <option value="all">All equipment</option>
                    {EQUIPMENT_LEVELS.map((equipment) => <option value={equipment} key={equipment}>{EQUIPMENT_LABEL[equipment]}</option>)}
                  </select>
                </label>
              </div>
              <div className="library-toolbar-actions">
                <button className="button primary" type="button" onClick={() => editExercise()}>+ Add Exercise</button>
                <button className="button secondary" type="button" onClick={exportLibrary}>Export Library JSON</button>
                <label className="button secondary file-button">
                  Import Library JSON
                  <input type="file" accept="application/json,.json" onChange={(event) => void importLibrary(event)} />
                </label>
              </div>
            </div>
            {libraryExercises.length === 0 ? (
              <p className="empty-state">No exercises match these filters. Try another search or add a custom movement.</p>
            ) : (
              <div className="library-list">
                {libraryExercises.map((exercise) => (
                  <LibraryExerciseCard
                    key={exercise.id}
                    exercise={exercise}
                    youtubeUrl={youtubeLinks[exercise.id] ?? primaryYoutubeUrl(exercise)}
                    onSuggestVideo={() => setVideoSuggestionExercise(exercise)}
                    onEdit={() => editExercise(exercise)}
                    onEditVideo={() => setYoutubeExercise(exercise)}
                    onClone={() => cloneExercise(exercise)}
                    onDelete={() => {
                      if (exercise.source === 'custom') deleteLibraryExercise(exercise.id)
                    }}
                  />
                ))}
              </div>
            )}
            {exerciseDraft && (
              <ExerciseEditorModal
                exercise={exerciseDraft}
                onClose={() => setExerciseDraft(null)}
                onSave={saveLibraryExercise}
              />
            )}
            {youtubeExercise && (
              <YoutubeLinkModal
                exercise={youtubeExercise}
                currentUrl={youtubeLinks[youtubeExercise.id] ?? youtubeExercise.youtubeUrl ?? ''}
                onClose={() => setYoutubeExercise(null)}
                onSave={(url) => saveExerciseVideo(youtubeExercise, url)}
              />
            )}
            {videoSuggestionExercise && (
              <YoutubeSuggestionModal
                exercise={videoSuggestionExercise}
                currentPrimaryUrl={primaryYoutubeUrl(videoSuggestionExercise)}
                onClose={() => setVideoSuggestionExercise(null)}
                onPreviewLocal={(url) => {
                  setYoutubeLinks((current) => ({ ...current, [videoSuggestionExercise.id]: url }))
                  setVideoSuggestionExercise(null)
                  showSuccess('Video preview saved only in this browser.')
                }}
              />
            )}
          </section>
        )}

        {tab === 'plan' && (
          <section className="page-section" aria-labelledby="plan-title">
            <div className="disclaimer">
              <strong>Move in a way that feels right for you.</strong>
              <span>This general fitness plan is not medical advice. Skip anything that causes pain and consult a qualified professional with health concerns.</span>
            </div>

            <div className="section-heading plan-heading">
              <div>
                <p className="eyebrow">{plannerSettings.durationMinutes} MIN · {FOCUS_LABEL[plannerSettings.focus].toUpperCase()}</p>
                <h2 id="plan-title">Workout planner</h2>
                <p className="muted">{plan.emphasis}</p>
              </div>
              <div className="date-controls">
                <button className="icon-button date-arrow" type="button" aria-label="Previous day" onClick={() => changeDate(-1)}>‹</button>
                <input
                  aria-label="Plan date"
                  type="date"
                  value={date}
                  onChange={(event) => {
                    if (/^\d{4}-\d{2}-\d{2}$/u.test(event.target.value)) setDate(event.target.value)
                  }}
                />
                <button className="icon-button date-arrow" type="button" aria-label="Next day" onClick={() => changeDate(1)}>›</button>
              </div>
            </div>

            {buddyGroups.length > 0 && (
              <div className="group-filter" aria-label="Filter plan by buddy group">
                {buddyGroups.map((group) => {
                const hasMembers = group.memberIds.some((id) => team.roster.some((member) => member.id === id))
                return (
                  <button
                    type="button"
                    className={`member-pill ${selectedGroupId === group.id ? 'selected' : ''}`}
                    key={group.id}
                    disabled={!hasMembers}
                    onClick={() => selectPlanGroup(group.id)}
                  >
                    {group.name}
                  </button>
                )
                })}
              </div>
            )}

            <div className="member-switcher" aria-label="Choose a teammate">
              {visibleMembers.map((member) => (
                <button
                  type="button"
                  className={`member-pill ${activeMemberId === member.id ? 'selected' : ''}`}
                  key={member.id}
                  onClick={() => setActiveMemberId(member.id)}
                >
                  {member.name}
                </button>
              ))}
            </div>
            {selectedGroup && (
              <p className="muted group-safety-note">
                {selectedGroup.name} uses shared workout settings. {WEEKDAY_NAMES[weekdayForDate(date)]} is {equipmentLimitForDate ? `capped at ${EQUIPMENT_LABEL[equipmentLimitForDate]}` : 'using each teammate’s equipment setting'}; teammate profiles can still be more restrictive. Personal swaps and preferences are off in group mode.
              </p>
            )}

            {selectedGroup && groupAssignment && (
              <div className="panel assignment-banner">
                <div>
                  <p className="eyebrow">SHARED WORKOUT · {selectedGroup.name}</p>
                  <h3>{groupAssignment.workoutTitle}</h3>
                  {groupAssignment.note && <p className="muted">{groupAssignment.note}</p>}
                  {planSlots.length !== groupAssignment.exerciseIds.length && (
                    <p className="warning-text">Some assigned exercises are no longer in the library and were skipped.</p>
                  )}
                  <p className="muted">Each teammate still gets individual equipment, joint-safety, and avoid checks.</p>
                </div>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => void copyText(
                    [
                      `${selectedGroup.name} · ${groupAssignment.workoutTitle} · ${formatLongDate(date)}`,
                      ...groupAssignment.exerciseIds.map((id, index) => {
                        const exercise = catalog.find((item) => item.id === id)
                        return exercise ? `${index + 1}. ${exercise.name}` : null
                      }).filter((line): line is string => line !== null),
                      groupAssignment.note ? `Note: ${groupAssignment.note}` : '',
                    ].filter(Boolean).join('\n'),
                    'Group assignment copied for sharing.',
                  )}
                >
                  Copy Group Assignment
                </button>
              </div>
            )}

            <section className="week-planner panel" aria-label="Seven day workout planner">
              <div className="week-header">
                <div>
                  <p className="eyebrow">7-DAY OUTLOOK · {plannerSettings.daysPerWeek} SESSIONS / WEEK</p>
                  <h3>Week plan</h3>
                </div>
                <button className="button secondary week-copy" type="button" onClick={() => void copyText(weekSummary, 'Week plan copied for your group chat.')}>
                  Copy Week Plan
                </button>
              </div>
              {selectedGroup && !groupScheduleReady && (
                <div className="group-schedule-prompt" role="status">
                  <span>Choose exactly {plannerSettings.daysPerWeek} workout days for {selectedGroup.name} before its week plan can be displayed.</span>
                  <button className="text-button" type="button" onClick={() => setTab('team')}>Set workout days</button>
                </div>
              )}
              <div className="week-navigation" aria-label="Change selected workout day">
                <button className="button secondary" type="button" onClick={() => changeDate(-1)}>
                  ← Previous day
                </button>
                <time dateTime={date}>{formatLongDate(date)}</time>
                <button className="button secondary" type="button" onClick={() => changeDate(1)}>
                  Next day →
                </button>
              </div>
              <div className="week-strip">
                {weekDays.map((day) => (
                  <button
                    className={`week-day ${day.date === date ? 'selected' : ''} ${day.status} ${day.pinned ? 'pinned' : ''}`}
                    type="button"
                    key={day.date}
                    aria-current={day.date === date ? 'date' : undefined}
                    onClick={() => setDate(day.date)}
                  >
                    <span className="week-day-name">{weekdayFor(day.date)}</span>
                    <strong>{day.date.slice(8, 10)}</strong>
                    <span className="week-rule">Rule: {day.ruleLabel}</span>
                    <span className="week-focus">{day.plan.emphasis}</span>
                    <span className="week-count">{day.count} moves</span>
                    <span className="week-status">
                      {day.overridden
                          ? 'Assigned'
                          : day.manualDateOptOut
                            ? 'No workout'
                            : day.plan.source === 'manual'
                              ? 'Manual'
                              : day.pinned
                                ? 'Pinned'
                                : day.plan.emphasis === 'Manual workout'
                                  ? 'Manual'
                                  : day.status === 'done'
                                    ? 'Done'
                                    : day.status === 'in-progress'
                                      ? 'In progress'
                                      : 'Planned'}
                    </span>
                  </button>
                ))}
              </div>
              <div className="week-actions">
                <button className="button primary" type="button" onClick={recommendWeek}>Recommend Week</button>
                {!manualDateOptOut && (
                  <button
                    className="button secondary"
                    type="button"
                    onClick={togglePinDay}
                    disabled={Boolean(groupAssignment) || (manualRecommendation && !pinnedPlans[date])}
                  >
                    {pinnedPlans[date] ? 'Unlock Day' : 'Pin / Lock Day'}
                  </button>
                )}
                {(groupAssignment || (!manualRecommendation || manualDateOptOut || savedManualPlan)) && (
                  <button className="button secondary" type="button" onClick={toggleDayRecommendation}>
                    {manualDateOptOut ? 'Restore Recommendation' : 'Clear Workout Today'}
                  </button>
                )}
                {(!groupAssignment && (manualDateOptOut || manualRecommendation || savedManualPlan)) && (
                  <button className="button secondary" type="button" onClick={() => setManualWorkoutOpen(true)}>
                    {savedManualPlan ? 'Edit Manual Workout' : 'Add Workout Manually'}
                  </button>
                )}
                <button
                  className="button secondary regenerate-button"
                  type="button"
                  onClick={regenerateDay}
                  disabled={Boolean(groupAssignment) || manualRecommendation || manualDateOptOut}
                >
                  Regenerate / Override Day
                </button>
                {canFocusDay && (
                  <button className="button secondary" type="button" onClick={() => setMuscleFocusOpen(true)}>
                    Change muscle focus
                  </button>
                )}
              </div>
              <p className="muted action-help">
                {groupAssignment
                  ? 'This day uses the group’s shared assignment. Clear Workout Today removes the assignment and leaves this date empty.'
                  : manualDateOptOut
                    ? 'Automatic recommendation is off for this date only. Restore it to generate a workout again.'
                  : savedManualPlan
                    ? 'This manual workout is saved on this device. Edit it here or regenerate to replace it with an automatic plan.'
                  : manualRecommendation
                    ? 'This weekday is set to Manual. It will stay empty unless a workout is assigned or you choose another rule.'
                  : pinnedPlans[date]
                    ? 'This day is pinned. Regenerate / Override replaces it with a new variation; Unlock Day returns it to automatic recommendations.'
                    : 'Pin / Lock keeps this exact plan when you recommend the week again. Regenerate saves and pins the next plan variation for this date.'}
              </p>
              {(variationCounts[date] ?? 0) > 0 && (
                <span className="override-caption">Local variation {variationCounts[date]} · saved on this device</span>
              )}
              {weekRecommendation.conflicts.length > 0 && (
                <div className="recommendation-conflicts" role="status">
                  {weekRecommendation.conflicts.map((conflict) => <p key={conflict}>{conflict}</p>)}
                </div>
              )}
            </section>

            {timerSeconds > 0 && (
              <div className="timer-banner" role="timer">
                <span>Rest timer</span>
                <strong>{formatClock(timerSeconds)}</strong>
                <button type="button" className="text-button" onClick={() => setTimerRunning((running) => !running)}>{timerRunning ? 'Pause' : 'Resume'}</button>
                <button type="button" className="text-button" onClick={() => { setTimerRunning(false); setTimerSeconds(0) }}>End</button>
              </div>
            )}

            {activeMember && planMember && (
              <>
            {planSlots.length === 0 ? (
              <p className="empty-state">
                {plan.emphasis === 'Rest day'
                  ? 'Rest day — recover, or use this time for an easy walk if that feels right.'
                  : plan.emphasis === 'No workout today'
                    ? 'The recommendation was removed for this date only. Restore it above to generate a workout again.'
                  : plan.emphasis === 'Manual workout'
                    ? 'Automatic recommendations are off for this weekday. The plan stays empty until a workout is assigned.'
                    : 'No exercises are available for this plan. Review the exercise exclusions or safety settings.'}
              </p>
            ) : (
            <div className="plan-sections">
              <PlanSection
                title="Warm-up"
                section="warmup"
                slots={plan.warmup}
                date={date}
                catalog={catalog}
                excludedExerciseIds={plannerSettings.excludedExerciseIds ?? []}
                member={planMember}
                reasonsBySlot={reasonsBySlot}
                preferencesByMember={plannerPreferences}
                onPreferenceChange={(exerciseId, preference) => setExercisePreference(activeMember.id, exerciseId, preference)}
                allowPersonalCustomizations={!selectedGroup}
                onSwap={setSwapSlot}
                onCheck={(key, checked, rest) => { if (key) toggleCheck(key); if (checked) startRest(rest) }}
                checks={checks}
                swaps={swaps}
                youtubeLinks={youtubeLinks}
                onEditYoutube={setYoutubeExercise}
                settings={plannerSettings}
              />
              {plan.mainBlocks.map((block) => (
                <PlanSection
                  key={block.id}
                  title={block.title}
                  section="main"
                  slots={block.items}
                  date={date}
                  catalog={catalog}
                  excludedExerciseIds={plannerSettings.excludedExerciseIds ?? []}
                  member={planMember}
                  reasonsBySlot={reasonsBySlot}
                  preferencesByMember={plannerPreferences}
                  onPreferenceChange={(exerciseId, preference) => setExercisePreference(activeMember.id, exerciseId, preference)}
                  allowPersonalCustomizations={!selectedGroup}
                  onSwap={setSwapSlot}
                  onCheck={(key, checked, rest) => { if (key) toggleCheck(key); if (checked) startRest(rest) }}
                  checks={checks}
                  swaps={swaps}
                  youtubeLinks={youtubeLinks}
                  onEditYoutube={setYoutubeExercise}
                  settings={plannerSettings}
                />
              ))}
              <PlanSection
                title="Finisher"
                section="finisher"
                slots={plan.finisher}
                date={date}
                catalog={catalog}
                excludedExerciseIds={plannerSettings.excludedExerciseIds ?? []}
                member={planMember}
                reasonsBySlot={reasonsBySlot}
                preferencesByMember={plannerPreferences}
                onPreferenceChange={(exerciseId, preference) => setExercisePreference(activeMember.id, exerciseId, preference)}
                allowPersonalCustomizations={!selectedGroup}
                onSwap={setSwapSlot}
                onCheck={(key, checked, rest) => { if (key) toggleCheck(key); if (checked) startRest(rest) }}
                checks={checks}
                swaps={swaps}
                youtubeLinks={youtubeLinks}
                onEditYoutube={setYoutubeExercise}
                settings={plannerSettings}
              />
            </div>
            )}
            <button className="button secondary wide-button" type="button" onClick={() => setTab('recap')}>Go to check-in →</button>
            {swapSlot && (
              <SwapModal
                slot={swapSlot}
                member={planMember}
                catalog={catalog}
                excludedExerciseIds={plannerSettings.excludedExerciseIds ?? []}
                preferences={preferencesByMember[activeMember.id] ?? {}}
                onPreferenceChange={(exerciseId, preference) => setExercisePreference(activeMember.id, exerciseId, preference)}
                onClose={() => setSwapSlot(null)}
                onSelect={(exerciseId) => {
                  setSwap(date, activeMember.id, swapSlot.slotId, exerciseId)
                  setSwapSlot(null)
                }}
              />
            )}
            {youtubeExercise && (
              <YoutubeLinkModal
                exercise={youtubeExercise}
                currentUrl={youtubeLinks[youtubeExercise.id] ?? youtubeExercise.youtubeUrl ?? ''}
                onClose={() => setYoutubeExercise(null)}
                onSave={(url) => saveExerciseVideo(youtubeExercise, url)}
              />
            )}
              </>
            )}
            {!activeMember && (
              <div className="empty-state">
                <p>No teammates yet. Add someone in Team Setup to see an individualized workout.</p>
                <button className="button primary" type="button" onClick={() => setTab('team')}>Set up your team</button>
              </div>
            )}
            {manualWorkoutOpen && !groupAssignment && (
              <ManualWorkoutModal
                date={date}
                catalog={catalog}
                initialPlan={savedManualPlan}
                onClose={() => setManualWorkoutOpen(false)}
                onSave={saveManualWorkout}
              />
            )}
            {muscleFocusOpen && canFocusDay && (
              <MuscleFocusModal
                key={date}
                initialMuscles={plan.focusMuscles ?? primaryMuscles(plan, catalog)}
                catalog={muscleFocusCatalog}
                onClose={() => setMuscleFocusOpen(false)}
                onApply={saveMuscleFocus}
              />
            )}
          </section>
        )}

        {tab === 'recap' && (
          <section className="page-section" aria-labelledby="recap-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">AFTER THE LAST REP</p>
                <h2 id="recap-title">Check in & recap</h2>
                <p className="muted">{formatLongDate(date)}{activeMember ? ` · ${activeMember.name}` : ''}</p>
              </div>
              <button className="icon-button" type="button" aria-label="Previous day" onClick={() => changeDate(-1)}>‹</button>
            </div>
            <div className="member-switcher" aria-label="Choose a teammate">
              {team.roster.map((member) => (
                <button
                  type="button"
                  className={`member-pill ${activeMemberId === member.id ? 'selected' : ''}`}
                  key={member.id}
                  onClick={() => setActiveMemberId(member.id)}
                >
                  {member.name}
                </button>
              ))}
            </div>
            {activeMember ? (
              <CheckInForm
                key={`${date}|${activeMember.id}`}
                date={date}
                member={activeMember}
                existing={activeLog}
                onSave={(entry) => {
                  saveLog(entry)
                  showSuccess(`Check-in saved for ${activeMember.name}.`)
                }}
              />
            ) : (
              <p className="empty-state">Add a teammate in Team Setup before logging an individual check-in.</p>
            )}

            <div className="panel recap-panel">
              <p className="eyebrow">SHARE THE WIN</p>
              <h3>Group chat recap</h3>
              <p className="muted">
                Copies today’s workout and every teammate’s completion, RPE, soreness, and check-in note to your clipboard. Paste it into a group chat; no message is sent automatically.
              </p>
              <button className="button primary wide-button" type="button" disabled={team.roster.length === 0} onClick={() => void copyText(recapText, 'Group chat recap copied.')}>Copy Group Chat Recap</button>
            </div>

            <div className="history-heading">
              <h3>Recent check-ins</h3>
              <p className="muted">Saved on this device only.</p>
            </div>
            {logs.length === 0 ? (
              <p className="empty-state">Your check-ins will show up here after your first workout.</p>
            ) : (
              <div className="history-list">
                {logs.slice(0, 12).map((log) => <HistoryCard key={log.id} log={log} />)}
              </div>
            )}
            <p className="backup-note">Keep a backup: check-ins live only in this browser on this device. Export your team roster separately from Team Setup.</p>
          </section>
        )}
      </main>
      <footer className="app-footer">Made for showing up together <span aria-hidden="true">✳</span></footer>
    </div>
  )
}

function CheckInForm({
  date,
  member,
  existing,
  onSave,
}: {
  date: string
  member: Member
  existing?: SessionLog
  onSave: (entry: Omit<SessionLog, 'id' | 'savedAt'>) => void
}) {
  const [completed, setCompleted] = useState(existing?.completed ?? false)
  const [rpe, setRpe] = useState(existing?.rpe ?? 5)
  const [soreness, setSoreness] = useState(existing?.soreness ?? 1)
  const [note, setNote] = useState(existing?.note ?? '')

  return (
    <div className="panel checkin-panel">
      <p className="eyebrow">YOUR CHECK-IN</p>
      <h3>How did it feel?</h3>
      <label className="complete-toggle">
        <input type="checkbox" checked={completed} onChange={(event) => setCompleted(event.target.checked)} />
        <span>I completed this workout</span>
      </label>
      <div className="rating-grid">
        <label className="field">
          <span>Effort · RPE ({rpe}/10)</span>
          <input type="range" min="1" max="10" value={rpe} onChange={(event) => setRpe(Number(event.target.value))} />
          <span className="range-hint"><span>Easy</span><span>Very hard</span></span>
        </label>
        <label className="field">
          <span>Soreness ({soreness}/5)</span>
          <input type="range" min="1" max="5" value={soreness} onChange={(event) => setSoreness(Number(event.target.value))} />
          <span className="range-hint"><span>None</span><span>A lot</span></span>
        </label>
      </div>
      <label className="field">
        <span>Note (optional)</span>
        <textarea maxLength={500} rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Anything you want to remember?" />
      </label>
      <button
        className="button primary wide-button"
        type="button"
        onClick={() => onSave({
          date,
          memberId: member.id,
          memberName: member.name,
          completed,
          rpe,
          soreness,
          note: note.trim(),
        })}
      >
        Save check-in
      </button>
    </div>
  )
}

function updateWeekdayFocus(
  current: WeekdayFocusMap | undefined,
  weekday: Weekday,
  rule: WeekdayFocusRule | undefined,
): WeekdayFocusMap {
  const next = { ...current }
  if (rule === undefined) delete next[weekday]
  else next[weekday] = rule
  return next
}

function updateWeekdayEquipment(
  current: WeekdayEquipmentMap | undefined,
  weekday: Weekday,
  equipment: Equipment | undefined,
): WeekdayEquipmentMap | undefined {
  const next = { ...current }
  if (equipment === undefined) delete next[weekday]
  else next[weekday] = equipment
  return Object.keys(next).length > 0 ? next : undefined
}

function RecommendationRuleEditor({
  weekdayFocus,
  excludedExerciseIds,
  catalog,
  allowInherit = false,
  onWeekdayFocusChange,
  onExcludedExerciseIdsChange,
}: {
  weekdayFocus: WeekdayFocusMap
  excludedExerciseIds: string[]
  catalog: readonly Exercise[]
  allowInherit?: boolean
  onWeekdayFocusChange: (weekday: Weekday, rule: WeekdayFocusRule | undefined) => void
  onExcludedExerciseIdsChange: (ids: string[]) => void
}) {
  return (
    <div className="recommendation-rule-editor">
      <div>
        <p className="eyebrow">WEEKLY RECOMMENDATION RULES</p>
        <div className="weekday-focus-grid">
          {WEEKDAYS.map((weekday) => (
            <label className="field weekday-focus-field" key={weekday}>
              <span>{weekday.toUpperCase()}</span>
              <select
                value={weekdayFocus[weekday] ?? (allowInherit ? 'inherit' : 'auto')}
                onChange={(event) => onWeekdayFocusChange(
                  weekday,
                  event.target.value === 'inherit'
                    ? undefined
                    : event.target.value as WeekdayFocusRule,
                )}
              >
                {allowInherit && <option value="inherit">Use team</option>}
                {WEEKDAY_FOCUS_RULES.map((rule) => (
                    <option value={rule} key={rule}>
                      {rule === 'manual' ? 'manual · no recommendation' : rule.replaceAll('_', ' ')}
                    </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
      <details className="movement-exclusion-picker">
        <summary>Excluded exercises · {excludedExerciseIds.length}</summary>
        <p className="muted">These are movement exclusions, separate from a teammate’s equipment and joint-safety restrictions.</p>
        <div className="movement-exclusion-list">
          {catalog.map((exercise) => (
            <label className="joint-option" key={exercise.id}>
              <input
                type="checkbox"
                checked={excludedExerciseIds.includes(exercise.id)}
                onChange={(event) => onExcludedExerciseIdsChange(
                  event.target.checked
                    ? [...excludedExerciseIds, exercise.id]
                    : excludedExerciseIds.filter((id) => id !== exercise.id),
                )}
              />
              {exercise.name}
            </label>
          ))}
        </div>
      </details>
    </div>
  )
}

function BuddyGroupsManager({
  groups,
  members,
  teamSettings,
  assignments,
  catalog,
  onCreate,
  onAddMember,
  onUpdate,
  onDelete,
  onAssign,
}: {
  groups: BuddyGroup[]
  members: Member[]
  teamSettings: TeamSettings
  assignments: GroupAssignment[]
  catalog: readonly Exercise[]
  onCreate: () => void
  onAddMember: (groupId: string) => void
  onUpdate: (groupId: string, patch: Partial<BuddyGroup>) => void
  onDelete: (groupId: string) => void
  onAssign: (groupId: string) => void
}) {
  return (
    <section className="buddy-groups" aria-labelledby="groups-title">
      <div className="section-heading compact">
        <div>
          <p className="eyebrow">SMALLER CREWS</p>
          <h3 id="groups-title">Buddy groups</h3>
        </div>
        <button className="button secondary" type="button" onClick={onCreate} disabled={groups.length >= 32}>
          + New group
        </button>
      </div>
      {groups.length === 0 ? (
        <p className="empty-state">Create a buddy group first, then add teammates and choose its workout days.</p>
      ) : (
        <div className="group-list">
          {groups.map((group) => {
            const existingAssignments = assignments.filter((assignment) => assignment.groupId === group.id)
            const sessionsPerWeek = group.daysPerWeek ?? teamSettings.daysPerWeek
            const selectedTrainingDays = group.trainingDays ?? []
            const equipmentDays = sessionsPerWeek === 7 ? WEEKDAYS : selectedTrainingDays
            const scheduleReady = trainingDaysForGroup(group, teamSettings.daysPerWeek) !== null
            return (
              <article className="panel group-card" key={group.id}>
                <div className="group-card-heading">
                  <label className="field">
                    <span>Group name</span>
                    <input
                      value={group.name}
                      maxLength={60}
                      onChange={(event) => onUpdate(group.id, { name: event.target.value })}
                    />
                  </label>
                  <button className="text-button remove-button" type="button" onClick={() => onDelete(group.id)}>
                    Delete
                  </button>
                </div>
                <div className="field-grid">
                  <label className="field">
                    <span>Sessions per week override</span>
                    <select
                      value={group.daysPerWeek ?? ''}
                      onChange={(event) => onUpdate(group.id, {
                        daysPerWeek: event.target.value ? Number(event.target.value) : undefined,
                      })}
                    >
                      <option value="">Use team schedule</option>
                      {[2, 3, 4, 5, 6, 7].map((days) => <option value={days} key={days}>{days} days</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Focus override</span>
                    <select
                      value={group.focus ?? ''}
                      onChange={(event) => onUpdate(group.id, {
                        focus: event.target.value ? event.target.value as BuddyGroup['focus'] : undefined,
                      })}
                    >
                      <option value="">Use team focus</option>
                      {FOCUS_OPTIONS.map((focus) => <option value={focus} key={focus}>{FOCUS_LABEL[focus]}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Session length override</span>
                    <select
                      value={group.durationMinutes ?? ''}
                      onChange={(event) => onUpdate(group.id, {
                        durationMinutes: event.target.value
                          ? Number(event.target.value) as (typeof DURATIONS)[number]
                          : undefined,
                      })}
                    >
                      <option value="">Use team duration</option>
                      {DURATIONS.map((minutes) => <option value={minutes} key={minutes}>{minutes} minutes</option>)}
                    </select>
                  </label>
                </div>
                {sessionsPerWeek < 7 && (
                  <fieldset className="group-training-days">
                    <legend>Workout days · Choose {sessionsPerWeek}</legend>
                    <p className="muted">The planner will show only the selected days for this group.</p>
                    <div className="group-training-day-options">
                      {WEEKDAYS.map((weekday) => {
                        const checked = selectedTrainingDays.includes(weekday)
                        const limitReached = selectedTrainingDays.length >= sessionsPerWeek
                        return (
                          <label className="group-member-option" key={weekday}>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!checked && limitReached}
                              onChange={(event) => onUpdate(group.id, {
                                trainingDays: event.target.checked
                                  ? [...selectedTrainingDays, weekday]
                                  : selectedTrainingDays.filter((day) => day !== weekday),
                              })}
                            />
                            {WEEKDAY_NAMES[weekday]}
                          </label>
                        )
                      })}
                    </div>
                    <span className={`schedule-selection-count ${selectedTrainingDays.length === sessionsPerWeek ? 'complete' : ''}`}>
                      {selectedTrainingDays.length} of {sessionsPerWeek} selected
                    </span>
                  </fieldset>
                )}
                <fieldset className="group-training-days group-equipment-days">
                  <legend>Equipment by workout day</legend>
                  <p className="muted">Set the day’s maximum equipment. A teammate’s own profile can still be more restrictive.</p>
                  {equipmentDays.length === 0 ? (
                    <p className="muted">Choose workout days above to set their equipment.</p>
                  ) : (
                    <div className="group-training-day-options">
                      {equipmentDays.map((weekday) => (
                        <label className="field" key={weekday}>
                          <span>{WEEKDAY_NAMES[weekday]}</span>
                          <select
                            value={group.weekdayEquipment?.[weekday] ?? ''}
                            onChange={(event) => onUpdate(group.id, {
                              weekdayEquipment: updateWeekdayEquipment(
                                group.weekdayEquipment,
                                weekday,
                                event.target.value ? event.target.value as Equipment : undefined,
                              ),
                            })}
                          >
                            <option value="">Use teammate equipment</option>
                            <option value="bodyweight">Bodyweight only</option>
                            <option value="dumbbells">Dumbbells</option>
                            <option value="full_gym">Full gym</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>
                <RecommendationRuleEditor
                  weekdayFocus={group.weekdayFocus ?? {}}
                  excludedExerciseIds={group.excludedExerciseIds ?? []}
                  catalog={catalog}
                  allowInherit
                  onWeekdayFocusChange={(weekday, rule) => onUpdate(group.id, {
                    weekdayFocus: updateWeekdayFocus(group.weekdayFocus, weekday, rule),
                  })}
                  onExcludedExerciseIdsChange={(ids) => onUpdate(group.id, { excludedExerciseIds: ids })}
                />
                <fieldset className="group-members">
                  <legend>People in this group · {group.memberIds.length}</legend>
                  {members.length === 0 ? (
                    <p className="muted">No teammates yet. Add the first teammate to this group.</p>
                  ) : members.map((member) => (
                    <label className="group-member-option" key={member.id}>
                      <input
                        type="checkbox"
                        checked={group.memberIds.includes(member.id)}
                        onChange={(event) => onUpdate(group.id, {
                          memberIds: event.target.checked
                            ? [...group.memberIds, member.id]
                            : group.memberIds.filter((id) => id !== member.id),
                        })}
                      />
                      {member.name}
                    </label>
                  ))}
                  <button
                    className="button secondary add-group-member"
                    type="button"
                    disabled={members.length >= 16}
                    onClick={() => onAddMember(group.id)}
                  >
                    + Add teammate
                  </button>
                </fieldset>
                <div className="group-assignment-actions">
                  <button
                    className="button primary"
                    type="button"
                    disabled={group.memberIds.length === 0 || !scheduleReady}
                    onClick={() => onAssign(group.id)}
                  >
                    Assign Workout
                  </button>
                  <span className="muted">
                    {!scheduleReady
                      ? 'Choose the group’s workout days first'
                      : existingAssignments.length
                      ? `${existingAssignments.length} saved ${existingAssignments.length === 1 ? 'assignment' : 'assignments'}`
                      : 'No saved assignments'}
                  </span>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

function AssignWorkoutModal({
  group,
  catalog,
  teamSettings,
  dayOverrides,
  preferencesByMember,
  members,
  recentCheckIns,
  initialDate,
  onClose,
  onSave,
}: {
  group: BuddyGroup
  catalog: readonly Exercise[]
  teamSettings: TeamSettings
  dayOverrides: DayOverrideStore
  preferencesByMember: PreferencesByMember
  members: Member[]
  recentCheckIns: SessionLog[]
  initialDate: string
  onClose: () => void
  onSave: (assignment: GroupAssignment) => void
}) {
  const [date, setDate] = useState(initialDate)
  const [source, setSource] = useState<GroupAssignment['source']>('generated')
  const [title, setTitle] = useState(`${group.name} workout`)
  const [note, setNote] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [error, setError] = useState('')
  const scheduledDays = useMemo(
    () => trainingDaysForGroup(group, teamSettings.daysPerWeek),
    [group, teamSettings.daysPerWeek],
  )
  const settings = useMemo(() => {
    const weekdayFocus: WeekdayFocusMap = {}
    for (const weekday of WEEKDAYS) {
      if (!scheduledDays?.includes(weekday)) {
        weekdayFocus[weekday] = 'rest'
        continue
      }
      const rule = group.weekdayFocus?.[weekday] ?? teamSettings.weekdayFocus?.[weekday] ?? 'auto'
      weekdayFocus[weekday] = rule === 'rest' ? 'auto' : rule
    }
    return {
      ...teamSettings,
      focus: group.focus ?? teamSettings.focus,
      durationMinutes: group.durationMinutes ?? teamSettings.durationMinutes,
      daysPerWeek: group.daysPerWeek ?? teamSettings.daysPerWeek,
      weekdayFocus,
      excludedExerciseIds: [...new Set([
        ...(teamSettings.excludedExerciseIds ?? []),
        ...(group.excludedExerciseIds ?? []),
      ])],
    }
  }, [group, scheduledDays, teamSettings])
  const groupPreferences = Object.fromEntries(
    Object.entries(preferencesByMember).filter(([memberId]) => group.memberIds.includes(memberId)),
  )
  const generatedPlan = useMemo(
    () => recommendDayPlan({
      catalog,
      settings,
      date,
      weekdayEquipment: group.weekdayEquipment,
      members,
      preferencesByMember: groupPreferences,
      recentCheckIns,
      variation: dayOverrides[date] ?? 0,
      previousVariations: dayOverrides,
    }).plan,
    [catalog, date, dayOverrides, group.weekdayEquipment, groupPreferences, members, recentCheckIns, settings],
  )
  const generatedIds = allSlots(generatedPlan).map((slot) => slot.exerciseId)
  const safeMemberCount = group.memberIds.length

  const toggleExercise = (exerciseId: string, checked: boolean) => {
    setSelectedIds((current) => checked
      ? [...current, exerciseId]
      : current.filter((id) => id !== exerciseId))
  }

  const save = () => {
    if (!scheduledDays?.includes(weekdayForDate(date))) {
      setError('Choose a date on one of this group’s selected workout days.')
      return
    }
    const exerciseIds = source === 'generated' ? generatedIds : selectedIds
    const parsed = groupAssignmentSchema.safeParse({
      id: crypto.randomUUID(),
      groupId: group.id,
      date,
      source,
      workoutTitle: title.trim(),
      exerciseIds,
      ...(note.trim() ? { note: note.trim() } : {}),
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Choose a title and at least one exercise.')
      return
    }
    onSave(parsed.data)
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="swap-modal assignment-modal" role="dialog" aria-modal="true" aria-labelledby="assignment-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">WORKOUT ASSIGNOR · {group.name}</p>
            <h2 id="assignment-title">Assign a workout</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close assignment dialog" onClick={onClose}>×</button>
        </div>
        <div className="youtube-form">
          <label className="field">
            <span>Workout date</span>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label className="field">
            <span>Workout title</span>
            <input value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <div className="field">
            <span>Workout source</span>
            <div className="group-source-options">
              <label><input type="radio" name="assignment-source" checked={source === 'generated'} onChange={() => setSource('generated')} /> Generate for group</label>
              <label><input type="radio" name="assignment-source" checked={source === 'library'} onChange={() => setSource('library')} /> Pick from Library</label>
            </div>
          </div>
          {source === 'generated' ? (
            <p className="muted">Generated from {FOCUS_LABEL[settings.focus]} group settings. Individual safety checks still apply to all {safeMemberCount} members.</p>
          ) : (
            <fieldset className="assignment-exercises">
              <legend>Select exercises</legend>
              {catalog.map((exercise) => (
                <label key={exercise.id}>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(exercise.id)}
                    onChange={(event) => toggleExercise(exercise.id, event.target.checked)}
                  />
                  <span>{exercise.name}<small>{PATTERN_LABEL[exercise.pattern]} · {EQUIPMENT_LABEL[exercise.equipment]}</small></span>
                </label>
              ))}
            </fieldset>
          )}
          <label className="field">
            <span>Group note (optional)</span>
            <textarea rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Meet at the park, bring bands…" />
          </label>
          {error && <p className="youtube-error" role="alert">{error}</p>}
          <p className="muted">Equipment limits and excluded joints remain hard safety gates. Unsafe slots will be blocked per person.</p>
          <button className="button primary wide-button" type="button" onClick={save}>Save Assignment</button>
        </div>
      </section>
    </div>
  )
}

function ManualWorkoutModal({
  date,
  catalog,
  initialPlan,
  onClose,
  onSave,
}: {
  date: string
  catalog: readonly Exercise[]
  initialPlan?: SessionPlan
  onClose: () => void
  onSave: (plan: SessionPlan) => void
}) {
  const [title, setTitle] = useState(initialPlan?.emphasis ?? 'Manual workout')
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState(() => {
    const availableIds = new Set(catalog.map((exercise) => exercise.id))
    return initialPlan
      ? allSlots(initialPlan).map((slot) => slot.exerciseId).filter((id) => availableIds.has(id))
      : []
  })
  const [error, setError] = useState('')
  const matchingExercises = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return catalog.filter((exercise) => !query || [
      exercise.name,
      exercise.pattern,
      ...exercise.muscles,
    ].some((value) => value.toLocaleLowerCase().includes(query)))
  }, [catalog, search])

  const save = () => {
    if (!title.trim()) {
      setError('Enter a workout name.')
      return
    }
    if (selectedIds.length === 0) {
      setError('Choose at least one exercise.')
      return
    }
    const workout = manualWorkoutPlan(date, title.trim(), selectedIds, catalog)
    if (allSlots(workout).length === 0) {
      setError('The selected exercises are no longer available. Choose exercises from the current library.')
      return
    }
    onSave(workout)
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="swap-modal manual-workout-modal" role="dialog" aria-modal="true" aria-labelledby="manual-workout-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">MANUAL PLAN · {formatLongDate(date).toUpperCase()}</p>
            <h2 id="manual-workout-title">{initialPlan ? 'Edit manual workout' : 'Add a workout'}</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close manual workout editor" onClick={onClose}>×</button>
        </div>
        <div className="youtube-form">
          <p className="muted">Choose exercises from the library. Equipment and joint-safety substitutions still apply for each teammate.</p>
          <label className="field">
            <span>Workout name</span>
            <input value={title} maxLength={100} onChange={(event) => { setTitle(event.target.value); setError('') }} />
          </label>
          <label className="field">
            <span>Find exercises</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by name, pattern, or muscle"
            />
          </label>
          <p className="manual-selection-count">{selectedIds.length} exercises selected</p>
          <div className="manual-exercise-list" aria-label="Choose exercises">
            {matchingExercises.map((exercise) => (
              <label className="manual-exercise-option" key={exercise.id}>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(exercise.id)}
                  onChange={(event) => {
                    setSelectedIds((current) => event.target.checked
                      ? [...current, exercise.id]
                      : current.filter((id) => id !== exercise.id))
                    setError('')
                  }}
                />
                <span>
                  <strong>{exercise.name}</strong>
                  <small>{PATTERN_LABEL[exercise.pattern]} · {EQUIPMENT_LABEL[exercise.equipment]}</small>
                </span>
              </label>
            ))}
            {matchingExercises.length === 0 && <p className="empty-state">No exercises match that search.</p>}
          </div>
          {error && <p className="youtube-error" role="alert">{error}</p>}
          <button className="button primary wide-button" type="button" onClick={save}>
            Save Manual Workout
          </button>
        </div>
      </section>
    </div>
  )
}

function TeammateManagerModal({
  members,
  onAdd,
  onClose,
  onChange,
  onRemove,
}: {
  members: Member[]
  onAdd: () => string | null
  onClose: () => void
  onChange: (memberId: string, patch: Partial<Member>) => void
  onRemove: (memberId: string) => void
}) {
  const [error, setError] = useState('')
  const addTeammate = () => {
    if (!onAdd()) setError('A team can have up to 16 teammates.')
    else setError('')
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="swap-modal teammates-modal" role="dialog" aria-modal="true" aria-labelledby="teammate-manager-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">TEAM ROSTER</p>
            <h2 id="teammate-manager-title">Manage teammates</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close teammate manager" onClick={onClose}>×</button>
        </div>
        {members.length === 0 ? (
          <p className="empty-state">No teammates yet. Add one here or from a buddy group.</p>
        ) : (
          <div className="teammate-accordion-list">
            {members.map((member) => (
              <details className="teammate-accordion" key={member.id}>
                <summary>
                  <strong>{member.name}</strong>
                  <span>{LEVEL_LABEL[member.level]} · {EQUIPMENT_LABEL[member.equipment]}</span>
                </summary>
                <MemberEditor
                  member={member}
                  canRemove
                  onChange={(patch) => onChange(member.id, patch)}
                  onRemove={() => onRemove(member.id)}
                />
              </details>
            ))}
          </div>
        )}
        {error && <p className="youtube-error" role="alert">{error}</p>}
        <button className="button secondary wide-button" type="button" onClick={addTeammate} disabled={members.length >= 16}>
          + Add teammate
        </button>
      </section>
    </div>
  )
}

function MemberEditor({
  member,
  canRemove,
  onChange,
  onRemove,
}: {
  member: Member
  canRemove: boolean
  onChange: (patch: Partial<Member>) => void
  onRemove: () => void
}) {
  const excluded = new Set(member.excludedJoints)
  const toggleJoint = (joint: string) => {
    onChange({
      excludedJoints: excluded.has(joint)
        ? member.excludedJoints.filter((value) => value !== joint)
        : [...member.excludedJoints, joint],
    })
  }

  return (
    <article className="panel member-editor">
      <div className="member-editor-top">
        <label className="field name-field">
          <span>Name</span>
          <input value={member.name} maxLength={40} onChange={(event) => onChange({ name: event.target.value })} />
        </label>
        <button className="text-button remove-button" type="button" disabled={!canRemove} onClick={onRemove}>Remove</button>
      </div>
      <div className="field-grid">
        <label className="field">
          <span>Experience</span>
          <select value={member.level} onChange={(event) => onChange({ level: event.target.value as Member['level'] })}>
            {LEVELS.map((level) => <option value={level} key={level}>{LEVEL_LABEL[level]}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Equipment available</span>
          <select value={member.equipment} onChange={(event) => onChange({ equipment: event.target.value as Member['equipment'] })}>
            {EQUIPMENT_LEVELS.map((equipment) => <option value={equipment} key={equipment}>{EQUIPMENT_LABEL[equipment]}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="joint-fieldset">
        <legend>Skip movements involving</legend>
        <div className="joint-options">
          {JOINTS.map((joint) => (
            <label className="joint-option" key={joint}>
              <input type="checkbox" checked={excluded.has(joint)} onChange={() => toggleJoint(joint)} />
              {JOINT_LABEL[joint]}
            </label>
          ))}
        </div>
      </fieldset>
    </article>
  )
}

function PlanSection({
  title,
  section,
  slots,
  date,
  catalog,
  excludedExerciseIds,
  member,
  reasonsBySlot,
  preferencesByMember,
  onPreferenceChange,
  onSwap,
  onCheck,
  checks,
  swaps,
  youtubeLinks,
  onEditYoutube,
  settings,
  allowPersonalCustomizations,
}: {
  title: string
  section: Section
  slots: PlannedSlot[]
  date: string
  catalog: readonly Exercise[]
  excludedExerciseIds: readonly string[]
  member: Member
  reasonsBySlot: Record<string, string[]>
  preferencesByMember: PreferencesByMember
  onPreferenceChange: (exerciseId: string, preference: ExercisePreference) => void
  onSwap: (slot: PlannedSlot) => void
  onCheck: (key: string, checked: boolean, rest: number) => void
  checks: Record<string, boolean>
  swaps: Record<string, Record<string, Record<string, string>>>
  youtubeLinks: YoutubeLinkStore
  onEditYoutube: (exercise: Exercise) => void
  settings: ReturnType<typeof useAppState>['team']['settings']
  allowPersonalCustomizations: boolean
}) {
  return (
    <section className="workout-section">
      <div className="workout-section-heading">
        <h3>{title}</h3>
        <span>{slots.length} {slots.length === 1 ? 'move' : 'moves'}</span>
      </div>
      {slots.map((slot) => {
        const programmed = exerciseById(catalog, slot.exerciseId)
        if (!programmed) return null
        const resolution = resolveExercise(
          programmed,
          member,
          catalog,
          allowPersonalCustomizations ? swaps[date]?.[member.id]?.[slot.slotId] : undefined,
          preferencesByMember,
          excludedExerciseIds,
        )
        const chosen = resolution.exercise
        const videoExercise = chosen ?? programmed
        const youtubeUrl = youtubeLinks[videoExercise.id] ?? videoExercise.youtubeUrl
        const preference = preferenceFor(preferencesByMember, member.id, videoExercise.id)
        const prescription = chosen ? prescribe(chosen, member, settings, section) : null
        const sets = prescription?.sets ?? 0
        return (
          <article className={`exercise-card ${resolution.status === 'blocked' ? 'blocked-card' : ''}`} key={slot.slotId}>
            <div className="exercise-title-row">
              <div>
                <p className="exercise-category">{PATTERN_LABEL[programmed.pattern]}</p>
                <h4>{chosen?.name ?? programmed.name}</h4>
                {(reasonsBySlot[slot.slotId]?.length ?? 0) > 0 && (
                  <div className="reason-badges" aria-label="Recommendation reasons">
                    {reasonsBySlot[slot.slotId]?.slice(0, 2).map((reason) => (
                      <span className="reason-badge" key={reason} title={reason}>{reason}</span>
                    ))}
                  </div>
                )}
              </div>
              {allowPersonalCustomizations && (
                <button className="text-button swap-button" type="button" onClick={() => onSwap(slot)}>Swap</button>
              )}
            </div>
            <div className="video-actions">
              {youtubeUrl && (
                <a className="text-button" href={youtubeUrl} target="_blank" rel="noopener noreferrer">
                  Watch ↗
                </a>
              )}
              <button className="text-button" type="button" onClick={() => onEditYoutube(videoExercise)}>
                {youtubeUrl ? 'Edit video link' : 'Add video link'}
              </button>
            </div>
            {allowPersonalCustomizations && (
              <PreferenceActions
                preference={preference}
                onSet={(value) => onPreferenceChange(videoExercise.id, value)}
              />
            )}
            {youtubeUrl && <InlineYoutubePreview url={youtubeUrl} exerciseName={videoExercise.name} />}
            {resolution.status === 'blocked' || !chosen || !prescription ? (
              <div className="blocked-warning" role="alert">
                <strong>Skip this movement</strong>
                <span>{resolution.reason}</span>
              </div>
            ) : (
              <>
                {resolution.swapped && <p className="swap-reason">{resolution.reason}</p>}
                <p className="prescription"><strong>{prescription.sets} sets</strong><span>·</span><strong>{prescription.reps}</strong><span>reps / time</span></p>
                <p className="load-cue">{prescription.load}</p>
                <p className="exercise-cue">{prescription.cue}</p>
                <div className="set-checks" aria-label={`${chosen.name} sets`}>
                  {Array.from({ length: sets }, (_, index) => {
                    const key = checkKey(date, member.id, slot.slotId, index)
                    return (
                      <label className={`set-check ${checks[key] ? 'checked' : ''}`} key={key}>
                        <input
                          type="checkbox"
                          checked={checks[key] ?? false}
                          onChange={(event) => onCheck(key, event.target.checked, prescription.restSeconds)}
                        />
                        Set {index + 1}
                      </label>
                    )
                  })}
                  <button className="rest-button" type="button" onClick={() => onCheck('', true, prescription.restSeconds)}>Rest · {prescription.restSeconds}s</button>
                </div>
              </>
            )}
          </article>
        )
      })}
    </section>
  )
}

function PreferenceActions({
  preference,
  onSet,
  disabled = false,
}: {
  preference: ExercisePreference
  onSet: (value: ExercisePreference) => void
  disabled?: boolean
}) {
  return (
    <div className="preference-actions" aria-label="Exercise preference">
      <button
        className={`preference-button ${preference === 'favorite' ? 'active favorite' : ''}`}
        type="button"
        disabled={disabled}
        aria-pressed={preference === 'favorite'}
        onClick={() => onSet('favorite')}
      >
        {preference === 'favorite' ? '★ Favorite' : '☆ Favorite'}
      </button>
      <button
        className={`preference-button ${preference === 'avoid' ? 'active avoid' : ''}`}
        type="button"
        disabled={disabled}
        aria-pressed={preference === 'avoid'}
        onClick={() => onSet('avoid')}
      >
        {preference === 'avoid' ? 'Avoiding' : 'Avoid'}
      </button>
    </div>
  )
}

function LibraryExerciseCard({
  exercise,
  youtubeUrl,
  onSuggestVideo,
  onEdit,
  onEditVideo,
  onClone,
  onDelete,
}: {
  exercise: Exercise
  youtubeUrl?: string
  onSuggestVideo: () => void
  onEdit: () => void
  onEditVideo: () => void
  onClone: () => void
  onDelete: () => void
}) {
  const isCustom = exercise.source === 'custom'
  const exerciseVideoLinks = exercise.youtube_links ?? []
  return (
    <article className="panel library-exercise-card">
      <div className="library-exercise-heading">
        <div>
          <p className="exercise-category">{PATTERN_LABEL[exercise.pattern]} · {isCustom ? 'CUSTOM' : 'BUILT-IN'}</p>
          <h3>{exercise.name}</h3>
        </div>
        <span className="library-equipment">{EQUIPMENT_LABEL[exercise.equipment]}</span>
      </div>
      <p className="library-metadata">{exercise.muscles.join(', ')}{exercise.jointFlags.length ? ` · Joints: ${exercise.jointFlags.join(', ')}` : ''}</p>
      <p className="exercise-cue">{exercise.cue}</p>
      {youtubeUrl && <InlineYoutubePreview url={youtubeUrl} exerciseName={exercise.name} />}
      {youtubeUrl && <a className="text-button library-watch" href={youtubeUrl} target="_blank" rel="noopener noreferrer">Watch video ↗</a>}
      {exerciseVideoLinks.length > 1 && (
        <details className="library-video-links">
          <summary>Catalog video links ({exerciseVideoLinks.length})</summary>
          {exerciseVideoLinks.map((link) => (
            <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">
              {link.type === 'top_pick' ? 'Top pick' : 'Alternative'}: {link.title}
            </a>
          ))}
        </details>
      )}
      <button className="text-button" type="button" onClick={onEditVideo}>
        {youtubeUrl ? 'Edit video link' : 'Add video link'}
      </button>
      <button className="text-button" type="button" onClick={onSuggestVideo}>Suggest a better video</button>
      <div className="library-card-actions">
        {isCustom ? (
          <>
            <button className="text-button" type="button" onClick={onEdit}>Edit</button>
            <button className="text-button" type="button" onClick={onClone}>Clone</button>
            <button className="text-button delete-exercise" type="button" onClick={onDelete}>Delete</button>
          </>
        ) : (
          <button className="text-button" type="button" onClick={onClone}>Clone & Edit</button>
        )}
      </div>
    </article>
  )
}

function ExerciseEditorModal({
  exercise: initialExercise,
  onClose,
  onSave,
}: {
  exercise: CustomExercise
  onClose: () => void
  onSave: (exercise: CustomExercise) => void
}) {
  const [exercise, setExercise] = useState(initialExercise)
  const [muscles, setMuscles] = useState(initialExercise.muscles.join(', '))
  const [error, setError] = useState('')
  const patch = <K extends keyof CustomExercise>(key: K, value: CustomExercise[K]) => {
    setExercise((current) => ({ ...current, [key]: value }))
  }
  const toggleJoint = (joint: string) => {
    patch(
      'jointFlags',
      exercise.jointFlags.includes(joint)
        ? exercise.jointFlags.filter((value) => value !== joint)
        : [...exercise.jointFlags, joint],
    )
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = customExerciseSchema.safeParse({
      ...exercise,
      muscles: muscles.split(',').map((muscle) => muscle.trim()).filter(Boolean),
      source: 'custom',
    })
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Check the exercise details and try again.')
      return
    }
    onSave(result.data)
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="swap-modal exercise-editor-modal" role="dialog" aria-modal="true" aria-labelledby="exercise-editor-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">CUSTOM MOVEMENT</p>
            <h2 id="exercise-editor-title">{initialExercise.name ? 'Edit exercise' : 'Add exercise'}</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close exercise editor" onClick={onClose}>×</button>
        </div>
        <form className="exercise-editor-form" onSubmit={submit}>
          <label className="field">
            <span>Exercise name</span>
            <input value={exercise.name} maxLength={100} onChange={(event) => patch('name', event.target.value)} />
          </label>
          <div className="field-grid">
            <label className="field">
              <span>Movement pattern</span>
              <select value={exercise.pattern} onChange={(event) => patch('pattern', event.target.value as Pattern)}>
                {PATTERNS.map((pattern) => <option value={pattern} key={pattern}>{PATTERN_LABEL[pattern]}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Equipment</span>
              <select value={exercise.equipment} onChange={(event) => patch('equipment', event.target.value as Member['equipment'])}>
                {EQUIPMENT_LEVELS.map((equipment) => <option value={equipment} key={equipment}>{EQUIPMENT_LABEL[equipment]}</option>)}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Muscles (comma-separated)</span>
            <input value={muscles} onChange={(event) => setMuscles(event.target.value)} placeholder="e.g. chest, triceps" />
          </label>
          <fieldset className="joint-fieldset">
            <legend>Joint flags</legend>
            <div className="joint-options">
              {JOINTS.map((joint) => (
                <label className="joint-option" key={joint}>
                  <input type="checkbox" checked={exercise.jointFlags.includes(joint)} onChange={() => toggleJoint(joint)} />
                  {JOINT_LABEL[joint]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field">
            <span>Coaching cue</span>
            <textarea rows={2} maxLength={300} value={exercise.cue} onChange={(event) => patch('cue', event.target.value)} />
          </label>
          {LEVELS.map((level) => (
            <label className="field" key={level}>
              <span>{LEVEL_LABEL[level]} cue</span>
              <input
                value={exercise.cuesByLevel[level]}
                maxLength={300}
                onChange={(event) => patch('cuesByLevel', { ...exercise.cuesByLevel, [level]: event.target.value })}
              />
            </label>
          ))}
          <label className="field">
            <span>YouTube URL (optional)</span>
            <input
              type="url"
              value={exercise.youtubeUrl ?? ''}
              placeholder="https://youtu.be/…"
              onChange={(event) => patch('youtubeUrl', event.target.value || undefined)}
            />
          </label>
          <p className="muted">Only HTTPS YouTube watch, youtu.be, or Shorts links are accepted.</p>
          {error && <p className="youtube-error" role="alert">{error}</p>}
          <button className="button primary wide-button" type="submit">Save exercise</button>
        </form>
      </section>
    </div>
  )
}

function SwapModal({
  slot,
  member,
  catalog,
  excludedExerciseIds,
  preferences,
  onPreferenceChange,
  onClose,
  onSelect,
}: {
  slot: PlannedSlot
  member: Member
  catalog: readonly Exercise[]
  excludedExerciseIds: readonly string[]
  preferences: Readonly<Record<string, ExercisePreference>>
  onPreferenceChange: (exerciseId: string, preference: ExercisePreference) => void
  onClose: () => void
  onSelect: (exerciseId: string) => void
}) {
  const [showAvoid, setShowAvoid] = useState(false)
  const programmed = exerciseById(catalog, slot.exerciseId)
  if (!programmed) return null
  const safeOptions = listSafeSwaps(programmed, programmed.id, member, catalog, preferences, showAvoid, excludedExerciseIds)
  const allSafeOptions = listSafeSwaps(programmed, programmed.id, member, catalog, preferences, true, excludedExerciseIds)
  const currentIsSafe = isSafe(programmed, member) && !excludedExerciseIds.includes(programmed.id)
  const currentPreference = preferences[programmed.id] ?? 'neutral'
  const avoidCount =
    allSafeOptions.filter((option) => option.preference === 'avoid').length +
    Number(currentIsSafe && currentPreference === 'avoid')
  const candidates = [
    ...(currentIsSafe && (showAvoid || currentPreference !== 'avoid')
      ? [{
          exercise: programmed,
          preference: currentPreference,
          note: `Keep the planned movement. ${programmed.cue}`,
        }]
      : []),
    ...safeOptions,
  ]
  const options = sortByMemberPreference(
    candidates.map((option) => option.exercise),
    preferences,
  ).flatMap((exercise) => {
    const option = candidates.find((candidate) => candidate.exercise.id === exercise.id)
    return option ? [option] : []
  })

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="swap-modal" role="dialog" aria-modal="true" aria-labelledby="swap-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">SAFE FOR {member.name.toUpperCase()}</p>
            <h2 id="swap-title">Choose a movement</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close swap choices" onClick={onClose}>×</button>
        </div>
        {avoidCount > 0 && (
          <button className="text-button include-avoids" type="button" onClick={() => setShowAvoid((visible) => !visible)}>
            {showAvoid ? 'Hide' : 'Show'} {avoidCount} avoided {avoidCount === 1 ? 'option' : 'options'}
          </button>
        )}
        {options.length === 0 ? (
          <p className="blocked-warning">No safe alternatives match this member's equipment and joint restrictions. Skip this movement if needed; preferences never bypass safety restrictions.</p>
        ) : (
          <div className="swap-options">
            {options.map(({ exercise, note: optionNote, preference }) => (
              <article className="swap-option" key={exercise.id}>
                <button className="swap-option-select" type="button" onClick={() => onSelect(exercise.id)}>
                  <span className="swap-option-title">{exercise.name}</span>
                  <span>{optionNote}</span>
                </button>
                <PreferenceActions
                  preference={preference}
                  onSet={(value) => onPreferenceChange(exercise.id, value)}
                />
              </article>
            ))}
          </div>
        )}
        <button className="button secondary wide-button" type="button" onClick={onClose}>Cancel</button>
      </section>
    </div>
  )
}

function MuscleFocusModal({
  initialMuscles,
  catalog,
  onClose,
  onApply,
}: {
  initialMuscles: readonly string[]
  catalog: readonly Exercise[]
  onClose: () => void
  onApply: (muscles: string[]) => void
}) {
  const availableMuscles = [...new Set(catalog.flatMap((exercise) => exercise.muscles))]
    .sort((a, b) => a.localeCompare(b))
  const [selectedMuscles, setSelectedMuscles] = useState<string[]>(
    () => initialMuscles.filter((muscle) => availableMuscles.includes(muscle)),
  )
  const matchingExercises = exercisesForMuscles(catalog, selectedMuscles)

  const toggleMuscle = (muscle: string) => {
    setSelectedMuscles((current) => current.includes(muscle)
      ? current.filter((selected) => selected !== muscle)
      : [...current, muscle])
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="swap-modal muscle-focus-modal" role="dialog" aria-modal="true" aria-labelledby="muscle-focus-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">CUSTOMIZE THIS DAY</p>
            <h2 id="muscle-focus-title">Choose muscle focus</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close muscle focus" onClick={onClose}>×</button>
        </div>
        <fieldset className="muscle-focus-choices">
          <legend>Select one or more muscle groups</legend>
          {availableMuscles.map((muscle) => (
            <label className="muscle-focus-choice" key={muscle}>
              <input
                type="checkbox"
                checked={selectedMuscles.includes(muscle)}
                onChange={() => toggleMuscle(muscle)}
              />
              {muscle}
            </label>
          ))}
        </fieldset>
        <div className="muscle-focus-exercises" aria-live="polite">
          <h3>Available exercises</h3>
          {matchingExercises.length > 0 ? (
            <ul aria-label="Exercises for selected muscles">
              {matchingExercises.map((exercise) => (
                <li key={exercise.id}>{exercise.name} <span>{exercise.muscles.join(', ')}</span></li>
              ))}
            </ul>
          ) : (
            <p className="muted">Select a muscle group to see available exercises.</p>
          )}
        </div>
        <div className="muscle-focus-actions">
          <button
            className="button primary wide-button"
            type="button"
            disabled={!canApplyMuscleFocus(selectedMuscles, catalog)}
            onClick={() => onApply(selectedMuscles)}
          >
            Apply muscle focus
          </button>
          <button className="button secondary wide-button" type="button" onClick={onClose}>Cancel</button>
        </div>
      </section>
    </div>
  )
}

function YoutubeLinkModal({
  exercise,
  currentUrl,
  onClose,
  onSave,
}: {
  exercise: Exercise
  currentUrl: string
  onClose: () => void
  onSave: (url: string | null) => void
}) {
  const [url, setUrl] = useState(currentUrl)
  const [error, setError] = useState('')

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = url.trim()
    if (!value) {
      onSave(null)
      return
    }
    const parsed = youtubeUrlSchema.safeParse(value)
    if (!parsed.success) {
      setError('Use a YouTube watch, youtu.be, or Shorts link over HTTPS.')
      return
    }
    onSave(parsed.data)
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="swap-modal" role="dialog" aria-modal="true" aria-labelledby="youtube-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">EXERCISE VIDEO</p>
            <h2 id="youtube-title">{exercise.name}</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close video link editor" onClick={onClose}>×</button>
        </div>
        <form className="youtube-form" onSubmit={(event) => submit(event)}>
          <label className="field">
            <span>YouTube URL</span>
            <input
              type="url"
              value={url}
              onChange={(event) => { setUrl(event.target.value); setError('') }}
              placeholder="https://www.youtube.com/watch?v=..."
              autoComplete="url"
            />
          </label>
          <p className="muted">Accepted: youtube.com/watch, youtu.be, or youtube.com/shorts. Links are saved only in this browser.</p>
          {error && <p className="youtube-error" role="alert">{error}</p>}
          <button className="button primary wide-button" type="submit">Save video link</button>
          {currentUrl && (
            <button className="button secondary wide-button" type="button" onClick={() => onSave(null)}>Remove saved link</button>
          )}
        </form>
      </section>
    </div>
  )
}

function YoutubeSuggestionModal({
  exercise,
  currentPrimaryUrl,
  onClose,
  onPreviewLocal,
}: {
  exercise: Exercise
  currentPrimaryUrl?: string
  onClose: () => void
  onPreviewLocal: (url: string) => void
}) {
  const [suggestedUrl, setSuggestedUrl] = useState('')
  const [type, setType] = useState<VideoSuggestion['type'] | ''>('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const suggestionFromForm = (): VideoSuggestion | null => {
    try {
      return {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        currentPrimaryUrl,
        suggestedUrl: normalizeYoutubeUrl(suggestedUrl),
        ...(type ? { type } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Enter a valid YouTube URL.')
      return null
    }
  }

  const suggestion = suggestedUrl.trim()
    ? {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        currentPrimaryUrl,
        suggestedUrl: suggestedUrl.trim(),
        ...(type ? { type } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      } satisfies VideoSuggestion
    : null
  const canSubmitToGitHub = exercise.source !== 'custom'
  let suggestedUrlError = ''
  if (suggestedUrl.trim()) {
    try {
      normalizeYoutubeUrl(suggestedUrl)
    } catch (reason) {
      suggestedUrlError = reason instanceof Error ? reason.message : 'Enter a valid YouTube URL.'
    }
  }
  let issueUrl: string | null = null
  if (suggestion && !suggestedUrlError && canSubmitToGitHub) {
    try {
      issueUrl = buildSuggestionIssueUrl(SUGGESTION_REPOSITORY_URL, suggestion)
    } catch {
      issueUrl = null
    }
  }

  const previewLocally = () => {
    const formValue = suggestionFromForm()
    if (!formValue) return
    onPreviewLocal(formValue.suggestedUrl)
  }

  const copyPatch = async () => {
    const formValue = suggestionFromForm()
    if (!formValue) return
    try {
      await navigator.clipboard.writeText(JSON.stringify(buildSuggestionJsonPatch(formValue), null, 2))
      setError('JSON patch copied. It has not been shared with the team.')
    } catch {
      setError('Could not access the clipboard. Check browser clipboard permissions.')
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="swap-modal" role="dialog" aria-modal="true" aria-labelledby="suggest-video-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">COMMUNITY VIDEO SUGGESTION</p>
            <h2 id="suggest-video-title">{exercise.name}</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close video suggestion" onClick={onClose}>×</button>
        </div>
        <form className="youtube-form" onSubmit={(event) => event.preventDefault()}>
          <p className="muted">
            {canSubmitToGitHub
              ? 'Exercise details and your suggestion are prefilled in a GitHub issue for review. You will still confirm the video is accurate.'
              : 'This custom exercise is stored locally. You can preview a video here, but it cannot be submitted to the shared catalog.'}
          </p>
          <label className="field">
            <span>Current primary video</span>
            <input value={currentPrimaryUrl ?? 'No current video'} readOnly />
          </label>
          <label className="field">
            <span>Suggested YouTube URL</span>
            <input
              type="url"
              value={suggestedUrl}
              onChange={(event) => { setSuggestedUrl(event.target.value); setError('') }}
              placeholder="https://youtu.be/..."
              autoComplete="url"
            />
          </label>
          {suggestedUrlError && <p className="youtube-error" role="alert">{suggestedUrlError}</p>}
          <label className="field">
            <span>Link type (optional)</span>
            <select value={type} onChange={(event) => setType(event.target.value as VideoSuggestion['type'] | '')}>
              <option value="">Not specified</option>
              <option value="top_pick">Top pick</option>
              <option value="alternative">Alternative</option>
            </select>
          </label>
          <label className="field">
            <span>Notes (optional)</span>
            <textarea
              rows={3}
              maxLength={500}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="What makes this video a useful match?"
            />
          </label>
          {error && <p className="muted" role="status">{error}</p>}
          <div className="youtube-suggestion-actions">
            <button className="button secondary wide-button" type="button" onClick={previewLocally}>Preview locally</button>
            <button className="button secondary wide-button" type="button" onClick={() => void copyPatch()}>Copy JSON patch</button>
            {issueUrl && (
              <a className="button primary wide-button" href={issueUrl} target="_blank" rel="noopener noreferrer">
                Continue to GitHub
              </a>
            )}
          </div>
          {canSubmitToGitHub && (
            <p className="muted">Submitting requires a GitHub account. The automation validates the suggestion and opens a pull request; it does not update other devices until the change is merged and deployed.</p>
          )}
        </form>
      </section>
    </div>
  )
}

function HistoryCard({ log }: { log: SessionLog }) {
  return (
    <article className="history-card">
      <div className="history-topline">
        <strong>{log.memberName}</strong>
        <span>{formatLongDate(log.date)}</span>
      </div>
      <p>{log.completed ? 'Completed' : 'Partial'} · RPE {log.rpe}/10 · Soreness {log.soreness}/5</p>
      {log.note && <p className="history-note">{log.note}</p>}
    </article>
  )
}

function weekdayFor(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)),
  )
}

function createCustomExerciseId(name: string): string {
  const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '') || 'movement'
  return `custom-${slug}-${crypto.randomUUID().slice(0, 8)}`
}

function createCustomExercise(): CustomExercise {
  return {
    id: createCustomExerciseId('movement'),
    name: '',
    pattern: 'push',
    muscles: [],
    equipment: 'bodyweight',
    jointFlags: [],
    cue: 'Move with control and a comfortable range.',
    cuesByLevel: {
      beginner: 'Use an easy range and keep each rep controlled.',
      intermediate: 'Keep a steady pace and consistent form.',
      scaled: 'Choose a challenging variation without losing control.',
    },
    swapIds: [],
    source: 'custom',
  }
}

function mergePreferences(
  current: PreferencesByMember,
  imported: PreferencesByMember,
): PreferencesByMember {
  const merged: PreferencesByMember = { ...current }
  for (const [memberId, exercisePreferences] of Object.entries(imported)) {
    merged[memberId] = { ...current[memberId], ...exercisePreferences }
  }
  return merged
}

export default App

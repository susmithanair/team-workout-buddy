import type { SupabaseClient, User } from '@supabase/supabase-js'
import { EMPTY_TEAM } from './demo.ts'
import {
  loadBuddyGroups,
  loadCustomExercises,
  loadDayOverrides,
  loadGroupAssignments,
  loadLogs,
  loadPreferencesByMember,
  loadTeam,
  saveBuddyGroups,
  saveCustomExercises,
  saveDayOverrides,
  saveGroupAssignments,
  saveLogs,
  savePreferencesByMember,
  saveTeam,
} from '../lib/storage.ts'
import {
  customExerciseSchema,
  memberSchema,
  sessionLogSchema,
  teamSettingsSchema,
  type BuddyGroup,
  type CustomExercise,
  type DayOverrideStore,
  type GroupAssignment,
  type Member,
  type PreferencesByMember,
  type SessionLog,
  type TeamConfig,
  type TeamSettings,
} from '../types/workout.ts'

export interface RepositorySnapshot {
  roster: Member[]
  settings: TeamSettings
  buddyGroups: BuddyGroup[]
  groupAssignments: GroupAssignment[]
  customExercises: CustomExercise[]
  preferencesByMember: PreferencesByMember
  checkIns: SessionLog[]
  dayOverrides: DayOverrideStore
}

export interface WorkoutRepository {
  load(): Promise<RepositorySnapshot>
  save(snapshot: RepositorySnapshot): Promise<void>
}

export interface SupabaseEnvironment {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_ANON_KEY?: string
}

export type SupabaseConfiguration =
  | { status: 'missing' }
  | { status: 'invalid'; error: string }
  | { status: 'configured'; url: string; anonKey: string }

export function readSupabaseConfiguration(
  env: SupabaseEnvironment = import.meta.env,
): SupabaseConfiguration {
  const url = env.VITE_SUPABASE_URL?.trim()
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim()
  if (!url && !anonKey) return { status: 'missing' }
  if (!url || !anonKey) {
    return { status: 'invalid', error: 'Set both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' }
  }
  try {
    const parsedUrl = new URL(url)
    if (!['https:', 'http:'].includes(parsedUrl.protocol) || !parsedUrl.hostname) {
      throw new Error()
    }
  } catch {
    return { status: 'invalid', error: 'VITE_SUPABASE_URL must be a valid HTTP(S) URL.' }
  }
  if (/service[_-]?role|sb_secret_/iu.test(anonKey) || jwtRole(anonKey) === 'service_role') {
    return { status: 'invalid', error: 'Use the Supabase anon/publishable key, never a service-role key.' }
  }
  return { status: 'configured', url, anonKey }
}

export function createSupabaseClient(
  configuration: SupabaseConfiguration,
): Promise<SupabaseClient | null> {
  return configuration.status === 'configured'
    ? import('@supabase/supabase-js').then(({ createClient }) => createClient(configuration.url, configuration.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      }))
    : Promise.resolve(null)
}

export class LocalRepository implements WorkoutRepository {
  async load(): Promise<RepositorySnapshot> {
    const team = loadTeam() ?? structuredClone(EMPTY_TEAM)
    return {
      roster: team.roster,
      settings: team.settings,
      buddyGroups: loadBuddyGroups(),
      groupAssignments: loadGroupAssignments(),
      customExercises: loadCustomExercises(),
      preferencesByMember: loadPreferencesByMember(),
      checkIns: loadLogs(),
      dayOverrides: loadDayOverrides(),
    }
  }

  async save(snapshot: RepositorySnapshot): Promise<void> {
    const team: TeamConfig = {
      version: 1,
      roster: snapshot.roster,
      settings: snapshot.settings,
    }
    saveTeam(team)
    saveBuddyGroups(snapshot.buddyGroups)
    saveGroupAssignments(snapshot.groupAssignments)
    saveCustomExercises(snapshot.customExercises)
    savePreferencesByMember(snapshot.preferencesByMember)
    saveLogs(snapshot.checkIns)
    saveDayOverrides(snapshot.dayOverrides)
  }
}

export interface CloudTeamSummary {
  id: string
  name: string
  inviteCode: string
}

export interface CreatedCloudTeam extends CloudTeamSummary {}

type CheckInStorage = Pick<Storage, 'getItem' | 'setItem'>

export const CHECK_IN_QUEUE_KEY = 'twb.v1.cloudCheckInQueue'

export class CloudRepository implements WorkoutRepository {
  private readonly client: SupabaseClient
  private readonly user: User
  private readonly teamId: string
  private readonly inviteCode: string

  constructor(
    client: SupabaseClient,
    user: User,
    teamId: string,
    inviteCode = '',
  ) {
    this.client = client
    this.user = user
    this.teamId = teamId
    this.inviteCode = inviteCode
  }

  get userId(): string {
    return this.user.id
  }

  get currentTeamId(): string {
    return this.teamId
  }

  get currentInviteCode(): string {
    return this.inviteCode
  }

  static async listTeams(client: SupabaseClient, user: User): Promise<CloudTeamSummary[]> {
    const memberships = await client
      .from('team_members')
      .select('team_id')
      .eq('user_id', user.id)
    throwIfError(memberships.error)
    const teamIds = [...new Set((memberships.data ?? []).map((row) => row.team_id as string))]
    if (teamIds.length === 0) return []
    const teams = await client
      .from('teams')
      .select('id,name,invite_code')
      .in('id', teamIds)
      .order('created_at', { ascending: true })
    throwIfError(teams.error)
    return (teams.data ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      inviteCode: row.invite_code as string,
    }))
  }

  static async createTeam(
    client: SupabaseClient,
    user: User,
    name: string,
    displayName: string,
    settings: TeamSettings,
  ): Promise<CreatedCloudTeam> {
    const result = await client.rpc('create_cloud_team', {
      p_name: name.trim(),
      p_display_name: displayName.trim() || displayNameFromUser(user),
      p_settings: settings,
    })
    throwIfError(result.error)
    const payload = result.data as { id?: unknown; invite_code?: unknown } | null
    if (typeof payload?.id !== 'string' || typeof payload.invite_code !== 'string') {
      throw new Error('Supabase returned an invalid response while creating the team.')
    }
    return { id: payload.id, name: name.trim(), inviteCode: payload.invite_code }
  }

  static async joinTeam(
    client: SupabaseClient,
    inviteCode: string,
    displayName: string,
  ): Promise<string> {
    const result = await client.rpc('join_team_by_invite', {
      p_invite_code: inviteCode.trim(),
      p_display_name: displayName.trim(),
    })
    throwIfError(result.error)
    if (typeof result.data !== 'string') {
      throw new Error('Supabase returned an invalid response while joining the team.')
    }
    return result.data
  }

  static forTeam(
    client: SupabaseClient,
    user: User,
    team: CloudTeamSummary,
  ): CloudRepository {
    return new CloudRepository(client, user, team.id, team.inviteCode)
  }

  async load(): Promise<RepositorySnapshot> {
    const teamResult = await this.client
      .from('teams')
      .select('settings')
      .eq('id', this.teamId)
      .single()
    throwIfError(teamResult.error)
    if (!teamResult.data) throw new Error('The selected cloud team no longer exists.')
    const parsedSettings = teamSettingsSchema.safeParse(teamResult.data.settings)
    if (!parsedSettings.success) throw new Error('The cloud team has invalid workout settings.')

    const membersResult = await this.client
      .from('team_members')
      .select('id,user_id,display_name,role,level,equipment,excluded_joints')
      .eq('team_id', this.teamId)
      .order('display_name')
    throwIfError(membersResult.error)
    const roster = (membersResult.data ?? []).map((row) => {
      const parsed = memberSchema.safeParse({
        id: row.id,
        name: row.display_name,
        level: row.level,
        equipment: row.equipment,
        excludedJoints: row.excluded_joints,
      })
      if (!parsed.success) throw new Error('A cloud team member has invalid profile data.')
      return parsed.data
    })
    const memberIdByUserId = new Map(
      (membersResult.data ?? []).map((row) => [row.user_id as string, row.id as string]),
    )
    const memberIdById = new Map(roster.map((member) => [member.id, member]))
    this.memberUserIds = new Map((membersResult.data ?? []).map((row) => [
      row.id as string,
      typeof row.user_id === 'string' ? row.user_id : '',
    ]))
    this.memberRoles = new Map((membersResult.data ?? []).map((row) => [row.id as string, row.role as string]))
    const ownMember = (membersResult.data ?? []).find((row) => row.user_id === this.user.id)
    if (!ownMember) throw new Error('Your account is no longer a member of this cloud team.')
    this.canManageTeam = ownMember.role === 'admin' || ownMember.role === 'coach'

    const [groupsResult, assignmentsResult, exercisesResult, preferencesResult, checkInsResult, dayOverridesResult] =
      await Promise.all([
        this.client.from('buddy_groups')
          .select('id,name,focus,duration_minutes,days_per_week,weekday_focus,excluded_exercise_ids')
          .eq('team_id', this.teamId),
        this.client.from('workout_assignments')
          .select('id,group_id,assigned_date,source,workout_title,exercise_ids,note')
          .eq('team_id', this.teamId),
        this.client.from('custom_exercises')
          .select('exercise')
          .eq('team_id', this.teamId),
        this.client.from('user_exercise_preferences')
          .select('user_id,exercise_id,status')
          .eq('team_id', this.teamId),
        this.client.from('check_ins')
          .select('id,user_id,logged_date,completed,rpe,soreness,note,updated_at')
          .eq('team_id', this.teamId)
          .order('updated_at', { ascending: false }),
        this.client.from('day_overrides')
          .select('day,variation')
          .eq('team_id', this.teamId),
      ])
    for (const result of [groupsResult, assignmentsResult, exercisesResult, preferencesResult, checkInsResult, dayOverridesResult]) {
      throwIfError(result.error)
    }

    const groupIds = (groupsResult.data ?? []).map((group) => group.id as string)
    const groupMembersResult = groupIds.length > 0
      ? await this.client.from('buddy_group_members').select('group_id,member_id').in('group_id', groupIds)
      : { data: [], error: null }
    throwIfError(groupMembersResult.error)
    const memberIdsByGroup = new Map<string, string[]>()
    for (const row of groupMembersResult.data ?? []) {
      const list = memberIdsByGroup.get(row.group_id as string) ?? []
      list.push(row.member_id as string)
      memberIdsByGroup.set(row.group_id as string, list)
    }

    const preferencesByMember: PreferencesByMember = {}
    for (const row of preferencesResult.data ?? []) {
      const memberId = memberIdByUserId.get(row.user_id as string)
      if (!memberId) continue
      preferencesByMember[memberId] ??= {}
      preferencesByMember[memberId][row.exercise_id as string] = row.status as 'favorite' | 'neutral' | 'avoid'
    }

    const checkIns: SessionLog[] = []
    for (const row of checkInsResult.data ?? []) {
      const memberId = memberIdByUserId.get(row.user_id as string)
      const member = memberId ? memberIdById.get(memberId) : undefined
      if (!memberId || !member) continue
      const parsed = sessionLogSchema.safeParse({
        id: row.id,
        date: row.logged_date,
        memberId,
        memberName: member.name,
        completed: row.completed,
        rpe: row.rpe,
        soreness: row.soreness,
        note: row.note,
        savedAt: row.updated_at,
      })
      if (parsed.success) checkIns.push(parsed.data)
    }

    const buddyGroups: BuddyGroup[] = (groupsResult.data ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      memberIds: memberIdsByGroup.get(row.id as string) ?? [],
      focus: row.focus as BuddyGroup['focus'] ?? undefined,
      durationMinutes: row.duration_minutes as BuddyGroup['durationMinutes'] ?? undefined,
      daysPerWeek: row.days_per_week as number ?? undefined,
      weekdayFocus: row.weekday_focus as BuddyGroup['weekdayFocus'] ?? undefined,
      excludedExerciseIds: row.excluded_exercise_ids as string[] ?? undefined,
    }))
    const groupAssignments: GroupAssignment[] = (assignmentsResult.data ?? []).map((row) => ({
      id: row.id as string,
      groupId: row.group_id as string,
      date: row.assigned_date as string,
      source: row.source as GroupAssignment['source'],
      workoutTitle: row.workout_title as string,
      exerciseIds: row.exercise_ids as string[],
      ...(typeof row.note === 'string' ? { note: row.note } : {}),
    }))
    const customExercises = (exercisesResult.data ?? []).map((row) => {
      const parsed = customExerciseSchema.safeParse(row.exercise)
      if (!parsed.success) throw new Error('A cloud custom exercise has invalid data.')
      return parsed.data
    })
    const dayOverrides: DayOverrideStore = Object.fromEntries(
      (dayOverridesResult.data ?? []).map((row) => [row.day as string, row.variation as number]),
    )
    return {
      roster,
      settings: parsedSettings.data,
      buddyGroups,
      groupAssignments,
      customExercises,
      preferencesByMember,
      checkIns,
      dayOverrides,
    }
  }

  async save(snapshot: RepositorySnapshot): Promise<void> {
    const ownMember = snapshot.roster.find((member) => this.memberUserIds.get(member.id) === this.user.id)
    const ownCheckIns = ownMember
      ? snapshot.checkIns.filter((entry) => entry.memberId === ownMember.id)
      : []
    for (const checkIn of ownCheckIns) {
      try {
        await this.writeCheckIn(checkIn)
      } catch {
        enqueueCheckIn(checkIn)
      }
    }

    if (this.canManageTeam) {
      const teamUpdate = await this.client
        .from('teams')
        .update({ settings: snapshot.settings })
        .eq('id', this.teamId)
      throwIfError(teamUpdate.error)

      await this.saveRoster(snapshot.roster)
      await this.saveGroups(snapshot.buddyGroups)
      await this.saveAssignments(snapshot.groupAssignments)
      await this.saveExercises(snapshot.customExercises)
      await this.saveDayOverrides(snapshot.dayOverrides)
    }
    await this.savePreferences(snapshot.preferencesByMember, snapshot.roster)
  }

  async flushQueuedCheckIns(storage?: CheckInStorage): Promise<{ sent: number; remaining: number }> {
    return flushCheckInQueue((entry) => this.writeCheckIn(entry), storage)
  }

  private memberUserIds = new Map<string, string>()
  private memberRoles = new Map<string, string>()
  private canManageTeam = false

  private async saveRoster(roster: Member[]): Promise<void> {
    const current = await this.client
      .from('team_members')
      .select('id,user_id,role')
      .eq('team_id', this.teamId)
    throwIfError(current.error)
    this.memberUserIds = new Map((current.data ?? []).map((row) => [row.id as string, row.user_id as string]))
    this.memberRoles = new Map((current.data ?? []).map((row) => [row.id as string, row.role as string]))
    const rows = roster.map((member) => ({
      id: member.id,
      team_id: this.teamId,
      user_id: this.memberUserIds.get(member.id) ?? null,
      display_name: member.name,
      role: this.memberRoles.get(member.id) ?? 'member',
      level: member.level,
      equipment: member.equipment,
      excluded_joints: member.excludedJoints,
    }))
    if (rows.length > 0) {
      const result = await this.client.from('team_members').upsert(rows, { onConflict: 'id' })
      throwIfError(result.error)
    }
    const keptIds = new Set(roster.map((member) => member.id))
    for (const row of current.data ?? []) {
      if (!keptIds.has(row.id as string)) {
        const result = await this.client.from('team_members').delete().eq('id', row.id as string)
        throwIfError(result.error)
      }
    }
  }

  private async saveGroups(groups: BuddyGroup[]): Promise<void> {
    const current = await this.client.from('buddy_groups').select('id').eq('team_id', this.teamId)
    throwIfError(current.error)
    if (groups.length > 0) {
      const result = await this.client.from('buddy_groups').upsert(
        groups.map((group) => ({
          id: group.id,
          team_id: this.teamId,
          name: group.name,
          focus: group.focus ?? null,
          duration_minutes: group.durationMinutes ?? null,
          days_per_week: group.daysPerWeek ?? null,
          weekday_focus: group.weekdayFocus ?? {},
          excluded_exercise_ids: group.excludedExerciseIds ?? [],
        })),
        { onConflict: 'id' },
      )
      throwIfError(result.error)
    }
    for (const row of current.data ?? []) {
      if (!groups.some((group) => group.id === row.id)) {
        const result = await this.client.from('buddy_groups').delete().eq('id', row.id)
        throwIfError(result.error)
      }
    }
    for (const group of groups) {
      const cleared = await this.client.from('buddy_group_members').delete().eq('group_id', group.id)
      throwIfError(cleared.error)
      if (group.memberIds.length > 0) {
        const result = await this.client.from('buddy_group_members').upsert(
          group.memberIds.map((memberId) => ({
            team_id: this.teamId,
            group_id: group.id,
            member_id: memberId,
          })),
          { onConflict: 'group_id,member_id' },
        )
        throwIfError(result.error)
      }
    }
  }

  private async saveAssignments(assignments: GroupAssignment[]): Promise<void> {
    const current = await this.client.from('workout_assignments').select('id').eq('team_id', this.teamId)
    throwIfError(current.error)
    if (assignments.length > 0) {
      const result = await this.client.from('workout_assignments').upsert(
        assignments.map((assignment) => ({
          id: assignment.id,
          team_id: this.teamId,
          group_id: assignment.groupId,
          assigned_date: assignment.date,
          source: assignment.source,
          workout_title: assignment.workoutTitle,
          exercise_ids: assignment.exerciseIds,
          note: assignment.note ?? '',
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'team_id,group_id,assigned_date' },
      )
      throwIfError(result.error)
    }
    for (const row of current.data ?? []) {
      if (!assignments.some((assignment) => assignment.id === row.id)) {
        const result = await this.client.from('workout_assignments').delete().eq('id', row.id)
        throwIfError(result.error)
      }
    }
  }

  private async saveExercises(exercises: CustomExercise[]): Promise<void> {
    const current = await this.client.from('custom_exercises').select('id').eq('team_id', this.teamId)
    throwIfError(current.error)
    if (exercises.length > 0) {
      const result = await this.client.from('custom_exercises').upsert(
        exercises.map((exercise) => ({
          id: exercise.id,
          team_id: this.teamId,
          exercise,
          created_by: this.user.id,
        })),
        { onConflict: 'team_id,id' },
      )
      throwIfError(result.error)
    }
    for (const row of current.data ?? []) {
      if (!exercises.some((exercise) => exercise.id === row.id)) {
        const result = await this.client.from('custom_exercises').delete().eq('id', row.id)
        throwIfError(result.error)
      }
    }
  }

  private async savePreferences(
    preferences: PreferencesByMember,
    roster: Member[],
  ): Promise<void> {
    const memberId = roster.find((member) => this.memberUserIds.get(member.id) === this.user.id)?.id
    if (!memberId) return
    const result = await this.client.from('user_exercise_preferences')
      .delete()
      .eq('team_id', this.teamId)
      .eq('user_id', this.user.id)
    throwIfError(result.error)
    const ownPreferences = preferences[memberId] ?? {}
    const rows = Object.entries(ownPreferences).map(([exerciseId, status]) => ({
      team_id: this.teamId,
      user_id: this.user.id,
      exercise_id: exerciseId,
      status,
    }))
    if (rows.length > 0) {
      const saved = await this.client.from('user_exercise_preferences').upsert(rows, {
        onConflict: 'team_id,user_id,exercise_id',
      })
      throwIfError(saved.error)
    }
  }

  private async saveDayOverrides(overrides: DayOverrideStore): Promise<void> {
    const current = await this.client.from('day_overrides').select('day').eq('team_id', this.teamId)
    throwIfError(current.error)
    const rows = Object.entries(overrides).map(([day, variation]) => ({
      team_id: this.teamId,
      day,
      variation,
    }))
    if (rows.length > 0) {
      const result = await this.client.from('day_overrides').upsert(rows, {
        onConflict: 'team_id,day',
      })
      throwIfError(result.error)
    }
    for (const row of current.data ?? []) {
      if (!(row.day as string in overrides)) {
        const result = await this.client.from('day_overrides')
          .delete()
          .eq('team_id', this.teamId)
          .eq('day', row.day)
        throwIfError(result.error)
      }
    }
  }

  private async writeCheckIn(entry: SessionLog): Promise<void> {
    const result = await this.client.from('check_ins').upsert({
      team_id: this.teamId,
      user_id: this.user.id,
      logged_date: entry.date,
      completed: entry.completed,
      rpe: entry.rpe,
      soreness: entry.soreness,
      note: entry.note,
      updated_at: entry.savedAt,
    }, { onConflict: 'team_id,user_id,logged_date' })
    throwIfError(result.error)
  }
}

export async function flushCheckInQueue(
  write: (entry: SessionLog) => Promise<void>,
  storage: CheckInStorage = localStorage,
): Promise<{ sent: number; remaining: number }> {
  const pending = readQueuedCheckIns(storage)
  const keep: SessionLog[] = []
  let sent = 0
  for (const entry of pending) {
    try {
      await write(entry)
      sent += 1
    } catch {
      keep.push(entry)
    }
  }
  storage.setItem(CHECK_IN_QUEUE_KEY, JSON.stringify({ version: 1, pending: keep }))
  return { sent, remaining: keep.length }
}

export function enqueueCheckIn(entry: SessionLog, storage: CheckInStorage = localStorage): void {
  const pending = readQueuedCheckIns(storage)
  const next = pending.filter((queued) => !(queued.date === entry.date && queued.memberId === entry.memberId))
  next.push(entry)
  storage.setItem(CHECK_IN_QUEUE_KEY, JSON.stringify({ version: 1, pending: next }))
}

function readQueuedCheckIns(storage: CheckInStorage): SessionLog[] {
  const raw = storage.getItem(CHECK_IN_QUEUE_KEY)
  if (!raw) return []
  try {
    const decoded: unknown = JSON.parse(raw)
    if (!decoded || typeof decoded !== 'object' || !('pending' in decoded) || !Array.isArray(decoded.pending)) return []
    return decoded.pending.flatMap((entry) => {
      const parsed = sessionLogSchema.safeParse(entry)
      return parsed.success ? [parsed.data] : []
    })
  } catch {
    return []
  }
}

function displayNameFromUser(user: User): string {
  const metadataName = user.user_metadata?.display_name
  if (typeof metadataName === 'string' && metadataName.trim()) return metadataName.trim()
  return user.email?.split('@')[0] || 'Team admin'
}

function jwtRole(key: string): string | null {
  const payload = key.split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/gu, '+').replace(/_/gu, '/')
    const decoded: unknown = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')))
    if (!decoded || typeof decoded !== 'object' || !('role' in decoded)) return null
    return typeof decoded.role === 'string' ? decoded.role : null
  } catch {
    return null
  }
}

function throwIfError(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

export function snapshotToTeam(snapshot: RepositorySnapshot): TeamConfig {
  return { version: 1, roster: snapshot.roster, settings: snapshot.settings }
}

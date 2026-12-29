import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Session, SupabaseClient, User } from '@supabase/supabase-js'
import {
  CloudRepository,
  createSupabaseClient,
  readSupabaseConfiguration,
  type CloudTeamSummary,
  type RepositorySnapshot,
} from './repository.ts'
import type { TeamSettings } from '../types/workout.ts'

const ACTIVE_CLOUD_TEAM_KEY = 'twb.v1.activeCloudTeam'

interface CloudSyncPanelProps {
  settings: TeamSettings
  onConnected: (repository: CloudRepository, snapshot: RepositorySnapshot) => void
  onDisconnected: () => void
}

type PanelStatus = 'guest' | 'invalid-config' | 'loading' | 'signed-out' | 'signed-in' | 'error'

export function CloudSyncPanel({ settings, onConnected, onDisconnected }: CloudSyncPanelProps) {
  const configuration = useMemo(() => readSupabaseConfiguration(), [])
  const [client, setClient] = useState<SupabaseClient | null>(null)
  const [status, setStatus] = useState<PanelStatus>(
    configuration.status === 'missing' ? 'guest' : configuration.status === 'invalid' ? 'invalid-config' : 'loading',
  )
  const [user, setUser] = useState<User | null>(null)
  const [teams, setTeams] = useState<CloudTeamSummary[]>([])
  const [selectedTeam, setSelectedTeam] = useState<CloudTeamSummary | null>(null)
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [teamName, setTeamName] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const onConnectedRef = useRef(onConnected)
  const onDisconnectedRef = useRef(onDisconnected)
  const hasLoadedTeamRef = useRef(false)

  useEffect(() => {
    onConnectedRef.current = onConnected
    onDisconnectedRef.current = onDisconnected
  }, [onConnected, onDisconnected])

  useEffect(() => {
    let active = true
    if (configuration.status !== 'configured') return
    void createSupabaseClient(configuration).then((supabaseClient) => {
      if (active) setClient(supabaseClient)
    }).catch((reason: unknown) => {
      if (!active) return
      setStatus('error')
      setError(messageOf(reason))
    })
    return () => {
      active = false
    }
  }, [configuration])

  useEffect(() => {
    if (!client || configuration.status !== 'configured') return
    const supabaseClient = client
    let active = true
    let handledUserId: string | null | undefined
    const processSession = async (session: Session | null, force = false) => {
      if (!active) return
      const currentUserId = session?.user.id ?? null
      if (!force && handledUserId === currentUserId) return
      if (handledUserId !== currentUserId) hasLoadedTeamRef.current = false
      handledUserId = currentUserId
      setUser(session?.user ?? null)
      setError('')
      if (!session) {
        setTeams([])
        setSelectedTeam(null)
        setStatus('signed-out')
        onDisconnectedRef.current()
        return
      }
      setStatus('loading')
      try {
        const availableTeams = await CloudRepository.listTeams(supabaseClient, session.user)
        if (!active) return
        setTeams(availableTeams)
        const preferredId = safeLocalStorageGet(ACTIVE_CLOUD_TEAM_KEY)
        const preferred = availableTeams.find((team) => team.id === preferredId)
        const team = preferred ?? availableTeams[0]
        setStatus('signed-in')
        if (team) await loadTeam(session.user, team)
        else onDisconnectedRef.current()
      } catch (reason) {
        if (!active) return
        setStatus('error')
        setError(messageOf(reason))
      }
    }

    const { data: authListener } = supabaseClient.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => void processSession(session), 0)
    })
    void supabaseClient.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) {
        setStatus('error')
        setError(sessionError.message)
      } else {
        void processSession(data.session)
      }
    })

    async function loadTeam(sessionUser: User, team: CloudTeamSummary) {
      setStatus('loading')
      const repository = CloudRepository.forTeam(supabaseClient, sessionUser, team)
      const snapshot = await repository.load()
      if (!active) return
      hasLoadedTeamRef.current = true
      safeLocalStorageSet(ACTIVE_CLOUD_TEAM_KEY, team.id)
      setSelectedTeam(team)
      setStatus('signed-in')
      onConnectedRef.current(repository, snapshot)
    }

    const retryTeamLoadWhenOnline = () => {
      if (hasLoadedTeamRef.current) return
      void supabaseClient.auth.getSession().then(({ data, error: sessionError }) => {
        if (!active) return
        if (sessionError) {
          setStatus('error')
          setError(sessionError.message)
        } else {
          void processSession(data.session, true)
        }
      })
    }
    window.addEventListener('online', retryTeamLoadWhenOnline)

    return () => {
      active = false
      window.removeEventListener('online', retryTeamLoadWhenOnline)
      authListener.subscription.unsubscribe()
    }
  }, [client, configuration])

  const runAction = async (action: () => Promise<void>) => {
    setError('')
    setMessage('')
    setStatus('loading')
    try {
      await action()
      setStatus('signed-in')
    } catch (reason) {
      setError(messageOf(reason))
      setStatus(user ? 'signed-in' : 'error')
    }
  }

  const loadSelectedTeam = async (team: CloudTeamSummary) => {
    if (!client || !user) return
    const repository = CloudRepository.forTeam(client, user, team)
    const snapshot = await repository.load()
    hasLoadedTeamRef.current = true
    safeLocalStorageSet(ACTIVE_CLOUD_TEAM_KEY, team.id)
    setSelectedTeam(team)
    onConnectedRef.current(repository, snapshot)
  }

  const sendMagicLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!client || configuration.status !== 'configured') return
    await runAction(async () => {
      const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin).toString()
      const result = await client.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: redirectTo },
      })
      if (result.error) throw result.error
      setMessage('Magic link sent. Open it on this device to enable cloud sync.')
    })
  }

  const createTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!client || !user) return
    await runAction(async () => {
      const created = await CloudRepository.createTeam(
        client,
        user,
        teamName,
        displayName,
        settings,
      )
      const team = { ...created }
      setTeams((current) => [...current.filter((entry) => entry.id !== team.id), team])
      await loadSelectedTeam(team)
      setTeamName('')
      setMessage(`Team created. Invite code: ${team.inviteCode}`)
    })
  }

  const joinTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!client || !user) return
    await runAction(async () => {
      const id = await CloudRepository.joinTeam(client, inviteCode, displayName)
      const availableTeams = await CloudRepository.listTeams(client, user)
      setTeams(availableTeams)
      const team = availableTeams.find((entry) => entry.id === id)
      if (!team) throw new Error('You joined successfully, but the team could not be loaded.')
      await loadSelectedTeam(team)
      setInviteCode('')
      setMessage(`Joined ${team.name}.`)
    })
  }

  const signOut = async () => {
    if (!client) return
    await runAction(async () => {
      const result = await client.auth.signOut()
      if (result.error) throw result.error
      safeLocalStorageSet(ACTIVE_CLOUD_TEAM_KEY, '')
      setSelectedTeam(null)
      onDisconnectedRef.current()
      setMessage('Signed out. Your local workout data remains on this device.')
    })
  }

  return (
    <section className="panel cloud-sync-panel" aria-labelledby="cloud-sync-title">
      <div className="section-heading cloud-sync-heading">
        <div>
          <p className="eyebrow">OPTIONAL · PRIVATE CLOUD SYNC</p>
          <h3 id="cloud-sync-title">Cloud sync</h3>
        </div>
        <span className="count-pill">
          {status === 'guest' || status === 'invalid-config' ? 'Guest / Offline' : status === 'loading' ? 'Connecting…' : user ? 'Signed in' : 'Not signed in'}
        </span>
      </div>
      {status === 'guest' && (
        <p className="muted">Cloud login is not configured. Guest mode keeps your workouts on this device and works offline.</p>
      )}
      {configuration.status === 'invalid' && (
        <p className="warning-text" role="status">
          Cloud sync is disabled: {configuration.error} Guest data is unchanged.
        </p>
      )}
      {configuration.status === 'configured' && !user && (
        <form className="cloud-login-form" onSubmit={(event) => void sendMagicLink(event)}>
          <label className="field">
            <span>Email for a sign-in link</span>
            <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <button className="button primary" type="submit" disabled={status === 'loading'}>Send magic link</button>
        </form>
      )}
      {user && (
        <>
          <div className="cloud-user-row">
            <span className="muted">Signed in as {user.email ?? user.id}</span>
            <button type="button" className="text-button" onClick={() => void signOut()}>Sign out</button>
          </div>
          {teams.length > 0 && (
            <label className="field">
              <span>Cloud team</span>
              <select
                value={selectedTeam?.id ?? ''}
                onChange={(event) => {
                  const team = teams.find((entry) => entry.id === event.target.value)
                  if (team) void runAction(() => loadSelectedTeam(team))
                }}
              >
                {teams.map((team) => <option value={team.id} key={team.id}>{team.name}</option>)}
              </select>
            </label>
          )}
          {selectedTeam && (
            <p className="muted cloud-invite-code">
              Invite code for <strong>{selectedTeam.name}</strong>: <code>{selectedTeam.inviteCode}</code>
            </p>
          )}
          <div className="cloud-team-actions">
            <form className="cloud-create-form" onSubmit={(event) => void createTeam(event)}>
              <label className="field">
                <span>Create Cloud Team</span>
                <input required maxLength={60} value={teamName} onChange={(event) => setTeamName(event.target.value)} placeholder="Team name" />
              </label>
              {!user.user_metadata?.display_name && (
                <label className="field">
                  <span>Your display name</span>
                  <input maxLength={40} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Name shown to the team" />
                </label>
              )}
              <button className="button secondary" type="submit" disabled={status === 'loading'}>Create Cloud Team</button>
            </form>
            <form className="cloud-join-form" onSubmit={(event) => void joinTeam(event)}>
              <label className="field">
                <span>Join via Invite Code</span>
                <input required value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} placeholder="Paste invite code" />
              </label>
              <button className="button secondary" type="submit" disabled={status === 'loading'}>Join Team</button>
            </form>
          </div>
        </>
      )}
      {message && <p className="success-text" role="status">{message}</p>}
      {error && <p className="warning-text" role="alert">{error}</p>}
    </section>
  )
}

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : 'Cloud sync could not complete. Try again when online.'
}

function safeLocalStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    // The local guest app remains usable when browser storage is unavailable.
  }
}

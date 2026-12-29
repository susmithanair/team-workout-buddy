import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { DEMO_TEAM, EMPTY_TEAM, isDemoTeam } from '../data/demo.ts'
import { decodeTeamHash } from '../lib/share.ts'
import {
  loadActiveMemberId,
  loadChecks,
  loadDemoTeamExplicitlySelected,
  loadLogs,
  loadPrefs,
  loadSwaps,
  loadTeam,
  saveActiveMemberId,
  saveChecks,
  saveDemoTeamExplicitlySelected,
  savePrefs,
  saveSwaps,
  type CheckStore,
  type SwapStore,
} from '../lib/storage.ts'
import type { Member, SessionLog, TeamConfig, TeamSettings, TimerPrefs } from '../types/workout.ts'

interface Notice {
  tone: 'ok' | 'bad'
  text: string
}

interface AppStateValue {
  team: TeamConfig
  replaceTeam: (team: TeamConfig) => void
  updateSettings: (patch: Partial<TeamSettings>) => void
  updateMember: (id: string, patch: Partial<Member>) => void
  addMember: () => void
  removeMember: (id: string) => void
  activeMemberId: string | null
  setActiveMemberId: (id: string | null) => void
  activeMember: Member | null
  swaps: SwapStore
  setSwap: (date: string, memberId: string, slotId: string, exerciseId: string) => void
  clearSwap: (date: string, memberId: string, slotId: string) => void
  checks: CheckStore
  toggleCheck: (key: string) => void
  logs: SessionLog[]
  saveLog: (entry: Omit<SessionLog, 'id' | 'savedAt'>) => void
  replaceLogs: (entries: SessionLog[]) => void
  prefs: TimerPrefs
  setPrefs: (prefs: TimerPrefs) => void
  notice: Notice | null
  setNotice: (notice: Notice | null) => void
  resetDemo: () => void
}

const AppStateContext = createContext<AppStateValue | null>(null)

interface Bootstrap {
  team: TeamConfig
  activeMemberId: string | null
  swaps: SwapStore
  checks: CheckStore
  logs: SessionLog[]
  prefs: TimerPrefs
  notice: Notice | null
}

let bootstrapCache: Bootstrap | null = null

function bootstrap(): Bootstrap {
  if (bootstrapCache) return bootstrapCache
  const stored = loadTeam()
  let team = stored && (!isDemoTeam(stored) || loadDemoTeamExplicitlySelected())
    ? stored
    : structuredClone(EMPTY_TEAM)
  let notice: Notice | null = null

  if (typeof window !== 'undefined' && window.location.hash.startsWith('#team=')) {
    const decoded = decodeTeamHash(window.location.hash)
    const nextUrl = `${window.location.pathname}${window.location.search}`
    window.history.replaceState(null, '', nextUrl || '/')
    if (decoded.ok) {
      team = decoded.team
      saveDemoTeamExplicitlySelected(isDemoTeam(team))
      notice = {
        tone: 'ok',
        text: 'Invite link loaded. Roster and settings on this phone were replaced.',
      }
    } else {
      notice = { tone: 'bad', text: decoded.error }
    }
  }

  const storedActive = loadActiveMemberId()
  const activeMemberId = team.roster.some((member) => member.id === storedActive)
    ? (storedActive ?? team.roster[0]?.id ?? null)
    : team.roster[0]?.id ?? null

  bootstrapCache = {
    team,
    activeMemberId,
    swaps: loadSwaps(),
    checks: loadChecks(),
    logs: loadLogs(),
    prefs: loadPrefs(),
    notice,
  }
  return bootstrapCache
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const initial = bootstrap()
  const [team, setTeam] = useState(initial.team)
  const [activeMemberId, setActiveMemberId] = useState(initial.activeMemberId)
  const [swaps, setSwaps] = useState(initial.swaps)
  const [checks, setChecks] = useState(initial.checks)
  const [logs, setLogs] = useState(initial.logs)
  const [prefs, setPrefsState] = useState(initial.prefs)
  const [notice, setNotice] = useState(initial.notice)

  useEffect(() => {
    saveActiveMemberId(activeMemberId)
  }, [activeMemberId])

  useEffect(() => {
    saveSwaps(swaps)
  }, [swaps])

  useEffect(() => {
    saveChecks(checks)
  }, [checks])

  useEffect(() => {
    savePrefs(prefs)
  }, [prefs])

  const activeMember = team.roster.find((member) => member.id === activeMemberId) ?? null

  const value = useMemo<AppStateValue>(() => {
    return {
      team,
      replaceTeam: (next) => {
        setTeam(next)
        setActiveMemberId((current) =>
          next.roster.some((member) => member.id === current) ? current : next.roster[0]?.id ?? null,
        )
      },
      updateSettings: (patch) => {
        setTeam((current) => ({ ...current, settings: { ...current.settings, ...patch } }))
      },
      updateMember: (id, patch) => {
        setTeam((current) => ({
          ...current,
          roster: current.roster.map((member) => (member.id === id ? { ...member, ...patch } : member)),
        }))
      },
      addMember: () => {
        if (team.roster.length >= 16) return
        const member: Member = {
          id: crypto.randomUUID(),
          name: 'New teammate',
          level: 'intermediate',
          equipment: 'dumbbells',
          excludedJoints: [],
        }
        setTeam((current) => current.roster.length >= 16
          ? current
          : { ...current, roster: [...current.roster, member] })
        setActiveMemberId((current) => current ?? member.id)
      },
      removeMember: (id) => {
        const roster = team.roster.filter((member) => member.id !== id)
        setTeam((current) => ({ ...current, roster: current.roster.filter((member) => member.id !== id) }))
        setActiveMemberId((current) =>
          current === id ? roster[0]?.id ?? null : current,
        )
      },
      activeMemberId: activeMember?.id ?? null,
      setActiveMemberId,
      activeMember,
      swaps,
      setSwap: (date, memberId, slotId, exerciseId) => {
        setSwaps((current) => ({
          ...current,
          [date]: {
            ...current[date],
            [memberId]: { ...current[date]?.[memberId], [slotId]: exerciseId },
          },
        }))
      },
      clearSwap: (date, memberId, slotId) => {
        setSwaps((current) => {
          const memberSwaps = { ...current[date]?.[memberId] }
          delete memberSwaps[slotId]
          return {
            ...current,
            [date]: { ...current[date], [memberId]: memberSwaps },
          }
        })
      },
      checks,
      toggleCheck: (key) => {
        setChecks((current) => ({ ...current, [key]: !current[key] }))
      },
      logs,
      saveLog: (entry) => {
        setLogs((current) => {
          const existing = current.find(
            (log) => log.date === entry.date && log.memberId === entry.memberId,
          )
          const next: SessionLog = {
            ...entry,
            id: existing?.id ?? crypto.randomUUID(),
            savedAt: new Date().toISOString(),
          }
          const without = current.filter(
            (log) => !(log.date === entry.date && log.memberId === entry.memberId),
          )
          return [next, ...without]
        })
      },
      replaceLogs: setLogs,
      prefs,
      setPrefs: setPrefsState,
      notice,
      setNotice,
      resetDemo: () => {
        const demo = structuredClone(DEMO_TEAM)
        saveDemoTeamExplicitlySelected(true)
        setTeam(demo)
        setActiveMemberId(demo.roster[0].id)
        setSwaps({})
        setNotice({ tone: 'ok', text: 'Demo team restored. Check-ins already on this phone were kept.' })
      },
    }
  }, [activeMember, checks, logs, notice, prefs, swaps, team])

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
}

export function useAppState(): AppStateValue {
  const value = useContext(AppStateContext)
  if (!value) throw new Error('useAppState must be used inside AppStateProvider.')
  return value
}

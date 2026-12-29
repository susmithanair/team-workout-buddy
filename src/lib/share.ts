import { teamConfigSchema, type DecodeResult, type TeamConfig } from '../types/workout.ts'

export function encodeTeam(team: TeamConfig): string {
  const bytes = new TextEncoder().encode(JSON.stringify(team))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  const base64 = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
  return `team=${base64}`
}

export function decodeTeamHash(hash: string): DecodeResult {
  const token = readToken(hash)
  if (!token) {
    return { ok: false, error: 'That invite link is missing a team payload.' }
  }

  try {
    const json = decodeBase64Url(token)
    const data: unknown = JSON.parse(json)
    const parsed = teamConfigSchema.safeParse(data)
    if (!parsed.success) {
      return {
        ok: false,
        error: 'That invite link could not be read. Your saved team was kept.',
      }
    }
    return { ok: true, team: parsed.data }
  } catch {
    return {
      ok: false,
      error: 'That invite link could not be read. Your saved team was kept.',
    }
  }
}

function readToken(hash: string): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  if (!raw) return null
  const token = new URLSearchParams(raw).get('team')
  return token && token.trim().length > 0 ? token.trim() : null
}

function decodeBase64Url(token: string): string {
  const base64 = token.replaceAll('-', '+').replaceAll('_', '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

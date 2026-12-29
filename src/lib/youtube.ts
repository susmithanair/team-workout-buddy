import { youtubeUrlSchema } from '../types/workout.ts'

export function youtubeVideoId(value: string): string | null {
  if (!youtubeUrlSchema.safeParse(value).success) return null
  const url = new URL(value)
  if (url.hostname === 'www.youtube.com' && url.pathname === '/watch') {
    return url.searchParams.get('v')
  }
  const id = url.pathname.split('/').filter(Boolean).at(-1)
  return id || null
}

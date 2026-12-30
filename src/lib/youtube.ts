import { youtubeUrlSchema } from '../types/workout.ts'
import type { Exercise } from '../types/workout.ts'

export function youtubeVideoId(value: string): string | null {
  if (!youtubeUrlSchema.safeParse(value).success) return null
  const url = new URL(value)
  if (url.hostname === 'www.youtube.com' && url.pathname === '/watch') {
    return url.searchParams.get('v')
  }
  const id = url.pathname.split('/').filter(Boolean).at(-1)
  return id || null
}

export function youtubeEmbedUrl(value: string): string | null {
  const videoId = youtubeVideoId(value)
  if (!videoId) return null
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?playsinline=1`
}

export function primaryYoutubeUrl(exercise: Pick<Exercise, 'youtubeUrl' | 'youtube_links'>): string | undefined {
  return exercise.youtubeUrl
    ?? exercise.youtube_links?.find((link) => link.type === 'top_pick')?.url
    ?? exercise.youtube_links?.[0]?.url
}

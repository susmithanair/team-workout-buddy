import { describe, expect, it } from 'vitest'
import { youtubeEmbedUrl } from './youtube.ts'

describe('YouTube embed URLs', () => {
  it.each([
    ['https://www.youtube.com/watch?v=VideoId12345', 'VideoId12345'],
    ['https://youtu.be/VideoId12345', 'VideoId12345'],
    ['https://www.youtube.com/shorts/VideoId12345', 'VideoId12345'],
  ])('builds an inline privacy-enhanced embed for %s', (url, videoId) => {
    expect(youtubeEmbedUrl(url))
      .toBe(`https://www.youtube-nocookie.com/embed/${videoId}?playsinline=1`)
  })

  it('rejects invalid and non-YouTube URLs', () => {
    expect(youtubeEmbedUrl('https://example.com/watch?v=VideoId12345')).toBeNull()
    expect(youtubeEmbedUrl('not a URL')).toBeNull()
  })
})

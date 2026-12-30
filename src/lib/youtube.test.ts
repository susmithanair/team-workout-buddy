import { describe, expect, it } from 'vitest'
import { primaryYoutubeUrl, youtubeEmbedUrl, youtubeVideoId } from './youtube.ts'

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
    expect(youtubeVideoId('https://example.com/watch?v=VideoId12345')).toBeNull()
  })

  it('selects explicit and catalog-ranked primary links in order', () => {
    expect(primaryYoutubeUrl({
      youtubeUrl: 'https://youtu.be/Primary12345',
      youtube_links: [{ title: 'Top', url: 'https://youtu.be/TopPick1234', type: 'top_pick' }],
    })).toBe('https://youtu.be/Primary12345')
    expect(primaryYoutubeUrl({
      youtube_links: [
        { title: 'Alternative', url: 'https://youtu.be/Alternative1', type: 'alternative' },
        { title: 'Top', url: 'https://youtu.be/TopPick1234', type: 'top_pick' },
      ],
    })).toBe('https://youtu.be/TopPick1234')
    expect(primaryYoutubeUrl({
      youtube_links: [{ title: 'Alternative', url: 'https://youtu.be/Alternative1', type: 'alternative' }],
    })).toBe('https://youtu.be/Alternative1')
    expect(primaryYoutubeUrl({})).toBeUndefined()
  })
})

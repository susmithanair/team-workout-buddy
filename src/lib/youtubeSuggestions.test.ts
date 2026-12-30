import { describe, expect, it } from 'vitest'
import {
  buildSuggestionIssueBody,
  buildSuggestionIssueUrl,
  mergeSuggestionIntoCatalog,
  mergeSuggestionIntoCatalogJson,
  normalizeYoutubeUrl,
  parseSuggestionIssueBody,
  type VideoSuggestion,
} from '../../scripts/youtube-suggestion.mjs'

const currentUrl = 'https://youtu.be/OldVideo12_'
const suggestedUrl = 'https://www.youtube.com/watch?v=NewVideo123'

function exercise(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cable-crunches',
    name: 'Cable Crunches',
    youtubeUrl: currentUrl,
    youtube_links: [{
      title: 'Current video',
      url: currentUrl,
      views: 100,
      type: 'top_pick',
    }],
    ...overrides,
  }
}

function suggestion(overrides: Partial<VideoSuggestion> = {}): VideoSuggestion {
  return {
    exerciseId: 'cable-crunches',
    exerciseName: 'Cable Crunches',
    currentPrimaryUrl: currentUrl,
    suggestedUrl,
    type: 'alternative',
    notes: 'Clear form instructions.',
    ...overrides,
  }
}

describe('YouTube suggestion workflow', () => {
  it('normalizes supported YouTube URLs and strips tracking parameters', () => {
    expect(normalizeYoutubeUrl('https://youtube.com/watch?feature=share&v=NewVideo123&utm_source=app'))
      .toBe('https://www.youtube.com/watch?v=NewVideo123')
    expect(normalizeYoutubeUrl('https://youtu.be/NewVideo123?t=25&si=tracking'))
      .toBe('https://www.youtube.com/watch?v=NewVideo123')
    expect(normalizeYoutubeUrl('https://www.youtube.com/shorts/NewVideo123?feature=share'))
      .toBe('https://www.youtube.com/watch?v=NewVideo123')
  })

  it('rejects non-YouTube hosts and invalid video IDs', () => {
    expect(() => normalizeYoutubeUrl('https://youtube.com.evil.example/watch?v=NewVideo123')).toThrow()
    expect(() => normalizeYoutubeUrl('https://www.youtube.com/watch?v=short')).toThrow(/11-character/u)
    expect(() => normalizeYoutubeUrl('http://youtu.be/NewVideo123')).toThrow(/HTTPS/u)
  })

  it('builds and parses the prefilled issue body, requiring video confirmation', () => {
    const body = buildSuggestionIssueBody(suggestion())
    const parsed = parseSuggestionIssueBody(body.replace('- [ ]', '- [x]'))
    expect(parsed).toEqual({
      ...suggestion(),
      currentPrimaryUrl: 'https://www.youtube.com/watch?v=OldVideo12_',
      suggestedUrl,
    })
    expect(() => parseSuggestionIssueBody(body)).toThrow(/Confirm/u)
  })

  it('accepts the legacy None link-type value as unspecified', () => {
    const body = buildSuggestionIssueBody(suggestion())
      .replace('- [ ]', '- [x]')
      .replace('alternative', 'None')
    expect(parseSuggestionIssueBody(body).type).toBeUndefined()
  })

  it('creates an issue URL with all suggestion details prefilled', () => {
    const url = new URL(buildSuggestionIssueUrl('https://github.com/owner/repo', suggestion()))
    expect(url.pathname).toBe('/owner/repo/issues/new')
    expect(url.searchParams.get('template')).toBe('youtube-link-suggestion.md')
    expect(url.searchParams.get('title')).toBe('[Video Suggestion] Cable Crunches')
    expect(url.searchParams.get('labels')).toBe('video-suggestion')
    expect(url.searchParams.get('body')).toBe([
      '### Exercise ID',
      '`cable-crunches`',
      '',
      '### Exercise Name',
      'Cable Crunches',
      '',
      '### Current Primary YouTube URL',
      'https://www.youtube.com/watch?v=OldVideo12_',
      '',
      '### Suggested YouTube URL',
      suggestedUrl,
      '',
      '### Link Type',
      'alternative',
      '',
      '### Notes',
      'Clear form instructions.',
      '',
      '### Confirmation',
      '- [ ] I confirm the video is public and accurately demonstrates this exercise.',
    ].join('\n'))
  })

  it('prefills sensible values when optional suggestion details are absent', () => {
    const url = new URL(buildSuggestionIssueUrl(
      'https://github.com/owner/repo',
      suggestion({ currentPrimaryUrl: null, type: undefined, notes: undefined }),
    ))
    const body = url.searchParams.get('body')

    expect(body).toContain('### Current Primary YouTube URL\nNot provided')
    expect(body).toContain('### Link Type\nNot specified')
    expect(body).toContain('### Notes\nNot provided')
  })

  it('adds an alternative without replacing the current primary or mutating the catalog', () => {
    const original = exercise()
    const result = mergeSuggestionIntoCatalog([original], suggestion(), 'Useful tutorial')
    const updated = result[0]

    expect(updated?.youtubeUrl).toBe(currentUrl)
    expect(updated?.youtube_links).toEqual([
      original.youtube_links[0],
      {
        title: 'Useful tutorial',
        url: suggestedUrl,
        type: 'alternative',
        notes: 'Clear form instructions.',
      },
    ])
    expect(original.youtube_links).toHaveLength(1)
  })

  it('promotes a top pick and keeps the former primary as an alternative', () => {
    const result = mergeSuggestionIntoCatalog(
      [exercise()],
      suggestion({ type: 'top_pick' }),
      'New primary video',
    )
    const updated = result[0]

    expect(updated?.youtubeUrl).toBe(suggestedUrl)
    expect(updated?.youtube_links).toEqual([
      expect.objectContaining({ url: currentUrl, type: 'alternative' }),
      expect.objectContaining({ url: suggestedUrl, type: 'top_pick' }),
    ])
  })

  it('replaces only the target exercise object in catalog JSON', () => {
    const text = `${JSON.stringify([exercise(), { id: 'other', name: 'Other' }], null, 2)}\n`
    const updatedText = mergeSuggestionIntoCatalogJson(text, suggestion(), 'Useful tutorial')
    const parsed = JSON.parse(updatedText)

    expect(parsed[0].youtube_links).toHaveLength(2)
    expect(parsed[1]).toEqual({ id: 'other', name: 'Other' })
    expect(text).not.toContain(suggestedUrl)
  })

  it('rejects unknown exercises, mismatched names, and stale primary URLs', () => {
    expect(() => mergeSuggestionIntoCatalog([], suggestion(), 'title')).toThrow(/not found/u)
    expect(() => mergeSuggestionIntoCatalog(
      [exercise()],
      suggestion({ exerciseName: 'Different Exercise' }),
      'title',
    )).toThrow(/does not match/u)
    expect(() => mergeSuggestionIntoCatalog(
      [exercise()],
      suggestion({ currentPrimaryUrl: 'https://youtu.be/OtherVid123' }),
      'title',
    )).toThrow(/changed/u)
  })
})

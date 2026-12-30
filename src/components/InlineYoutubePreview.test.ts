// @vitest-environment jsdom
/// <reference types="node" />

import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { InlineYoutubePreview } from './InlineYoutubePreview.tsx'

afterEach(cleanup)

describe('InlineYoutubePreview', () => {
  it('renders an accessible disclosure with an inline, lazy, iOS-friendly player', () => {
    const markup = renderToStaticMarkup(createElement(InlineYoutubePreview, {
      url: 'https://youtu.be/VideoId12345',
      exerciseName: 'Goblet Squat',
    }))

    expect(markup).toContain('<details class="youtube-preview">')
    expect(markup).toContain('<summary aria-label="Toggle inline video for Goblet Squat">')
    expect(markup).toContain('<span class="youtube-preview-close">Close video</span>')
    expect(markup).toContain('src="https://www.youtube-nocookie.com/embed/VideoId12345?playsinline=1"')
    expect(markup).toContain('title="Goblet Squat video"')
    expect(markup).toContain('loading="lazy"')
  })

  it('keeps a link to the original YouTube video', () => {
    const markup = renderToStaticMarkup(createElement(InlineYoutubePreview, {
      url: 'https://youtu.be/VideoId12345',
      exerciseName: 'Goblet Squat',
    }))

    expect(markup).toContain('href="https://youtu.be/VideoId12345"')
    expect(markup).toContain('Open on YouTube')
  })

  it('expands and collapses the player from its preview and handles a missing thumbnail', () => {
    const { container } = render(createElement(InlineYoutubePreview, {
      url: 'https://youtu.be/VideoId12345',
      exerciseName: 'Goblet Squat',
    }))
    const disclosure = container.querySelector('details')
    const summary = container.querySelector('summary')
    const thumbnail = container.querySelector('img')

    expect(disclosure?.open).toBe(false)
    fireEvent.click(summary!)
    expect(disclosure?.open).toBe(true)
    expect(screen.getByTitle('Goblet Squat video')).toBeTruthy()
    fireEvent.click(summary!)
    expect(disclosure?.open).toBe(false)

    fireEvent.error(thumbnail!)
    expect(screen.getByText('Thumbnail unavailable · video requires internet')).toBeTruthy()
  })

  it('hides the placeholder and retains a close control while the player is open', () => {
    const styles = readFileSync(resolve(process.cwd(), 'src/App.css'), 'utf8')

    expect(styles).toMatch(/\.youtube-preview\[open\] > summary > img,[\s\S]*?\.youtube-preview\[open\] \.youtube-preview-fallback\s*\{\s*display:\s*none;/)
    expect(styles).toMatch(/\.youtube-preview\[open\] \.youtube-preview-close\s*\{\s*display:\s*block;/)
  })
})

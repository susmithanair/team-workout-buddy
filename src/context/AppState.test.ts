// @vitest-environment jsdom
import { createElement, useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DEMO_TEAM } from '../data/demo.ts'
import { encodeTeam } from '../lib/share.ts'
import { AppStateProvider, useAppState } from './AppState.tsx'

function StateHarness() {
  const state = useAppState()
  const [addedId, setAddedId] = useState<string | null>(null)
  const firstId = state.team.roster[0]?.id ?? ''

  return createElement('section', null,
    createElement('output', { 'data-testid': 'roster' }, state.team.roster.map((member) => member.name).join(',')),
    createElement('output', { 'data-testid': 'active' }, state.activeMember?.id ?? 'none'),
    createElement('output', { 'data-testid': 'added' }, addedId ?? 'none'),
    createElement('output', { 'data-testid': 'settings' }, String(state.team.settings.daysPerWeek)),
    createElement('output', { 'data-testid': 'swaps' }, JSON.stringify(state.swaps)),
    createElement('output', { 'data-testid': 'checks' }, JSON.stringify(state.checks)),
    createElement('output', { 'data-testid': 'logs' }, String(state.logs.length)),
    createElement('output', { 'data-testid': 'notice' }, state.notice?.text ?? 'none'),
    createElement('button', { onClick: () => state.updateSettings({ daysPerWeek: 5 }) }, 'Update settings'),
    createElement('button', {
      onClick: () => state.updateMember(firstId, { name: 'Updated member' }),
    }, 'Update member'),
    createElement('button', { onClick: () => setAddedId(state.addMember()) }, 'Add member'),
    createElement('button', { onClick: () => state.removeMember(firstId) }, 'Remove first'),
    createElement('button', {
      onClick: () => state.replaceTeam({ version: 1, roster: [], settings: state.team.settings }),
    }, 'Replace with empty'),
    createElement('button', { onClick: () => state.setActiveMemberId(null) }, 'Clear active'),
    createElement('button', {
      onClick: () => state.setSwap('2026-06-01', firstId, 'slot-1', 'squat'),
    }, 'Set swap'),
    createElement('button', {
      onClick: () => state.clearSwap('2026-06-01', firstId, 'slot-1'),
    }, 'Clear swap'),
    createElement('button', { onClick: () => state.toggleCheck('check-1') }, 'Toggle check'),
    createElement('button', {
      onClick: () => state.saveLog({
        date: '2026-06-01', memberId: firstId, memberName: 'Alex',
        completed: true, rpe: 6, soreness: 2, note: '',
      }),
    }, 'Save log'),
    createElement('button', { onClick: () => state.replaceLogs([]) }, 'Clear logs'),
    createElement('button', {
      onClick: () => state.setPrefs({ sound: false, vibrate: false, autoRest: false }),
    }, 'Update preferences'),
    createElement('button', {
      onClick: () => state.setNotice({ tone: 'bad', text: 'Test notice' }),
    }, 'Set notice'),
    createElement('button', { onClick: () => state.setNotice(null) }, 'Clear notice'),
  )
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe('AppStateProvider', () => {
  it('loads a shared roster, updates state, and supports member, workout, log, and notice actions', () => {
    localStorage.clear()
    window.history.replaceState(null, '', `/#${encodeTeam(DEMO_TEAM)}`)
    render(createElement(AppStateProvider, null, createElement(StateHarness)))

    expect(screen.getByTestId('roster').textContent).toContain('Alex')
    expect(screen.getByTestId('notice').textContent).toContain('Invite link loaded')
    expect(window.location.hash).toBe('')

    fireEvent.click(screen.getByRole('button', { name: 'Update settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Update member' }))
    expect(screen.getByTestId('settings').textContent).toBe('5')
    expect(screen.getByTestId('roster').textContent).toContain('Updated member')

    fireEvent.click(screen.getByRole('button', { name: 'Set swap' }))
    expect(screen.getByTestId('swaps').textContent).toContain('squat')
    fireEvent.click(screen.getByRole('button', { name: 'Clear swap' }))
    expect(screen.getByTestId('swaps').textContent).not.toContain('squat')
    fireEvent.click(screen.getByRole('button', { name: 'Toggle check' }))
    expect(screen.getByTestId('checks').textContent).toContain('true')

    fireEvent.click(screen.getByRole('button', { name: 'Save log' }))
    expect(screen.getByTestId('logs').textContent).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: 'Clear logs' }))
    expect(screen.getByTestId('logs').textContent).toBe('0')
    fireEvent.click(screen.getByRole('button', { name: 'Update preferences' }))
    fireEvent.click(screen.getByRole('button', { name: 'Set notice' }))
    expect(screen.getByTestId('notice').textContent).toBe('Test notice')
    fireEvent.click(screen.getByRole('button', { name: 'Clear notice' }))
    expect(screen.getByTestId('notice').textContent).toBe('none')

    fireEvent.click(screen.getByRole('button', { name: 'Add member' }))
    const addedMemberId = screen.getByTestId('added').textContent
    expect(addedMemberId).not.toBe('none')
    expect(screen.getByTestId('active').textContent).toBe('demo-alex')
    fireEvent.click(screen.getByRole('button', { name: 'Remove first' }))
    expect(screen.getByTestId('active').textContent).toBe('demo-jordan')
    for (let index = 0; index < 13; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Add member' }))
    }
    expect(screen.getByTestId('roster').textContent?.split(',')).toHaveLength(16)
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }))
    expect(screen.getByTestId('added').textContent).toBe('none')
    fireEvent.click(screen.getByRole('button', { name: 'Clear active' }))
    expect(screen.getByTestId('active').textContent).toBe('none')
    fireEvent.click(screen.getByRole('button', { name: 'Replace with empty' }))
    expect(screen.getByTestId('active').textContent).toBe('none')
  })
})

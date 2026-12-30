// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App.tsx'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('workout app navigation', () => {
  it('supports guest setup and navigation through the main tabs', () => {
    localStorage.clear()
    render(createElement(App))

    expect(screen.getByRole('heading', { name: 'Team Workout Buddy' })).toBeTruthy()
    expect(screen.getByText(/Guest mode keeps your workouts/u)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Manage teammates' }))
    expect(screen.getByRole('dialog', { name: 'Manage teammates' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '+ Add teammate' }))
    fireEvent.click(screen.getByText('New teammate'))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Jordan' } })
    expect(screen.getByDisplayValue('Jordan')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close teammate manager' }))

    fireEvent.click(screen.getByRole('button', { name: 'Library' }))
    expect(screen.getByRole('heading', { name: 'Exercise library' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Workout Planner' }))
    expect(screen.getByRole('heading', { name: 'Workout planner' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Check-In & Recap' }))
    expect(screen.getByRole('heading', { name: 'Check in & recap' })).toBeTruthy()
  }, 30_000)
})

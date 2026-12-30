import { afterEach, describe, expect, it, vi } from 'vitest'
import { playTimerChime, primeAudio, pulseVibration } from './feedback.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('audio and vibration feedback', () => {
  it('safely skips missing browser APIs and plays a primed timer chime', () => {
    vi.stubGlobal('window', {})
    playTimerChime()
    primeAudio()

    const oscillator = {
      type: '',
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }
    const gain = {
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    }
    const context = {
      currentTime: 3,
      state: 'suspended',
      destination: {},
      resume: vi.fn(),
      createOscillator: vi.fn(() => oscillator),
      createGain: vi.fn(() => gain),
    }
    const AudioConstructor = vi.fn(function AudioContextMock() {
      return context
    })
    vi.stubGlobal('window', { webkitAudioContext: AudioConstructor })

    primeAudio()
    primeAudio()
    expect(AudioConstructor).toHaveBeenCalledTimes(1)
    expect(context.resume).toHaveBeenCalledTimes(2)
    playTimerChime()
    expect(oscillator.type).toBe('sine')
    expect(oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(740, 3)
    expect(oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(880, 3.12)
    expect(oscillator.start).toHaveBeenCalledWith(3)
    expect(oscillator.stop).toHaveBeenCalledWith(3.4)
    expect(gain.gain.exponentialRampToValueAtTime).toHaveBeenCalledTimes(2)

    context.state = 'running'
    primeAudio()
    expect(context.resume).toHaveBeenCalledTimes(2)
  })

  it('uses vibration when supported and does nothing when it is absent', () => {
    const vibrate = vi.fn()
    vi.stubGlobal('navigator', { vibrate })
    pulseVibration()
    expect(vibrate).toHaveBeenCalledWith([180, 80, 180])

    vi.stubGlobal('navigator', {})
    expect(() => pulseVibration()).not.toThrow()
  })
})

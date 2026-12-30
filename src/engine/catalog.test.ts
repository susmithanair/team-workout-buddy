import { describe, expect, it } from 'vitest'
import { exercises, exerciseById, loadExercises } from './catalog.ts'

describe('exercise catalog', () => {
  it('loads a valid catalog and finds or misses an exercise by ID', () => {
    expect(loadExercises(exercises)).toEqual(exercises)
    expect(exerciseById(exercises, exercises[0]!.id)).toEqual(exercises[0])
    expect(exerciseById(exercises, 'not-in-catalog')).toBeUndefined()
  })

  it('rejects an invalid catalog', () => {
    expect(() => loadExercises([])).toThrow('Exercise library failed validation.')
  })
})

import { describe, expect, it } from 'vitest'
import { exercises } from './catalog.ts'
import { mergeCatalog } from './library.ts'
import type { CustomExercise } from '../types/workout.ts'

describe('mergeCatalog', () => {
  it('adds custom exercises and lets matching custom IDs replace base entries without mutation', () => {
    const base = exercises.slice(0, 2)
    const replacement = {
      ...base[0]!,
      name: 'Personal variation',
      source: 'custom',
    } satisfies CustomExercise
    const added = { ...replacement, id: 'personal-new', name: 'New movement' }

    const result = mergeCatalog(base, [replacement, added])

    expect(result).toHaveLength(3)
    expect(result.find((exercise) => exercise.id === replacement.id)?.name).toBe('Personal variation')
    expect(result.find((exercise) => exercise.id === added.id)?.source).toBe('custom')
    expect(base[0]?.name).not.toBe('Personal variation')
  })
})

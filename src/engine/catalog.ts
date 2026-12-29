import exercisesJson from '../data/exercises.json' with { type: 'json' }
import { exerciseListSchema, type Exercise } from '../types/workout.ts'

export function loadExercises(data: unknown = exercisesJson): Exercise[] {
  const parsed = exerciseListSchema.safeParse(data)
  if (!parsed.success) {
    throw new Error('Exercise library failed validation.')
  }
  return parsed.data
}

export const exercises: Exercise[] = loadExercises()

export function exerciseById(catalog: readonly Exercise[], id: string): Exercise | undefined {
  return catalog.find((exercise) => exercise.id === id)
}

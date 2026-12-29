import type { CustomExercise, Exercise } from '../types/workout.ts'

export function mergeCatalog(
  baseCatalog: readonly Exercise[],
  customExercises: readonly CustomExercise[],
): Exercise[] {
  const merged = new Map(baseCatalog.map((exercise) => [exercise.id, exercise]))
  for (const exercise of customExercises) {
    merged.set(exercise.id, { ...exercise })
  }
  return [...merged.values()]
}

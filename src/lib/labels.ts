import type { Equipment, Focus, Joint, Level, Pattern } from '../types/workout.ts'

export const LEVEL_LABEL: Record<Level, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  scaled: 'Scaled',
}

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  bodyweight: 'Bodyweight',
  dumbbells: 'Dumbbells',
  full_gym: 'Full gym',
}

export const FOCUS_LABEL: Record<Focus, string> = {
  full_body: 'Full body',
  upper_lower: 'Upper / lower',
  push_pull_legs: 'Push, pull, legs',
  circuit: 'Circuit',
}

export const PATTERN_LABEL: Record<Pattern, string> = {
  push: 'Push',
  pull: 'Pull',
  hinge: 'Hinge',
  squat: 'Squat',
  lunge: 'Lunge',
  core: 'Core',
  conditioning: 'Conditioning',
}

export const JOINT_LABEL: Record<Joint, string> = {
  shoulder: 'Shoulder',
  elbow: 'Elbow',
  wrist: 'Wrist',
  hip: 'Hip',
  knee: 'Knee',
  ankle: 'Ankle',
  low_back: 'Low back',
  neck: 'Neck',
}

export function jointLabel(joint: string): string {
  return JOINT_LABEL[joint as Joint] ?? joint.replaceAll('_', ' ')
}

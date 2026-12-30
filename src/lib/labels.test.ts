import { describe, expect, it } from 'vitest'
import { jointLabel } from './labels.ts'

describe('jointLabel', () => {
  it('uses configured labels and formats unknown identifiers', () => {
    expect(jointLabel('low_back')).toBe('Low back')
    expect(jointLabel('new_joint_flag')).toBe('new joint flag')
  })
})

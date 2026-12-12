import { describe, expect, it } from 'vitest'

import { modelLabel } from '../../../plugin/core/model/ids'

describe('modelLabel', () => {
  it('shortens a Claude model id to its family and version', () => {
    expect(modelLabel('claude-sonnet-5-5')).toBe('Sonnet 5.5')
    expect(modelLabel('claude-opus-5')).toBe('Opus 5')
  })

  it('reads through the suffixes and prefixes baseModelId strips', () => {
    expect(modelLabel('claude-opus-5-5[1m]')).toBe('Opus 5.5')
    expect(modelLabel('us.anthropic.claude-haiku-5-5-v1:0')).toBe('Haiku 5.5')
    expect(modelLabel('claude-fable-5-2@20260801')).toBe('Fable 5.2')
  })

  it('returns anything else as its base id', () => {
    expect(modelLabel('claude-sonnet-5-5-preview')).toBe('claude-sonnet-5-5-preview')
    expect(modelLabel('gpt-x')).toBe('gpt-x')
  })
})

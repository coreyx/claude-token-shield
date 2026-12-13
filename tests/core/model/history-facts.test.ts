import { describe, expect, it } from 'vitest'

import { historyFacts, initialState, reduce, touchPredatesResume } from '../../../plugin/core/model/reduce'
import type { EventRecord, ResumeInfo } from '../../../plugin/core/model/types'
import { request } from './fixtures'

const T = Date.UTC(2026, 0, 1, 12, 0)

describe('historyFacts', () => {
  it('orders requests and events by time, an event first when they tie', () => {
    const r1 = request(T)
    const r2 = request(T + 60_000)
    const sw: EventRecord = { ts: T + 60_000, kind: 'model_switch', detail: { from: 'claude-opus-5-5', to: 'claude-sonnet-5-5' } }
    const late: EventRecord = { ts: T + 120_000, kind: 'compaction' }
    const facts = historyFacts([r2, r1], [late, sw])
    expect(facts.map(f => f.kind)).toEqual(['request', 'event', 'request', 'event'])
    expect(facts[0]).toEqual({ kind: 'request', request: r1 })
    expect(facts[1]).toEqual({ kind: 'event', event: sw })
  })

  it('replayed, leaves the last request as the last touch and later events pending', () => {
    const r1 = request(T)
    const after: EventRecord = { ts: T + 60_000, kind: 'model_switch', detail: { from: 'claude-opus-5-5', to: 'claude-sonnet-5-5' } }
    const state = historyFacts([r1], [after]).reduce(reduce, initialState())
    expect(state.lastTouch?.tsStart).toBe(T)
    expect(state.pending).toEqual([after])
  })

  it('gives nothing for no history', () => {
    expect(historyFacts([], [])).toEqual([])
  })
})

describe('touchPredatesResume', () => {
  const touch = request(T, { durationMs: 5_000 })
  const resume = (secondsAgo: number, at = T + 3_600_000): ResumeInfo => ({ ts: at, source: 'resume', secondsSinceLastResponse: secondsAgo })

  it('is stale when the last response came more than a minute after the request ended', () => {
    // The request ended at T + 5 s; a last response at T + 66 s is past the slack.
    expect(touchPredatesResume(touch, resume(3_600 - 66))).toBe(true)
  })

  it('is the same request when the last response falls within the slack', () => {
    expect(touchPredatesResume(touch, resume(3_600 - 64))).toBe(false)
    expect(touchPredatesResume(touch, resume(3_600))).toBe(false)
  })

  it('keeps the touch when the resume carries no timing, or there is none', () => {
    expect(touchPredatesResume(touch, { ts: T + 3_600_000, source: 'resume', likelyExpired: true })).toBe(false)
    expect(touchPredatesResume(null, resume(10))).toBe(false)
  })

  it('drops a stale touch from the model when the resume arrives', () => {
    const state = [{ kind: 'request', request: touch } as const, { kind: 'resume', resume: resume(60) } as const].reduce(reduce, initialState())
    expect(state.lastTouch).toBeNull()
    expect(state.requests).toHaveLength(1)
  })
})

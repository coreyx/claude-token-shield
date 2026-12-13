import { describe, expect, it } from 'vitest'

import { effectivePending } from '../../../plugin/core/assess/events'
import type { EventRecord } from '../../../plugin/core/model/types'

const sw = (ts: number, from: string, to: string): EventRecord => ({ ts, kind: 'model_switch', detail: { from, to } })
const ttl: EventRecord = { ts: 3, kind: 'ttl_bucket_change', detail: { from: '1h', to: '5m' } }
const effort: EventRecord = { ts: 4, kind: 'effort_change' }

describe('effectivePending', () => {
  it('drops model switches that land back on the starting model', () => {
    expect(effectivePending([sw(1, 'claude-opus-5-5', 'claude-sonnet-5-5'), sw(2, 'claude-sonnet-5-5', 'claude-opus-5-5')])).toEqual([])
  })

  it('compares base models, so a context-size or provider suffix still nets out', () => {
    expect(effectivePending([sw(1, 'claude-opus-5-5[1m]', 'claude-sonnet-5-5'), sw(2, 'claude-sonnet-5-5', 'us.anthropic.claude-opus-5-5')])).toEqual([])
  })

  it('keeps every switch when the session ends on another model', () => {
    const events = [sw(1, 'claude-opus-5-5', 'claude-sonnet-5-5'), sw(2, 'claude-sonnet-5-5', 'claude-haiku-5-5')]
    expect(effectivePending(events)).toEqual(events)
  })

  it('keeps a single switch', () => {
    const events = [sw(1, 'claude-opus-5-5', 'claude-sonnet-5-5')]
    expect(effectivePending(events)).toEqual(events)
  })

  it('leaves other events standing when the switches net out', () => {
    expect(effectivePending([sw(1, 'claude-opus-5-5', 'claude-sonnet-5-5'), ttl, sw(2, 'claude-sonnet-5-5', 'claude-opus-5-5'), effort])).toEqual([ttl, effort])
  })

  it('keeps switches it cannot compare', () => {
    const events: EventRecord[] = [{ ts: 1, kind: 'model_switch' }, sw(2, 'claude-sonnet-5-5', 'claude-opus-5-5')]
    expect(effectivePending(events)).toEqual(events)
  })

  it('returns no events for none', () => {
    expect(effectivePending([])).toEqual([])
  })
})

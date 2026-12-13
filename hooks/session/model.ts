import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Assessment, LearnedRates } from '../../core/assess/types'
import { initialState, reduce } from '../../core/model/reduce'
import type { Fact, SessionState } from '../../core/model/types'
import { EMPTY_LOG, logNotification, nextBoundary, notify } from '../../core/notify/notify'
import type { NotifyLog } from '../../core/notify/notify'
import type { Evaluation } from '../../core/pipeline'
import { evaluate } from '../../core/pipeline'
import { bandText, notificationText } from '../../core/render/band'
import { glyphSet } from '../../core/render/format'
import { renderSegment } from '../../core/render/segment'
import { reportFailure } from '../host/failure'
import { recordRecommendation } from '../persist/history'
import { host } from '../host/host'
import type { TokenShieldBand } from '../../types'

/**
 * The band's value (the same $.state slot ui/band.tsx reads). Declared here as
 * well because the validator reads each atom where it is used.
 */
const bandAtom = atom({ plugin: 'token-shield', key: 'band' } as const, null as TokenShieldBand)

/**
 * The mod's session model (design D1): the core's reducer state, fed by the
 * adapters, and the latest evaluation, cached so the gate and renders read it
 * without recomputing (REQ-21.0.2). It recomputes when a fact arrives, a timer
 * fires, or a read comes more than a second after the last computation.
 */

let state: SessionState = initialState()
let cached: { readonly ev: Evaluation; readonly at: number } | null = null

// The model is kept in $.state under token-shield/session, so a reload of the
// module picks the session up again. The reference is written out at each
// call because the engine checks $.state references in the source.

/** The state last written to token-shield/session, so an unchanged model isn't written again. */
let saved: SessionState | null = null

/** Starts the model over for a new session. */
export function resetModel(): void {
  state = initialState()
  saved = null
  cached = null
  learned = undefined
}

/**
 * Picks the model up from the session's state after a reload of the module.
 * Claude Code reloads a plugin when one of its settings changes, which starts
 * the module's variables over: without this, "Last request" and every
 * lever's cost went back to unknown mid-session. A saved model from another
 * session is ignored.
 *
 * @param $ the engine interface
 * @param sessionId this session's id
 * @returns whether a model was restored
 */
export async function restoreModel($: EngineInterface, sessionId: string): Promise<boolean> {
  try {
    const { value } = await $.state.get({ plugin: 'token-shield', key: 'session' })
    if (value === undefined || value === null || value.sessionId !== sessionId) return false
    state = value.model as SessionState
    saved = state
    cached = null
    return true
  } catch (err) {
    reportFailure($, 'restore model', err)
    return false
  }
}

/**
 * Builds the model from facts read back from the session's own history, for
 * a session continued in a new process, where $.state holds nothing to
 * restore. The live facts that follow are applied on top as usual.
 *
 * @param facts the replayed facts, oldest first
 */
export function seedModel(facts: readonly Fact[]): void {
  for (const f of facts) state = reduce(state, f)
  cached = null
  // What the history says is where the session stands, not a change the person just saw happen.
  quietNext = facts.length > 0
}

/** Writes the model to the session's state when it changed since the last write. */
async function saveModel($: EngineInterface): Promise<void> {
  const h = host()
  if (h === null || state === saved) return
  try {
    await $.state.set({ plugin: 'token-shield', key: 'session' }, { sessionId: h.sessionId, model: state })
    saved = state
  } catch (err) {
    reportFailure($, 'save model', err)
  }
}

/** The current reducer state. */
export function modelState(): SessionState {
  return state
}

/**
 * Feeds facts into the model; the next read recomputes.
 *
 * @param facts what an adapter observed
 */
export function applyFacts(...facts: readonly Fact[]): void {
  for (const f of facts) state = reduce(state, f)
  cached = null
}

/** Whether a main turn is running: set by its first step, cleared when it completes. */
let turnRunning = false

/** Marks a main turn as running or done (design D7 answers a mid-turn /cache-check differently). */
export function setTurnRunning(running: boolean): void {
  turnRunning = running
}

/** Whether a main turn is running now. */
export function isTurnRunning(): boolean {
  return turnRunning
}

/**
 * A fresh evaluation in a given check mode (verbose adds the timeline, diff
 * the changes), for /cache-check; it doesn't replace the cached one.
 *
 * @param $ the engine interface
 * @param mode the check view's mode
 */
export async function evaluateFor($: EngineInterface, mode: 'default' | 'verbose' | 'diff'): Promise<Evaluation | null> {
  const h = host()
  if (h === null || !h.enabled) return null
  if (h.data === null) throw new Error('shared data unavailable')
  return evaluate(state, await $.clock.now(), {
    rules: h.data.rules,
    prices: h.data.prices,
    env: h.env,
    ccVersion: h.ccVersion,
    warnWindowsSec: { '1h': h.config.warnWindow1hSec, '5m': h.config.warnWindow5mSec },
    defaultModel: await $.session.model(),
    mode,
    ...(learned !== undefined ? { learned } : {}),
  })
}

/** Rates learned from the user's history at session start (D19); the priors until then. */
let learned: LearnedRates | undefined

/**
 * Hands the assessor the rates calibration learned; the next read recomputes.
 *
 * @param rates the learned rates, or `undefined` to use the priors
 */
export function setLearned(rates: LearnedRates | undefined): void {
  learned = rates
  cached = null
}

/** How long a cached evaluation serves reads. */
const FRESH_MS = 1000

/**
 * The current evaluation, recomputed when stale; `null` while cache features
 * are off or the data couldn't be loaded.
 *
 * @param $ the engine interface
 * @param force recompute even if fresh (a timer or a new fact)
 */
export async function currentEvaluation($: EngineInterface, force = false): Promise<Evaluation | null> {
  const h = host()
  if (h === null || !h.enabled) return null
  if (h.data === null) throw new Error('shared data unavailable')
  const now = await $.clock.now()
  if (!force && cached !== null && now - cached.at < FRESH_MS) return cached.ev
  const ev = evaluate(state, now, {
    rules: h.data.rules,
    prices: h.data.prices,
    env: h.env,
    ccVersion: h.ccVersion,
    warnWindowsSec: { '1h': h.config.warnWindow1hSec, '5m': h.config.warnWindow5mSec },
    defaultModel: await $.session.model(),
    mode: 'default',
    ...(learned !== undefined ? { learned } : {}),
  })
  cached = { ev, at: now }
  return ev
}

/** The assessment the last toast decision saw, the toast log and the boundary timer. */
let previous: Assessment | null = null

/** Set after a replay: the next publish records its assessment as the baseline, with no toast. */
let quietNext = false
let toastLog: NotifyLog = EMPTY_LOG
let boundary: { cancel: () => void } | null = null

/**
 * Counts a toast shown outside the notification policy (a guard or gate
 * warning) as the latest non-critical toast, so the transition toast its
 * action causes stays quiet: one toast for one action (REQ-9.0.2, D13).
 *
 * @param now epoch ms
 */
export function noteToast(now: number): void {
  toastLog = { lastAt: now }
}

/** The state and lever of the recommendation last recorded, so each change is recorded once. */
let recorded: string | null = null

/** Records the recommendation when it changes, with every quote (AC 4.5, D18). */
function recordIfChanged(ev: Evaluation): void {
  const key = `${ev.a.state}|${ev.rec.lever}`
  if (key === recorded || ev.a.state === 'UNKNOWN') return
  recorded = key
  recordRecommendation({
    ts: ev.a.at,
    state: ev.a.state,
    lever: ev.rec.lever,
    pHit: ev.a.pHit,
    readUsd: ev.cost?.usd?.warm ?? null,
    writeUsd: ev.cost?.usd?.cold ?? null,
    quotes: ev.quotes.map(q => ({ lever: q.lever, nowUsd: q.now.usd, perTurnUsd: q.perTurnAfter?.usd ?? null })),
  })
}

/** Starts the UI state over for a new session. */
export function resetPublishing(): void {
  recorded = null
  previous = null
  quietNext = false
  toastLog = EMPTY_LOG
  boundary?.cancel()
  boundary = null
}

/**
 * Recomputes and redraws: the status segment (REQ-8), the band (REQ-9.0.3),
 * at most one toast for the transition (D13), and one timer at the next
 * boundary so EXPIRING and COLD show on time in an idle session (REQ-9.0.5).
 * Called after every fact and tick.
 *
 * @param $ the engine interface
 */
export async function publish($: EngineInterface): Promise<Evaluation | null> {
  await saveModel($)
  const ev = await currentEvaluation($, true)
  const h = host()
  if (ev === null || h === null || h.data === null) return ev
  const glyphs = glyphSet(h.config.glyphs)
  const text = { glyphs, strings: h.data.strings, display: h.data.rules.display, tzOffsetMin: h.tzOffsetMin }
  $.ui.status(renderSegment(ev.a, ev.cost, { ...text, billing: ev.billing }))
  recordIfChanged(ev)

  const band = bandText(ev.view, text)
  const lever = ev.rec.lever === 'none' ? null : ev.rec.lever
  // While EXPIRING the band offers a keep-alive; it starts only after its own confirmation (REQ-15.0.4).
  const actions = ev.a.state === 'EXPIRING' ? ['keepalive'] : []
  await update($, bandAtom, current => (keepsBand(current, ev.a.state) ? current : band === null ? null : { mode: 'state' as const, text: band, lever, actions }))

  const now = ev.a.at
  const n = quietNext ? null : notify(previous, ev.a, toastLog, h.config, now)
  quietNext = false
  if (n !== null) {
    $.ui.toast(notificationText(n, text))
    toastLog = logNotification(toastLog, n, now)
  }
  previous = ev.a

  boundary?.cancel()
  boundary = null
  const at = nextBoundary(ev.a, now)
  // A little past the boundary, so the recomputation lands on the new side of it.
  if (at !== null) boundary = $.clock.after(at - now + 50, () => void republish($))
  return ev
}

/**
 * Whether a redraw keeps the band as it is. A confirmation stays until it's
 * answered; a running keep-alive's (it ends with it); the guard's band while the cache is still warm (it has its own
 * clearing); the gate's hold while the cache is still lost; resume guidance
 * until the first prompt while the cache is lost or unknown. Everything else
 * follows the cache state.
 */
function keepsBand(current: TokenShieldBand, state: string): boolean {
  if (current === null) return false
  const lost = state === 'COLD' || state === 'INVALIDATED'
  // Resume guidance stays until the first prompt, unless the cache turns out warm.
  const resumeHolds = current.mode === 'resume' && (lost || state === 'UNKNOWN')
  return current.mode === 'confirm' || current.mode === 'keepalive' || (current.mode === 'guard' && !lost) || (current.mode === 'gate' && lost) || resumeHolds
}

/** A timer's redraw; a failure is reported, never thrown into the engine. */
async function republish($: EngineInterface): Promise<void> {
  try {
    await publish($)
  } catch (err) {
    reportFailure($, 'boundary timer', err)
  }
}

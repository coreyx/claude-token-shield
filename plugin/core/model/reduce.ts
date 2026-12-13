/**
 * The session reducer: `(state, fact) → state`, pure and allocation-light, so
 * the same code runs in the mod, in tests, in the backtest and over stored
 * history (design.md, D1).
 */

import { valueOf } from './snapshot';
import type { EventRecord, Fact, NativeSnapshot, RequestRecord, ResumeInfo, SessionState } from './types';
import { EVENT_LOG_LIMIT, REQUEST_LOG_LIMIT } from './types';

/** The state of a session nothing has been observed in yet. */
export function initialState(): SessionState {
  return { lastSnapshot: null, requests: [], lastTouch: null, pending: [], events: [], resume: null };
}

/**
 * Feeds one fact into the session model and returns the new state; the input
 * state is never changed.
 *
 * @param state the current state
 * @param fact what was observed
 */
export function reduce(state: SessionState, fact: Fact): SessionState {
  switch (fact.kind) {
    case 'snapshot':
      return applySnapshot(state, fact.snapshot);
    case 'request':
      return applyRequest(state, fact.request);
    case 'event':
      return addEvent(state, fact.event);
    case 'resume':
      // A touch older than Claude Code's own last response came from a stale
      // history; the resume's timing replaces it.
      return { ...state, resume: fact.resume, lastTouch: touchPredatesResume(state.lastTouch, fact.resume) ? null : state.lastTouch };
  }
}

/**
 * Keeps the newest snapshot and records a TTL change between consecutive
 * snapshots (REQ-1.0.3). A snapshot older than the one held is ignored, so a
 * late file read can't roll the state back.
 */
function applySnapshot(state: SessionState, snapshot: NativeSnapshot): SessionState {
  const previous = state.lastSnapshot;
  if (previous !== null && snapshot.receivedAt < previous.receivedAt) return state;
  const next = { ...state, lastSnapshot: snapshot };
  const from = previous?.promptCache ? valueOf(previous.promptCache.ttl) : undefined;
  const to = snapshot.promptCache ? valueOf(snapshot.promptCache.ttl) : undefined;
  // Only a change between two known TTLs is an event; an absent TTL on either side says nothing.
  const withTtl =
    from !== undefined && to !== undefined && from !== to ? addEvent(next, { ts: snapshot.receivedAt, kind: 'ttl_bucket_change', detail: { from, to } }) : next;
  // A miss Claude Code diagnosed since the last snapshot becomes a history event
  // with its first cause, so summaries can attribute the re-cache (REQ-14.0.2).
  const missAt = snapshot.promptCache ? valueOf(snapshot.promptCache.lastMissAt) : undefined;
  const seenAt = previous?.promptCache ? valueOf(previous.promptCache.lastMissAt) : undefined;
  const cause = snapshot.promptCache ? valueOf(snapshot.promptCache.lastMissCause)?.causes[0] : undefined;
  // Only a change between two snapshots: a first snapshot's miss predates the watch.
  // It describes a request already made, so it goes to the log, never to pending.
  if (previous !== null && missAt !== undefined && missAt !== seenAt && cause !== undefined) {
    return { ...withTtl, events: bounded([...withTtl.events, { ts: missAt, kind: 'native_miss', detail: { to: cause } }], EVENT_LOG_LIMIT) };
  }
  return withTtl;
}

/**
 * Records a request. A main-lane request joins the bounded log and settles
 * the events that happened before it started; events during it stay pending,
 * since they apply to the next request. Probes and keep-alives touch the main
 * prefix, so they restart its TTL; other lanes don't affect the main cache.
 */
function applyRequest(state: SessionState, request: RequestRecord): SessionState {
  if (request.lane === 'subagent' || request.lane === 'compact') return state;
  const lastTouch =
    state.lastTouch === null || request.tsStart >= state.lastTouch.tsStart ? request : state.lastTouch;
  if (request.lane !== 'main') return { ...state, lastTouch };
  return {
    ...state,
    lastTouch,
    requests: bounded([...state.requests, request], REQUEST_LOG_LIMIT),
    pending: state.pending.filter(e => e.ts > request.tsStart),
  };
}

/** Adds an event to the pending list and the bounded log. */
function addEvent(state: SessionState, event: EventRecord): SessionState {
  return {
    ...state,
    pending: [...state.pending, event],
    events: bounded([...state.events, event], EVENT_LOG_LIMIT),
  };
}

/** Keeps the newest `limit` entries. */
function bounded<T>(items: readonly T[], limit: number): readonly T[] {
  return items.length > limit ? items.slice(items.length - limit) : items;
}

/** How far a resume's last response may follow a recorded request's end and still be that request's. */
const RESUME_SLACK_MS = 60_000;

/**
 * Whether Claude Code's last response, as a resume reports it, came well
 * after the last request the model has: the history replayed at start missed
 * requests (Token Shield wasn't running for them), so its timing is stale.
 *
 * @param touch the last request that touched the prefix, if any
 * @param resume the resume's numbers
 */
export function touchPredatesResume(touch: RequestRecord | null, resume: ResumeInfo): boolean {
  if (touch === null || resume.secondsSinceLastResponse === undefined) return false;
  const lastResponse = resume.ts - resume.secondsSinceLastResponse * 1000;
  return lastResponse > touch.tsStart + (touch.durationMs ?? 0) + RESUME_SLACK_MS;
}

/**
 * The facts a session's own history replays into a fresh model, oldest
 * first. A session continued in a new Claude Code process (`claude
 * --resume`, or a desktop session taken to the terminal) starts the mod
 * with nothing in memory; replaying its recorded requests and events lets
 * the assessor see that the cache went cold, instead of UNKNOWN, which the
 * gate never holds. An event recorded at the same moment as a request goes
 * first, since it happened before that request.
 *
 * @param requests the session's recorded requests
 * @param events the session's recorded events
 */
export function historyFacts(requests: readonly RequestRecord[], events: readonly EventRecord[]): Fact[] {
  const timed: { readonly at: number; readonly order: number; readonly fact: Fact }[] = [
    ...events.map(event => ({ at: event.ts, order: 0, fact: { kind: 'event', event } as const })),
    ...requests.map(request => ({ at: request.tsStart, order: 1, fact: { kind: 'request', request } as const })),
  ];
  return timed.sort((a, b) => a.at - b.at || a.order - b.order).map(t => t.fact);
}

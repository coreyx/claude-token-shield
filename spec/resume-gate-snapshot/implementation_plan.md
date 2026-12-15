---
status: approved
---

# Fix the gate on resumed sessions, and stale snapshots outranking newer requests

The v0.1.2 live checks found that the submit gate still lets the first cold prompt of a resumed session through. In the desktop app, the band went on showing a days-old snapshot's figures after a newer request. Both come from the assessor trusting the latest snapshot over newer evidence. This plan makes a snapshot's cache data count only while it is current. It also adds a date to times that fall on a different day.

**Related documents**
- [Product](../claude-token-shield/product.md)
- [Token Shield design](../claude-token-shield/design.md)

## User Review Required

> [!IMPORTANT]
> This changes which input the assessor believes:
> - **The rule:** Claude Code's own cache figures (`expires_at`, `warm`, `recache_tokens_if_cold`, `ttl`) are used only when the snapshot carrying them is no older than the last request. They are also not used when the snapshot is older than the last response that a resume reports.
> - **Otherwise:** the assessor works from the request Token Shield recorded, as it already does when no snapshot exists.
> - **Where:** the TypeScript assessor (the mod) and the Go assessor (status line and CLI) both change, and the parity fixtures keep them in step.

> [!NOTE]
> - **The causes, from the v0.1.2 live checks:**
>   - **Resume:** a resumed process's status line writes a snapshot with no `prompt_cache` before its first request. In the failed check, that snapshot was written 15 s before the prompt. The assessor reads "snapshot present, `prompt_cache` missing" as UNKNOWN (`plugin/core/assess/assess.ts:130`), and that check comes before both the replayed history and the resume details. The resume details count only when there's no snapshot at all (`:52`). UNKNOWN never holds.
>   - **Desktop:** the desktop app has no status line, so its `snapshot.json` stays as the last terminal run left it. Its `expires_at` and `recache_tokens_if_cold` outranked the newer request.
> - **Why the tests missed it:** v0.1.2's resume test has no snapshot in it, so it never reached that check.
> - **Release:** shipping it as v0.1.3 happens through `prepare-release`, on request, after this lands.

## Open Questions

1. The screenshot captures showed two more display problems. I suggest each gets its own small spec rather than joining this one:
   - **Runway:** in the INVALIDATED and COLD states the runway still says "Act before HH:MM ≈ $0.02". In COLD that time has already passed.
   - **Gate:** the gate's hold text always offers "or /compact first", even when the recommendation beside it is continue.

## Proposed Changes

### Assessor (TypeScript)

#### [MODIFY] `plugin/core/assess/assess.ts`
- [x] **TASK-1:** Use the snapshot's cache figures only while they are current. In `assess()`, set `live` to the snapshot only when all of these hold:
  - `snap !== null`
  - `touch === null || snap.receivedAt >= touch.tsStart`
  - there is no resume, or `snap.receivedAt` is no earlier than the resume's last response (`resume.ts - secondsSinceLastResponse * 1000`)

  Otherwise `live` is `null`. Then:
  - `pc` becomes `live?.promptCache ?? null`, and every reader of `pc` uses it unchanged.
  - The model and version read from `live` instead of `snap`, falling back to `touch.model` as now.
  - `nativeUnavailable` becomes `pc === null`, so the existing confidence cap applies whenever Token Shield works from its own inference.
  - `stale` is true only when `pc !== null` and the snapshot is older than `staleSnapshotSec`. A superseded snapshot no longer forces UNCERTAIN, which would otherwise have stuck the desktop app there.
- [x] **TASK-2:** Change when a session counts as having no response yet.
  - `resume` counts when `pc === null && touch === null`, instead of only when `snap === null && touch === null`.
  - The `no_response` UNKNOWN check becomes `pc === null && touch === null && !resumeKnown`. A snapshot without `prompt_cache` no longer hides a recorded request or the resume details.
  - A fresh session, with no history and no resume, is still UNKNOWN until its first request, as now.

#### [MODIFY] `tests/core/assess/assess.test.ts`
- [x] **TASK-3:** Add cases:
  1. **Resumed after its cache expired:** a replayed request 2 h old on a 1h TTL, then a snapshot from after the resume with no `prompt_cache`. The result is COLD, not UNKNOWN.
  2. **A newer request outranks an old snapshot:** a snapshot two days old (`warm: true`, `expires_at` back then, `recache_tokens_if_cold` 145,246), then a request now writing 155,301. The result is HOT, its expiry comes from the request, the prefix comes from the request's usage, and it is neither stale nor UNCERTAIN.
  3. **A fresh session:** a snapshot with no `prompt_cache`, and no request or resume. Still UNKNOWN (`no_response`).
  4. **A current snapshot still wins:** a snapshot newer than the last request keeps its native expiry and prefix, as before.
  5. **A resume reports a later last response than the snapshot:** the resume's timing is used.

### Assessor (Go)

#### [MODIFY] `internal/assess/assess.go`
- [x] **TASK-4:** Mirror TASK-1 and TASK-2 in Go. That covers:
  - the `live` snapshot and the `pc` taken from it
  - the model and version read from it
  - `nativeMissing` and the stale check
  - the `resume` condition (line 94)
  - the `no_response` check (line 201)

  The mod and the status line must reach the same state from the same inputs.

#### [MODIFY] `tests/parity/cases.ts` and `fixtures/parity/`
- [x] **TASK-5:** Add parity cases for TASK-3's first two scenarios and regenerate their fixtures with `UPDATE_PARITY=1`. Check that existing fixtures change only where this fix intends: a snapshot that a newer request supersedes. Report any that change.

### Times on another day

#### [MODIFY] `plugin/core/render/format.ts` and `internal/render/format.go`
- [x] **TASK-6:** Add `formatWhen(ms, nowMs, tzOffsetMin)` (Go: `FormatWhen`). It returns `HH:MM` when `ms` falls on the same local day as `nowMs`, and `MM-DD HH:MM` otherwise, the form the history table already uses.

#### [MODIFY] `plugin/core/render/band.ts`, `segment.ts`, `check.ts`, `views/runway.ts`; `internal/render/check.go`, `segment.go`
- [x] **TASK-7:** Use `formatWhen` for expiry times: "expired at", "COLD since", "warm until", "send by", and the recommendation's time. Pass the assessment's `at` as `nowMs`. Request start times in the timeline and the map stay `HH:MM:SS`.
  - Add a case to `tests/core/render/band.test.ts` for an expiry two days back, showing its date.
  - Add a parity case for the same, so the Go and TypeScript text agree.

### Mod tests

#### [MODIFY] `plugin/test/resume.test.tsx`
- [x] **TASK-8:** Add two `claude plugin test` cases:
  1. **The gate holds on a resume:** a replayed history whose last request was 2 h ago on a 1h TTL, and a `snapshot.json` with no `prompt_cache` placed before the first prompt. The first prompt is held, and the same prompt sent again goes through.
  2. **The band follows the newer request (desktop):** a two-day-old `snapshot.json`, then a request now. The band and status show the request's state and prefix, not the old snapshot's 145,246.

### Changelog

#### [MODIFY] `CHANGELOG.md`
- [ ] **TASK-9:** Under `[Unreleased]`, `Fixed`:
  - the gate now holds the first cold prompt of a resumed session even when the status line has already written a snapshot
  - the desktop app's band and status follow the newest request instead of an older snapshot
  - expiry times on another day show their date

## Verification Plan

### Automated Tests
This project has a full test suite, so it is used instead of a scratch script:
1. `npm test`: Vitest, including the new assessor, render and parity cases.
2. `go test ./...`: the Go assessor and renderer against the same parity fixtures.
3. `npx tsc -p .` and the mod's `tsc`, with `claude plugin validate plugin`.
4. `claude plugin test plugin`: the mod suite, including TASK-8's two cases.
5. The coverage thresholds in `vitest.config.ts` still pass.

### Manual Verification
1. **Resume gate (terminal):**
   1. Install the build with `/plugin`, or start with `claude --plugin-dir`, and set `thresholdTokens` to 1000 and `gate` to `hold`.
   2. Pick a session whose last request was over an hour ago on the 1-hour cache, and run `claude --resume <id>`.
   3. Wait 10 s for the status line to write its snapshot, then send a short prompt.
   4. It should be held. Sending it again within 60 s should let it through.
2. **Desktop band:**
   1. In the desktop app, send a prompt in a session whose `snapshot.json` is days old.
   2. After the reply, the band and `/cache-check` should show the new request's prefix and a HOT state with today's expiry.
   3. "Last request" should show the new request.
3. **Date on an old expiry:** before step 1's prompt, the band in a long-cold session should read "expired at MM-DD HH:MM".
4. **Afterwards:** put `thresholdTokens` back to 250000.

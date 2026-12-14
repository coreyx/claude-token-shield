# Walkthrough: Token Shield

Token Shield is a Claude Code plugin for long sessions. It reads Claude Code's own prompt-cache signals, shows how warm the cache is and how sure it is, prices each lever the user could pull (continue, `/compact`, `/clear`, `/rewind`, `/recap`, `/btw`, keep-alive, TTL and model choices), recommends one, and holds a prompt that would set off an expensive rebuild until the user confirms it. It shipped as v0.1.0, then v0.1.1 and v0.1.2 with the fixes the live checks found.

## What Was Implemented

The architecture is in [design.md](./design.md#architecture): a mod that runs inside Claude Code, a pure TypeScript core, and two Go programs (`tshield-statusline` and `tshield`) that share the core's logic through parity fixtures.

### 1. Foundations (Milestone 1, TASK-1 to TASK-4)
- **Repository skeleton**: the plugin under `plugin/`, the Go module at the root, the shared data files in `plugin/data/` (`prices.json`, `rules.json`, `strings.en.json`) with JSON schemas in `schemas/`, embedded into Go with `embed.go`.
- **Spikes** ([spikes.md](./spikes.md)): confirmed the engine behaviour the design rests on before building on it: classic events, visibility during a confirmation, held prompts, the statusline refresh, the child-process environment and display-only command output.
- **CI**: GitHub Actions on Windows, macOS and Linux runs Vitest with coverage, `go test` with the parity fixtures, `tsc`, the hooks check and the cross-compile.

### 2. The decision engine (Milestone 2, TASK-5 to TASK-12)
- **`plugin/core/model/`**: facts from Claude Code events and bridge snapshots feed one session reducer.
- **`plugin/core/assess/`**: the assessor turns the model into a state (HOT, WARM, EXPIRING, COLD, INVALIDATED, UNKNOWN), a hit probability and a confidence tier (measured, inferred, estimated).
- **`plugin/core/cost/`**: the cost model in dollars or tokens, by billing mode, with the plan-share estimator for subscriptions.
- **`plugin/core/recommend/` and the lever catalog**: the recommendation policy picks one lever from the priced list.
- **`plugin/core/gate/`, `notify/`, `config/`**: the gate decision, the notification policy (at most one toast per transition) and config validation.
- **`plugin/core/render/`**: the check view model and its text renderers.
- **`internal/`**: the same logic in Go, held to the TypeScript output by the goldens in `fixtures/parity/`, `fixtures/render/` and `fixtures/ttl/`.

### 3. The bridge and `tshield check` (Milestone 3, TASK-13 to TASK-16)
- **`cmd/tshield-statusline`**: reads Claude Code's statusline JSON and writes the session's snapshot to the data directory, then passes the line through to the user's own statusline.
- **`cmd/tshield`**: `tshield check` gives the same answer as `/cache-check` without the mod; `tshield setup` wires the bridge into Claude Code's settings and `tshield setup --undo` removes it.
- **`internal/store/`**: the data directory, launchers and self-install.

### 4. The mod in session (Milestone 4, TASK-17 to TASK-20)
- **`plugin/hooks/host/`**: an error boundary around every hook, configuration, and binary resolution. A failure is logged once and Claude Code carries on.
- **`plugin/hooks/adapters/` and `persist/`**: event adapters and the history writer.
- **`plugin/hooks/ui/`**: the status segment, the band above the prompt, toasts, boundary timers, and `/cache-check` (default, `--verbose`, `--diff`, `--probe`, `history`) with its lever bar.

### 5. Acting on advice (Milestone 5, TASK-21 to TASK-26)
- **`plugin/hooks/actions/`**: the lever runner, the `/compact` and `/clear` controls, and the settings writer; the submit gate; the guard before model, effort and other invalidating switches; resume guidance; the probe (a forked request that measures the cache); and the budgeted keep-alive.

### 6. History, calibration and advice (Milestone 6, TASK-27 to TASK-31)
- History summaries, calibration with a drift alarm, recommendation records with an advice report, the TTL advisor, and backfill from existing transcripts with a baseline, pruning and deletion.

### 7. Visualizers (Milestone 7, TASK-32 to TASK-35)
- **`plugin/core/render/views/`** and the pane shell: the prefix map, the expiry runway, the context composition view, the lever comparator and the history dashboard, through `/cache-view`.

### 8. Release (Milestone 8, TASK-36 to TASK-40)
- **Distribution**: `scripts/build-release.mjs` and `.github/workflows/release.yml` build both programs for six targets, commit them to the `release` branch and attach them to a GitHub Release. `.claude-plugin/marketplace.json` points the marketplace at that branch.
- **Releases**: v0.1.0, v0.1.1 and v0.1.2, each with a CHANGELOG entry and release notes.

### Changes after the live checks
The live checks ([live-checks.md](./live-checks.md)) led to these changes, released in v0.1.1 and v0.1.2:
- **`plugin/hooks/host/companions.ts`**: when `tshield` can't be found or run, the setup message names the path it tried.
- **`plugin/core/assess/events.ts`**: a switch to another model and back, with nothing sent between, no longer reads as INVALIDATED.
- **`plugin/core/render/` and `internal/render/`**: `/cache-check` fits 80 columns inside Claude Code's gutter and label, with short tier tags and wrapped rows below 90 columns.
- **`plugin/hooks/session/model.ts`**: the session model survives a plugin reload through `$.state`, and a resumed session is rebuilt from its own history, so the gate holds a cold first prompt after `claude --resume`.
- **`plugin/hooks/actions/gate.ts`**: the gate hashes with the native SHA-256 (Claude Code 2.1.339 and later run plugin code much slower). In the desktop app, which leaves the box empty after a hold, the gate puts the prompt back and says to send it again.
- **Views and toasts**: the prefix map's ruler, dotted uncached cells, the context view's name column, the runway's legend, scroll hints, the shorter model-switch toast, and singular wording.

### Spec revisions during implementation
- **AC 20.1** (requirements.md), amended with approval: Claude Code always sends its own note naming a plugin command that was typed (about 40 tokens). The criterion now allows that note and holds that none of Token Shield's output reaches the model.
- **TASK-36** step 2 (tasks.md), amended with approval to match AC 20.1.
- **TASK-39** step 4 (tasks.md), narrowed with approval to the Windows install; see Follow-ups.

## Verification & Test Results

### Automated Tests
Ran the full suite on `main` at a6acfaa (v0.1.2) plus this branch's documentation commits, locally on Windows:
- **Vitest** (core and tooling): **Passed**, 486 tests in 38 files
- **`tsc`**: **Passed**, no errors
- **`go vet` and `go test ./...`** (Go packages, parity, render and TTL goldens, backtest): **Passed**, every package with tests (backfill, bridge, cli, cost, data, native, render, schemacheck, store, summary); the assess, history and levers packages are exercised through those
- **Hooks check** (`scripts/check-hooks.mjs`): **Passed** ("plugin/hooks is clean")
- **`claude plugin validate`**: **Passed**
- **`claude plugin test`** (mod behaviour in the engine): **Passed**, 109 tests in 16 files

CI ran the same suites on Windows, macOS and Linux for the v0.1.2 pull request: **Passed** on all three.

Verification tasks:
- **Coverage (TASK-38)**: **Passed.** The core is at 99.4% of lines and 94.2% of branches; each critical module (assessor, cost, gate, recommendation) is above 90% of both; Go is at 91.6% of statements.
- **Backtest (TASK-38)**: **Passed.** Five synthetic sessions (`scripts/gen-sessions.mjs`, fixed seed) replayed through the assessor: 385 predictions, Brier score 0.0173 against a limit of 0.05. Warm predictions with more than 10 minutes left read the cache 98.5% of the time, and every COLD prediction missed.
- **Performance (TASK-37, AC 21.2)**: **Passed, after a fix.** The submit hook's p95 overhead rose from 5.5 ms under Claude Code 2.1.332 to 25.6 ms under 2.1.346, over the 20 ms budget, with no change to Token Shield: newer Claude Code runs plugin code much slower, and the plain-JavaScript SHA-256 of a long prompt took about 26 ms. The gate now uses the native digest; the p95 is 1.7 ms under both 2.1.337 and 2.1.346. The bridge's latency test also scales its budget with the machine's median after the Windows CI runner, not the bridge, failed it.
- **Fail-open (TASK-37)**: **Passed, after a fix.** Injecting a failure into each component found two ways a failure could spread (a throwing command handler, and a failed snapshot poll or history flush skipping the status redraw). Both are fixed and covered by engine tests.
- **Privacy and context hygiene (TASK-36, AC 20.1 and 20.2)**: **Passed.** The privacy sweep, the no-network-imports test and the binaries' symbol check (no networking symbols) pass; see Live checks 1 and 2 below.

### Regression Testing
Every fix after the live checks has a test that fails without it, checked by stashing the source change and running the test. The TypeScript and Go renderers stay identical through the parity goldens, regenerated with `UPDATE_GOLDEN=1` and `UPDATE_PARITY=1` and reviewed whenever a renderer changed.

### Live checks
Recorded in full in [live-checks.md](./live-checks.md), on Windows with Claude Code 2.1.345 and 2.1.346:

| Check | Result |
|---|---|
| 1. Same session, Token Shield on and off (AC 20.1) | **Pass** (as amended): same models in the same order; the on run was larger only by Claude Code's command notes and the model's own answers; no Token Shield output was sent |
| 2. No network traffic (AC 20.2) | **Pass** |
| 3. Model-switch guard on screen (AC 10.1, 10.5) | **Pass** on v0.1.0 |
| 4. Every view at 80 columns without colour (AC 13.4) | **Failed** on v0.1.0 (lines wrapped or cut off); **passed** on v0.1.1 |
| 5. Keep-alive across a 90-minute idle (AC 15.3) | **Pass** on v0.1.0; the band's last-refresh wording was fixed in v0.1.1 |
| Final check on v0.1.1 | **Pass**; it found the resume gap, fixed in v0.1.2 |

Installs: v0.1.0, v0.1.1 and v0.1.2 were each installed from the marketplace into a clean, isolated Claude Code configuration on Windows. The plugin loaded, `tshield` ran, and `claude plugin validate` passed.

## Manual Verification
Nothing is outstanding for this release. To repeat a check, follow [live-checks.md](./live-checks.md), which gives the exact steps for each one. The quickest smoke test after an install:
1. In a terminal, run `/plugin install token-shield --marketplace coreyx/claude-token-shield` and pick the user scope.
2. Run `/cache-check setup`, press **Confirm**, then restart Claude Code.
3. Send one prompt, then run `/cache-check`. It should show the cache as HOT, with a "Last request" line giving that prompt's read and written tokens.
4. Run `/cache-view map`. The prefix map should open in a pane.

## Follow-ups
- **Clean-machine installs on macOS and Linux** (deferred from TASK-39): run the smoke test above on a Mac and a Linux machine. CI already passes the test suite on both, and the release carries their binaries.
- **Two status lines at a new session's start**: seen once and not reproduced. It is likely a race with the heartbeat; it was left unchanged.
- **Claude Code's plugin runtime slowdown**: plugin code runs about 17 times slower from Claude Code 2.1.339. Token Shield works around the case that mattered (the prompt hash). A report for Anthropic is drafted, for the user to send through `/feedback` if they choose.
- **Clean-up awaiting approval**: the merged branches `fix/token-shield-v0.1.1`, `fix/desktop-gate` and `docs/token-shield-checks-done`, a leftover worktree, a throwaway test folder and one superseded stash.

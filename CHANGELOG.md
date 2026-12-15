# Changelog

All notable changes to Token Shield are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.3] - 2026-12-14

Fixes from the 0.1.2 checks.

### Fixed

- The gate now holds the first prompt of a resumed session whose cache has gone cold, even when the status line has already reported the new process. Before its first request, that report carries no cache figures, and it had read as an unknown state, which let the prompt through.
- In the desktop app, which has no status line, the band and status follow the newest request instead of a snapshot left over from an earlier terminal session. The same rule applies everywhere: Claude Code's cache figures count only while they are newer than the last request.
- An expiry time on another day shows its date, as in "expired at 12-13 00:07", instead of reading as a time earlier today.

## [0.1.2] - 2026-12-12

### Fixed

- A session continued in a new Claude Code process, through `claude --resume` or a desktop session taken to the terminal, now picks up from Token Shield's own history. The gate holds its first prompt when the cache has gone cold, where before the state read as unknown and the prompt went through. When Claude Code's resume timing is newer than that history, the resume timing applies.

## [0.1.1] - 2026-12-12

Fixes from the first live checks.

### Fixed

- Switching models away and back (Opus, then Sonnet, then Opus) with nothing sent between no longer reads as an invalidated cache, so the gate no longer holds the next prompt for a rebuild that won't happen.
- `/cache-check` fits an 80-column terminal. It allows for Claude Code's indent and label, splits its heading when needed, uses short tier tags with a legend in `--verbose` below 90 columns, and wraps long rows instead of cutting figures off.
- Changing a Token Shield setting mid-session no longer loses the session's requests and lever costs.
- The keep-alive band no longer names a refresh after the keep-alive's end, and a single refresh is offered as "1 refresh".
- The model-switch toast fits in Claude Code's toast box: short model names ("Sonnet 5.5") and shorter advice.
- In the desktop app, where a held prompt isn't put back in the box, the gate puts it back itself and says to send it again. The message no longer says "Press Enter again", which didn't work there.
- `/cache-check` says "1 request", not "1 requests".
- The history dashboard draws a bar for a single idle gap.
- Views:
  - The prefix map's layer ruler lines up with its bars, and uncached tokens are dotted so they stand apart from written ones without colour.
  - The context view no longer cuts long category names.
  - The runway's legend names the warm stretch.
  - Long panes say there is more below.
  - The TTL advisor names only the minimums still unmet.
- The submit gate hashes prompts with the environment's native SHA-256. Under Claude Code 2.1.339 and later the plain-JavaScript hash alone took about 26 ms on a long prompt.

## [0.1.0] - 2026-12-12

First release.

### Added

- `/cache-check`: the cache's state, expiry and confidence, with every lever priced and one recommended. `--verbose` adds the evidence, `--diff` shows what changed since the last request, and `--probe` offers a one-request measurement sent only on **Confirm**. Its output is shown to you only.
- `/cache-check keepalive`: keeps the cache warm with timed refreshes, within a time limit and a budget you set, after you confirm.
- `/cache-check ttl`: whether the 5-minute or the 1-hour TTL would have cost you less, from your history, with an offer to change the setting.
- `/cache-check history`: re-cache spend by cause and what was avoidable, with `--session`, `--all`, `--since`, `--misses` and `--calibration`.
- `/cache-check forget`: deletes everything Token Shield has stored, after you confirm.
- `/cache-view`: a pane with the cache prefix map, the expiry runway, every lever side by side, the context composition and a history dashboard.
- A status line segment through the `tshield-statusline` bridge, which keeps any status line you already had. `/cache-check setup` installs it and `tshield setup --undo` removes it.
- A band above the prompt for expiry warnings, pending costs and confirmations, and toasts when something changes the cache's state.
- A submit gate that holds a prompt that would rebuild the cache past your threshold until you send it again, or only warns, or does neither.
- A guard for model, effort and fast-mode switches while the cache is warm, with the rebuild cost shown as a toast or, with **Confirm costly model switches** on, inside Claude Code's own confirmation.
- Guidance before the first prompt of a resumed session.
- History of every request's cache use, calibration of Token Shield's predictions with a drift alarm, advice reviewed in hindsight, a one-time backfill from existing transcripts, and automatic pruning after the number of days you set.
- The `tshield` command-line tool: `check`, `history`, `calibration`, `ttl`, `setup` and `forget`, among others.
- Builds for Linux, macOS and Windows, each on x64 and Arm.

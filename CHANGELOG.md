# Changelog

All notable changes to Token Shield are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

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

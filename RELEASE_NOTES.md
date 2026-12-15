# Release notes

## Token Shield 0.1.3 (2026-12-14)

Fixes from the 0.1.2 checks. Update with `/plugin update token-shield` and restart Claude Code.

### Fixed

- **Resumed sessions are now really guarded from their first prompt.** 0.1.2 picked a resumed session up from its own history, but the status line reports the new process before its first request, with no cache figures yet. That report read as an unknown state, so the first prompt still went through. Token Shield now looks past it to the session's history, and holds the prompt when the cache has gone cold.
- **The desktop app follows your newest request.** The desktop app has no status line, so the last cache report it had could be days old, left by an earlier terminal session. Token Shield went on showing that report's figures after newer requests. It now uses Claude Code's cache figures only while they're newer than your last request.
- **Times on another day show their date.** An expiry from yesterday or earlier now reads "expired at 12-13 00:07", not "expired at 00:07", which looked like earlier today.

## Token Shield 0.1.2 (2026-12-12)

One fix, found in the 0.1.1 checks. Update with `/plugin update token-shield` and restart Claude Code.

### Fixed

- **Resumed sessions are guarded from their first prompt.** When you continue a session with `claude --resume`, or take a desktop session to the terminal, Token Shield now picks up from its own record of that session. If the cache has gone cold, the first prompt is held as it would be in the original session. 0.1.1 started such a session knowing nothing, so that prompt went straight through and rebuilt the cache.

## Token Shield 0.1.1 (2026-12-12)

Fixes from the first round of live checks on 0.1.0. If you installed 0.1.0, run `/plugin update token-shield` (or `claude plugin update token-shield@token-shield`) and restart Claude Code.

### Fixed

- **Switching models away and back no longer holds your next prompt.** Going from Opus to Sonnet and back to Opus, with nothing sent in between, leaves the cache intact. 0.1.0 treated it as invalidated and held the next prompt for a rebuild that never came.
- **Works in the desktop app.** When the gate holds a prompt there, Token Shield now puts it back in the box and tells you to send it again. In 0.1.0 the text vanished, and "Press Enter again" did nothing.
- **Fits an 80-column terminal.** `/cache-check` allows for Claude Code's indent and label. In `--verbose` it switches to short `[M]`, `[I]`, `[E]` tags with a legend below 90 columns, and wraps long rows instead of cutting figures off. The model-switch toast now fits Claude Code's toast box.
- **Changing a setting keeps your session.** Changing a Token Shield option in `/config` no longer resets "Last request" and the lever costs.
- **Quicker on recent Claude Code.** Claude Code 2.1.339 and later run plugins more slowly, so the submit gate now uses the built-in SHA-256 and adds a few milliseconds to a prompt instead of about 25.
- **Smaller fixes:**
  - The keep-alive band no longer promises a refresh after its end.
  - "1 refresh" and "1 request" read correctly.
  - The prefix map's ruler lines up, and its patterns stay apart without colour.
  - Long views say there's more below.
  - The context view shows long names in full.
  - The runway legend is complete.
  - A single idle gap gets a bar in the history dashboard.

## Token Shield 0.1.0 (2026-12-12)

The first release of Token Shield, a Claude Code plugin for long sessions that keeps you from paying for prompt-cache rebuilds you didn't see coming.

### Install

Requires Claude Code v2.1.260 or later, in a terminal session. At the Claude Code prompt:

```
/plugin install token-shield --marketplace coreyx/claude-token-shield
```

Then run `/cache-check setup`, press **Confirm**, and restart Claude Code. The plugin brings its companion programs for Linux, macOS and Windows on x64 and Arm, so there is nothing else to download.

### What it does

- **Tells you how warm your cache is, and how sure it is.** `/cache-check` reads Claude Code's own cache signals and shows the state, the time left before expiry, and the evidence behind it. The status line carries the same at a glance.
- **Prices every lever you could pull right now.** Continue, `/compact`, `/clear`, `/rewind`, `/recap`, `/btw` and a keep-alive are each priced, and one is recommended. `/cache-view` lays them side by side with the cache map, the expiry runway, the context composition and a history dashboard.
- **Stops expensive surprises before they happen.** A prompt that would rebuild a large cache is held until you send it again. A model, effort or fast-mode switch on a warm cache shows its rebuild cost first, and with **Confirm costly model switches** on in `/config`, the cost appears inside Claude Code's own confirmation.
- **Keeps the cache warm when you step away.** A keep-alive refreshes it on a timer within the time and budget you set, and stops when you come back.
- **Learns from your sessions.** `/cache-check history` shows what re-caching cost you and what was avoidable, `/cache-check ttl` tells you whether the 1-hour TTL pays for itself, and calibration shows how often Token Shield's predictions held.

### Privacy

Nothing leaves your machine: Token Shield sends no data anywhere, and its companions contain no networking code. History records numbers only, never prompt, answer or tool text. Token Shield's output is drawn for you and never added to the conversation. A probe or a keep-alive runs only after you confirm it.

### Good to know

- Claude Code notes in the conversation that a slash command was run, by its name only, as it does for every command. Each Token Shield command you type adds about 40 tokens that way; none of its output is sent.
- The rebuild cost appears inside Claude Code's switch confirmation only when the rebuild reaches your threshold (250,000 tokens or $2 by default). Below it, you get a toast instead.
- To uninstall, run `tshield setup --undo` to put your status line back, then `claude plugin uninstall token-shield@token-shield`.

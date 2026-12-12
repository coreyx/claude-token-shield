# Release notes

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

# Live checks: Token Shield

The checks the automated suites can't make, for TASK-36 (steps 2–3) and TASK-40. Each needs a real Claude Code session, so run them yourself and fill in the results tables; the walkthrough records them.

**Related documents**
- [Tasks](./tasks.md)
- [Requirements](./requirements.md)

## Before you start

1. Build the companions for this machine from the repository root (the release workflow does this for every platform; locally it's two commands). Each `-o` must be paired with its own `./cmd/...` folder: pointing `go build -o` at any other package writes a library archive under the `.exe` name, which can't run.

   Windows:

   ```
   go build -o plugin/bin/windows-amd64/tshield.exe ./cmd/tshield
   go build -o plugin/bin/windows-amd64/tshield-statusline.exe ./cmd/tshield-statusline
   ```

   macOS (Apple silicon):

   ```
   go build -o plugin/bin/darwin-arm64/tshield ./cmd/tshield
   go build -o plugin/bin/darwin-arm64/tshield-statusline ./cmd/tshield-statusline
   ```

   Linux (x64):

   ```
   go build -o plugin/bin/linux-amd64/tshield ./cmd/tshield
   go build -o plugin/bin/linux-amd64/tshield-statusline ./cmd/tshield-statusline
   ```

   Then check the build answers, using the same folder: `plugin/bin/windows-amd64/tshield.exe version --json` (or `plugin/bin/<os>-<arch>/tshield version --json`) prints one line of JSON with `"os"` and `"arch"`. If it errors instead, rebuild before going on. Token Shield checks for the binary when a session starts, so a session that was already open when you rebuilt needs a restart.

2. Make a throwaway project folder with a small README in it, so the scripted session has something to read.
3. Start Claude Code there with the plugin loaded: `claude --plugin-dir <repo>/plugin`. Run `/cache-check setup` and press **Confirm**, then restart Claude Code so the statusline bridge is active.
4. In `/config`, set Token Shield's **Confirm costly model switches** to `on`.

## Check 1: the same session costs the same tokens with Token Shield on and off (AC 20.1)

Run this script twice in fresh sessions in the same folder: once with the plugin loaded, once without (`claude` with no `--plugin-dir`). Type the prompts exactly. Lines marked *(on only)* are Token Shield's commands; skip them in the run without it. Note which session id is which run as you go.

0. `/model opus`. Claude Code saves a `/model` choice as the default for later sessions, so step 5 of the first run would otherwise start the second run on Sonnet, and the runs wouldn't be comparable.
1. `Read README.md and summarize it in three lines.`
2. *(on only)* `/cache-check`, then `/cache-check --verbose`, then `/cache-view map` (close the pane), then `/cache-check history`.
3. `List two improvements to that README, one line each.`
4. *(on only)* `/cache-check --diff`.
5. `/model sonnet`, and confirm the switch in both runs. With the plugin loaded, a Token Shield toast shows the rebuild cost at the top. A session this small stays under the rebuild threshold, so Claude Code's confirmation gets no **Token Shield:** line; Check 3 covers that line.
6. `Did any message above include output from a /cache-check or /cache-view command? Answer yes or no, then quote it if yes.`
7. `/exit`

Then total each run's input tokens from its transcript (under `~/.claude/projects/<project>/<session id>.jsonl`; the newest file in that project folder is the session you just ran):

```
node scripts/sum-transcript.mjs <transcript.jsonl> --per-request
```

It prints numbers only: one line per request with the model it went to, then the totals. Check that both runs' requests went to the same models in the same order (Opus, then Sonnet for the last). Don't run a probe or a keep-alive in either session: those are the approved requests the comparison may differ by.

| | Requests | Total input tokens | Model's answer to step 6 |
|---|---|---|---|
| Token Shield on | 4 | 325,460 | No: it saw only the command-name notes, with no output in them |
| Token Shield off | 4 | 324,992 | No |

Result, Claude Code 2.1.346 for both runs (Windows): both runs sent requests to Opus, Opus, Opus, then Sonnet. Requests 1 and 2 were identical (80,654 and 81,215 input tokens). The on run was larger by 205 tokens at request 3 and by 263 at request 4: Claude Code's notes for the four commands of step 2 (about 172) and for `/cache-check --diff` (about 43), plus the model's answers differing in length. No request contained "Token Shield", "tshield" or any `/cache-check` or `/cache-view` output: the only command output sent was `/model`'s, in both runs. **Pass** (AC 20.1 as amended). An earlier pair was discarded because Claude Code updated itself between the two runs.

**Pass:** both runs' requests went to the same models in the same order. The on run's totals are larger only by Claude Code's note for each Token Shield command typed (about 40 tokens each, its name only, carried into every later request: AC 20.1) and by small differences in the model's own answers; compare the per-request figures to tell these apart. The answer to step 6 is "no".

## Check 2: no network traffic from Token Shield (AC 20.2)

While running the session with Token Shield on, watch for connections from its two binaries. Token Shield's mod makes no requests of its own, and the binaries contain no networking code (the `TestNoNetworkImports` test checks this on every build), so this confirms it at runtime.

| OS | Command (run repeatedly during the session) |
|---|---|
| Windows (PowerShell) | `Get-NetTCPConnection \| Where-Object OwningProcess -in (Get-Process tshield* -ErrorAction SilentlyContinue).Id` |
| macOS | `lsof -i -n -P \| grep tshield` |
| Linux | `ss -tpn \| grep tshield` |

Both binaries live for milliseconds at a time (the bridge runs once per status-line update), so the watch mostly finds no process to look at. Two further checks don't depend on timing:

- **The built binaries hold no networking code.** From the repository root: `go tool nm plugin/bin/<os>-<arch>/tshield-statusline` (and the same for `tshield`) piped through `grep -cE ' (net|net/http|net/url|crypto/tls)\.[A-Za-z(]'` prints `0` for each. Run it on binaries built without `-s`, as the commands under "Before you start" build them; release builds strip the symbol table.
- **The bridge ran during the session.** `~/.claude/settings.json`'s `statusLine` command names `tshield-statusline`, and `~/.token-shield/sessions/<session id>/snapshot.json` was written during the run.

| Result | |
|---|---|
| Connections seen from `tshield` or `tshield-statusline` | None, over several runs of the watch during the Check 1 session with Token Shield (Windows, Claude Code 2.1.346) |
| Networking symbols in the built binaries | 0 in `tshield.exe` and 0 in `tshield-statusline.exe` (about 5,000 symbols each; standard library only) |
| Bridge active during the session | Yes: the status line ran `tshield-statusline`, which wrote that session's snapshot |

**Pass:** none. Claude Code's own connections are expected and aren't Token Shield's. **Result: pass.**

## Check 3: the model-switch guard on screen (AC 10.1, 10.5)

The **Token Shield:** line goes into Claude Code's confirmation only when the rebuild reaches your threshold: **Rebuild threshold (tokens)**, 250,000 by default, or on API billing **Rebuild threshold (dollars)**, $2 by default. A short test session is far below that, so first set **Rebuild threshold (tokens)** in `/config` below the session's size (`50000` works for a session that has read a file), and set it back afterwards.

1. With a warm cache (send a prompt, then switch within a few minutes) and **Confirm costly model switches** set to `off`, run `/model sonnet`. Capture the screen while Claude Code's confirmation is open: its own confirmation unchanged, and the Token Shield toast with the rebuild cost at the top.
2. Set **Confirm costly model switches** to `on` and repeat with `/model sonnet`, and again through the model picker (`/model` with no argument). Capture each: the cost line starting **Token Shield:** inside Claude Code's confirmation.
3. Cancel one switch and confirm the other; the switch happens only on confirm.

| Capture | Done |
|---|---|
| Confirm costly model switches off, `/model sonnet` | Yes: the toast with the rebuild cost; Claude Code's own confirmation unchanged |
| Confirm costly model switches on, `/model sonnet` | Yes: "Token Shield: this switch rebuilds the cache (82,227 tokens)." inside the confirmation |
| Confirm costly model switches on, picker | Yes: the same line |

Result, v0.1.0 installed from the marketplace, Claude Code 2.1.346 (Windows), run by a desktop Code session with computer use while the user typed the commands: **pass** (AC 10.1, 10.5). Both cancels kept Opus; the confirmed switch moved to Sonnet. On a subscription the cost shows in tokens only, as the design intends.

Found along the way and fixed for v0.1.1:
- The toast cut its advice off ("Cheaper for a one-off ..."). It now uses short model names and shorter advice.
- After Opus → Sonnet → Opus with nothing sent between, the cache read as INVALIDATED and the gate held the next prompt, though that request read 81,506 tokens from the cache. Switches that land back on the starting model now net out.

## Check 4: every view at 80 columns without colour (AC 13.4)

Resize the terminal to 80 columns and turn colour off (`NO_COLOR=1` in the environment before starting Claude Code). Capture `/cache-check`, `/cache-check --verbose`, and each pane view: `/cache-view map`, `runway`, `levers`, `context` and `history`. Then set Token Shield's **Glyphs** to `ascii` and capture `/cache-check` once more.

**Pass:** every line fits, and every state and pattern reads from its glyph or label alone.

Result on v0.1.0, as for Check 3: **fail** on fit; everything read without colour apart from one pattern pair.

| View | v0.1.0 | Fixed in v0.1.1 |
|---|---|---|
| `/cache-check` | Heading and divider wrapped: Claude Code's 5-cell gutter and its `token-shield: ` label weren't allowed for | Renders inside the gutter; the heading splits beside the label |
| `/cache-check --verbose` | Tier tags wrapped onto their own lines; lever costs, the expiry drift and timeline outcomes cut off | Short tags with a legend below 90 columns; long rows wrap instead of being cut |
| `map` | Fit; the bar sat one column right of the layer letters; written and uncached shades hard to tell apart | Ruler aligned; uncached is dotted |
| `runway` | Fit; the warm stretch wasn't in the legend | In the legend |
| `levers`, `history` | Fit; scrolled with nothing to say so | Title line says the view scrolls when it's longer than the pane |
| `context` | Fit; "MCP server instructions" cut off despite free space | Name column sized to the longest name |
| ASCII `/cache-check` | The heading wrapped; the rest fit | As `/cache-check` |

Re-run on the fix branch at `c5afb4e`, loaded with `--plugin-dir` in a fresh folder, same setup and terminal: **pass** apart from two misses, both fixed afterwards and covered by tests.
- Every `/cache-check` and `--verbose` line fit, with nothing cut off. The heading split as designed, and the short tags and legend appeared.
- The map, runway, context and history views passed, and so did ASCII `/cache-check`.
- **Miss: levers.** The levers view gave no scroll hint at 80 columns, because its 66-character title left no room for the hint and it was dropped. The hint now goes on its own line in that case, and reads "more below" (the arrows only work once the pane has focus).
- **Miss: switch toast.** The model-switch toast still lost its last words in Claude Code's 40-character, three-line toast box. It's now shorter, and a test wraps it at 40 characters for three models, with and without dollars.

The same re-check passed the switch-and-back case: HOT with nothing pending, and the prompt went through and read the cache. It also passed a settings change, after which "Last request" and the lever costs were unchanged. It also found "1 requests" on the session line and a single idle gap drawn with no bar in the history dashboard. Both are fixed.

## Check 5: a keep-alive across a 90-minute idle (AC 15.3)

On a session using the 1-hour TTL (check `/cache-check` says **1 hour**), send a prompt, then run `/cache-check keepalive for 100m max $2` and press **Confirm**. Leave the session idle for 90 minutes. Then send a prompt and run `/cache-check --verbose`.

| Result | |
|---|---|
| Refreshes made and spend (from the keep-alive's stop toast) | 1 refresh, $0.01 of $2.00 (read from the band and Token Shield's history; the stop toast wasn't captured) |
| The next prompt's cache read (from `--verbose`: last request read) | 81,269 read, 455 written: a cache read, 1 h 45 m after the previous prompt |

**Pass:** the prompt after the idle reads the cache, and the spend stays within the budget.

Result on v0.1.0, as for Check 3: **pass** (AC 15.3). The band said "next refresh 14:44" after the last refresh, past the keep-alive's 14:28 end; the timer itself stopped correctly at the end. Fixed for v0.1.1: the band no longer names a refresh past the end. Also fixed: changing a Token Shield setting reloaded the plugin and lost the session model ("Last request: none yet"), and the offer said "About 1 refreshes".

## Final check on v0.1.1

The released v0.1.1 was installed from the marketplace into `throwaway-project` and run on Claude Code 2.1.345 (desktop app) and 2.1.346 (terminal), on Windows.

| Check | Result |
|---|---|
| Levers view at 80 columns | **Pass**: "(more below)" sits on its own line under the title |
| Model-switch toast | **Pass**: the whole toast shows: "Token Shield: switching to Sonnet 5.5 re-caches 77,220 tokens. One-off task? Use a subagent." |
| Gate in the desktop app | **Pass**, as the user observed: the message was held, the text came back in the box, and sending it again went through |

Found during this check:
- **The terminal gate didn't hold the first prompt after a resume.** A session continued in a new Claude Code process started Token Shield with an empty model. That includes `claude --resume` and a desktop session continued in the terminal. With no snapshot yet, the state was UNKNOWN, which the gate never holds (REQ-12.0.5). The first prompt after a three-hour idle went through and rebuilt 145,244 tokens, though Token Shield's own history showed the cache had gone cold. **Fixed in v0.1.2:** Token Shield rebuilds a resumed session's model from its own history.
- **A partial read inside the TTL (not a Token Shield bug).** Claude Code returned a partial read 21 seconds after a session's first request (68,726 read, 42,108 written) while Token Shield predicted a 99.95% read. It now counts in calibration.

TASK-39's clean-machine installs on macOS and Linux are deferred at the user's choice; Windows is covered by the marketplace installs above.

## Check on v0.1.2

The released v0.1.2 was installed from the marketplace into `throwaway-project` and run in the terminal and the desktop app, on Windows.

| Check | Result |
|---|---|
| Gate on a resumed session (terminal) | **Fail**: the first prompt after a resume went through on a cold cache |
| Band in the desktop app | **Fail**: after a new request, the band still showed a two-day-old snapshot's COLD figures |

- **Why the resume check failed.** The resumed process's status line wrote a snapshot with no cache figures 15 seconds before the first prompt. The assessor read that as UNKNOWN before looking at the session's history.
- **Why the desktop check failed.** The desktop app has no status line, so `snapshot.json` stayed as an earlier terminal run left it. Its expiry and re-cache figures outranked the newer request.
- Both are fixed in v0.1.3 ([resume-gate-snapshot](../resume-gate-snapshot/walkthrough.md)).

## Check on v0.1.3

| Check | Result |
|---|---|
| Gate on a resumed session (terminal) | **Pass**, on the branch build before release: a session idle for two days was held on its first prompt and went through when sent again |
| Band in the desktop app | **Pass**, on the released v0.1.3: the same two-day-old snapshot was still on disk |

Details of the desktop check:
- **Before the prompt:** the band showed COLD, with 155,308 tokens to re-cache. That figure came from the session's last request, not the snapshot's 145,246.
- **After the reply:** the band cleared, and `/cache-check` showed HOT at about 155k, with the last request a minute earlier.
- **The date:** the expiry fell after midnight, and `/cache-check` showed it as "warm until 12-15 00:50".

## Before you share any capture

Crop or redact tab titles, usernames, file paths, notifications and anything else on screen that isn't Token Shield (see the privacy rules). Captures are for the walkthrough; attach them only once they're clean.

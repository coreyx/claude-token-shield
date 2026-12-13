import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { gateDecision } from '../../core/gate/gate'
import type { HeldPrompt } from '../../core/gate/gate'
import { sha256Hex } from '../../core/gate/sha256'
import { gateText, recommendationLine } from '../../core/render/band'
import { glyphSet } from '../../core/render/format'
import type { TokenShieldBand } from '../../types'
import { host } from '../host/host'
import { currentEvaluation, noteToast } from '../session/model'

/** The band, set to gate mode while a prompt is held. */
const bandAtom = atom({ plugin: 'token-shield', key: 'band' } as const, null as TokenShieldBand)

/** The slice of Web Crypto the digest needs, typed loosely so its absence can be checked. */
type Subtle = { digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer> }

/**
 * The SHA-256 of a prompt's UTF-8 bytes as 64 lowercase hex digits, the same
 * value as `sha256Hex`. It uses the environment's native digest where there
 * is one: Claude Code 2.1.339 and later run hooks modules in a runtime where
 * the plain-TypeScript hash of a 50,000-character prompt takes about 26 ms
 * against 1.5 ms before, enough on its own to break the gate's 20 ms budget
 * (AC 21.2). The plain hash stays as the fallback.
 *
 * @param text the prompt as typed
 */
export async function promptDigest(text: string): Promise<string> {
  const subtle = (globalThis as { crypto?: { subtle?: Subtle } }).crypto?.subtle
  if (subtle === undefined || typeof TextEncoder === 'undefined') return sha256Hex(text)
  try {
    const digest = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(text)))
    return Array.from(digest, b => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return sha256Hex(text)
  }
}

/**
 * The prompt held last: its SHA-256 and when, in this module's memory only.
 * It is never written to $.state, $.store or disk, and a reload forgets it,
 * which at worst holds the same prompt once more (design D9).
 */
let held: HeldPrompt | null = null

/** Forgets the held prompt, for a new session. */
export function resetGate(): void {
  held = null
}

/**
 * Decides a prompt the person typed (REQ-12, design D9). Returns `null` to
 * let it through untouched, or the drop reason to hold it. In the terminal
 * Claude Code puts a dropped prompt back in the box, so Enter sends it again
 * unchanged; elsewhere, such as the desktop app, the gate puts it back
 * itself and the reason says to send it again. With the gate set to warn it
 * toasts the cost and lets the prompt through. The text is only hashed:
 * never kept, changed or added to.
 *
 * @param $ the engine interface
 * @param text the prompt as typed
 */
export async function gateSubmit($: EngineInterface, text: string): Promise<string | null> {
  const h = host()
  const ev = await currentEvaluation($)
  if (h === null || h.data === null || ev === null || ev.cost === null) return null
  const now = await $.clock.now()
  // Only COLD and INVALIDATED can hold, so only then is the text worth hashing.
  const canHold = ev.a.state === 'COLD' || ev.a.state === 'INVALIDATED'
  const d = gateDecision(ev.a, ev.cost, ev.billing, h.config, held, canHold ? await promptDigest(text) : '', now)
  held = d.held
  if (d.action === 'pass') {
    // A released or unheld prompt ends any hold the band still shows.
    await update($, bandAtom, current => (current !== null && current.mode === 'gate' ? null : current))
    return null
  }
  const o = { glyphs: glyphSet(h.config.glyphs), strings: h.data.strings, display: h.data.rules.display, tzOffsetMin: h.tzOffsetMin }
  // Only the terminal gives a dropped prompt back for a plain Enter; elsewhere the hold says to send it again.
  const restores = d.action === 'hold' && (await restoresDroppedPrompt($))
  const reason = gateText(d.action === 'hold' && !restores ? { ...d, reasonKey: 'gate.hold_resend' } : d, ev.view, ev.rec.lever, o)
  if (d.action === 'warn') {
    $.ui.toast(reason)
    noteToast(now)
    return null
  }
  const lever = ev.rec.lever === 'none' ? null : ev.rec.lever
  await update($, bandAtom, current =>
    current !== null && current.mode === 'confirm' ? current : { mode: 'gate' as const, text: `${reason}${recommendationLine(ev.view, o)}`, lever },
  )
  if (!restores) giveBack($, text)
  return reason
}

/**
 * Whether Claude Code puts a dropped prompt back in the box itself, which it
 * does in the terminal (spikes.md §3). The desktop app leaves the box empty,
 * so the person would have to retype the prompt exactly to send it.
 *
 * @param $ the engine interface
 */
async function restoresDroppedPrompt($: EngineInterface): Promise<boolean> {
  try {
    return (await $.session.surfaces()).includes('terminal')
  } catch {
    // Unknown surfaces: assume no restore, so the text is offered back rather than lost.
    return false
  }
}

/** How long after a drop the prompt is put back: past the engine's clearing of the box. */
const GIVE_BACK_MS = 150

/**
 * Puts a held prompt back in the box where Claude Code doesn't, once the
 * drop has settled so the box isn't cleared after it. `replace` leaves one
 * copy even where an app does restore it: in the terminal a second copy
 * made the resubmitted text differ, so it was held again (spikes.md §3).
 * The text goes back exactly as typed; nothing keeps it.
 *
 * @param $ the engine interface
 * @param text the prompt as typed
 */
function giveBack($: EngineInterface, text: string): void {
  $.clock.after(GIVE_BACK_MS, () => {
    void $.prompt.fill({ text, mode: 'replace' }).catch(() => undefined)
  })
}

/**
 * The above-prompt band and the notification toasts as text (REQ-9, design
 * D13), from the string catalog only.
 */

import { formatString } from '../data/load';
import type { GateDecision } from '../gate/gate';
import { modelLabel } from '../model/ids';
import type { Notification } from '../notify/notify';
import type { CheckView } from '../view/view';
import { recommendationText } from './check';
import type { CheckRenderOptions } from './check';
import { formatClock, formatTokensLong, formatUsd, formatWhen, glyphParams } from './format';

/** The states that show the band (REQ-9.0.3); it is hidden in all others. */
const BAND_STATES = new Set(['EXPIRING', 'COLD', 'INVALIDATED']);

/**
 * The band's text for a check view: the state, the cost and the recommended
 * lever, labelled Token Shield; `null` when the state shows no band.
 *
 * @param view the check view
 * @param o glyphs, catalog, display caps and time zone
 */
export function bandText(view: CheckView, o: CheckRenderOptions): string | null {
  if (!BAND_STATES.has(view.state)) return null;
  const t = (key: string, params: Record<string, string | number> = {}): string =>
    formatString(o.strings, key, { ...glyphParams(o.glyphs), ...params });
  // Expiry times carry their date when it isn't the view's day.
  const clock = (ms: number) => formatWhen(ms, view.at, o.tzOffsetMin);
  const c = view.cost;
  const usd = c === null ? null : view.state === 'EXPIRING' ? (c.coldUsd !== null && c.warmUsd !== null ? c.coldUsd - c.warmUsd : null) : c.coldUsd;
  const cost = c !== null && c.showDollars && usd !== null ? t('band.cost', { cost: formatUsd(usd) }) : '';
  const tokens = c !== null ? formatTokensLong(c.tokens) : view.prefixTokens.value !== null ? formatTokensLong(view.prefixTokens.value) : t('check.unknown_value');
  const pendingCause = view.pending.find(p => p.impact === 'WILL')?.kind;
  const text = t(`band.${view.state}`, {
    time: view.expiresAt.value !== null ? clock(view.expiresAt.value) : t('check.unknown_value'),
    tokens,
    cost,
    cause: pendingCause !== undefined ? t(`event.${pendingCause}`) : t('check.unknown_value'),
  });
  return text + t('band.advice', { text: recommendationText(view, t, clock) });
}

/**
 * A toast's text: the notification's catalog string with its parameters in
 * words (a time as the clock reads, a cause as its name).
 *
 * @param n the notification
 * @param o glyphs, catalog and time zone
 */
export function notificationText(n: Notification, o: CheckRenderOptions): string {
  const params: Record<string, string | number> = { ...glyphParams(o.glyphs), ...n.params };
  if (typeof n.params.expiresAt === 'number') params.time = formatClock(n.params.expiresAt, o.tzOffsetMin);
  if (typeof n.params.cause === 'string') params.cause = formatString(o.strings, `event.${n.params.cause}`);
  return formatString(o.strings, n.key, params);
}

/** Levers the hold text can name as the thing to do first; anything else falls back to /compact. */
const FIRST_LEVERS = new Set(['compact', 'clear', 'rewind', 'recap', 'btw']);

/**
 * The submit gate's hold or warning text (design D9): the state and why,
 * the tokens and cost the prompt is expected to re-cache, and, for a hold,
 * what to do first.
 *
 * @param d the gate's decision, `warn` or `hold`
 * @param view the check view of the same evaluation
 * @param lever the recommended lever's id
 * @param o glyphs, catalog and time zone
 */
export function gateText(d: GateDecision, view: CheckView, lever: string, o: CheckRenderOptions): string {
  const t = (key: string, params: Record<string, string | number> = {}): string =>
    formatString(o.strings, key, { ...glyphParams(o.glyphs), ...params });
  const p = d.params ?? {};
  const usd = typeof p.usd === 'number' && view.cost?.showDollars !== false ? formatUsd(p.usd) : null;
  const pendingCause = view.pending.find(x => x.impact === 'WILL')?.kind;
  const detail =
    view.state === 'INVALIDATED'
      ? t('detail.INVALIDATED', { cause: pendingCause !== undefined ? t(`event.${pendingCause}`) : t('check.unknown_value') })
      : view.expiresAt.value !== null
        ? t('detail.COLD', { time: formatWhen(view.expiresAt.value, view.at, o.tzOffsetMin) })
        : t('detail.COLD_untimed');
  const text = t(d.reasonKey ?? 'gate.hold', {
    state: String(p.state ?? view.state),
    detail,
    tokens: typeof p.tokens === 'number' ? formatTokensLong(p.tokens) : t('check.unknown_value'),
    cost: usd ?? '',
    lever: t(`lever.${FIRST_LEVERS.has(lever) ? lever : 'compact'}.name`),
    // Without dollars (a subscription that shows tokens only) the "≈ $x" pair goes.
    ...(usd === null ? { approx: '' } : {}),
  });
  return text.replace(/ +\./g, '.').replace(/ {2,}/g, ' ');
}

/**
 * The band's lever line on its own, for a band whose first part is another
 * text (the gate's hold).
 *
 * @param view the check view
 * @param o glyphs, catalog and time zone
 */
export function recommendationLine(view: CheckView, o: CheckRenderOptions): string {
  const t = (key: string, params: Record<string, string | number> = {}): string =>
    formatString(o.strings, key, { ...glyphParams(o.glyphs), ...params });
  return t('band.advice', { text: recommendationText(view, t, (ms: number) => formatWhen(ms, view.at, o.tzOffsetMin)) });
}

/** Drops the "≈ $x" pair from a catalog string rendered without dollars, and tidies the spacing it leaves. */
function withoutDollars(text: string): string {
  return text.replace(/\(\s*\)/g, '').replace(/ {2,}/g, ' ').replace(/[ ,]+([.)])/g, '$1');
}

/**
 * The guard's switch texts (design D10): the toast shown while Claude Code's
 * confirmation is open, with the cheaper alternative, and the reason put
 * inside that confirmation when switchConfirm asks for one. Both carry
 * Claude Code's own estimate and the Token Shield label (REQ-10.0.4).
 *
 * @param g what the guard decided to show
 * @param showDollars whether this billing mode shows dollars
 * @param o glyphs, catalog and time zone
 */
export function switchGuardText(
  g: { readonly model: string; readonly tokens: number; readonly usd: number },
  showDollars: boolean,
  o: CheckRenderOptions,
): { toast: string; reason: string } {
  const t = (key: string, params: Record<string, string | number> = {}): string =>
    formatString(o.strings, key, { ...glyphParams(o.glyphs), ...params });
  // The short model name: Claude Code's toast box shows about three lines of 40 characters.
  const model = modelLabel(g.model);
  const params = { model, tokens: formatTokensLong(g.tokens), cost: showDollars ? formatUsd(g.usd) : '', ...(showDollars ? {} : { approx: '' }) };
  const tidy = (s: string) => (showDollars ? s : withoutDollars(s));
  return {
    toast: `${tidy(t('guard.switch.toast', params))} ${t('guard.switch.alternative')}`,
    reason: tidy(t('guard.switch.confirm_reason', params)),
  };
}

/**
 * The guard's toast for an effort change, a fast-mode toggle or a plugin
 * reload, with the rebuild's cost where it applies.
 *
 * @param key the catalog key the guard chose
 * @param cost the rebuild in dollars, or `null` where dollars aren't shown
 * @param tokens the rebuild in tokens, shown when dollars aren't
 * @param o glyphs, catalog and time zone
 */
export function changeGuardText(key: string, cost: number | null, tokens: number, o: CheckRenderOptions): string {
  const t = (k: string, params: Record<string, string | number> = {}): string => formatString(o.strings, k, { ...glyphParams(o.glyphs), ...params });
  return t(key, { cost: cost !== null ? formatUsd(cost) : `${formatTokensLong(tokens)} tokens` });
}

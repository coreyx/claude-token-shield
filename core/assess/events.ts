/**
 * Looks events up in the invalidation table (`rules.json`, analysis §6.3).
 */

import type { Impact, RuleCondition, Rules } from '../data/types';
import { baseModelId } from '../model/ids';
import type { EventRecord } from '../model/types';
import type { AssessEnv } from './types';

/** The facts a rule's cases can test. */
export interface EventContext extends AssessEnv {
  /** The model the session runs on when the event happens. */
  readonly model?: string;
}

/**
 * The impact of an event here: the first matching case of its rule, else the
 * rule's default. An event kind the table doesn't know is `MAY`, so it makes
 * the state uncertain instead of being either ignored or alarmed on.
 *
 * @param event the event
 * @param rules the invalidation table
 * @param ctx the environment and current model
 */
export function eventImpact(event: EventRecord, rules: Rules, ctx: EventContext): Impact {
  const rule = rules.events.find(r => r.kind === event.kind);
  if (rule === undefined) return 'MAY';
  const facts = {
    perMessageEffort: ctx.model !== undefined && rules.perMessageEffortModels.includes(baseModelId(ctx.model)),
    toolSearch: ctx.toolSearch,
    experimentalBetasDisabled: ctx.experimentalBetasDisabled,
    provider: ctx.provider,
  };
  return rule.cases?.find(c => matches(c.when, facts))?.impact ?? rule.impact;
}

/** Whether every condition a case states holds. */
function matches(
  when: RuleCondition,
  facts: { perMessageEffort: boolean; toolSearch: boolean; experimentalBetasDisabled: boolean; provider: string },
): boolean {
  if (when.perMessageEffort !== undefined && when.perMessageEffort !== facts.perMessageEffort) return false;
  if (when.toolSearch !== undefined && when.toolSearch !== facts.toolSearch) return false;
  if (when.experimentalBetasDisabled !== undefined && when.experimentalBetasDisabled !== facts.experimentalBetasDisabled) return false;
  if (when.provider !== undefined && !(when.provider as readonly string[]).includes(facts.provider)) return false;
  return true;
}

/**
 * The pending events that still matter at the next request. Model switches
 * with nothing sent between them net out: what the next request sees is the
 * model it ends on, so Opus → Sonnet → Opus leaves the cache built on Opus
 * untouched, and counting each switch would report a rebuild that never
 * comes. When the last switch lands back on the model the first one left,
 * every model switch is dropped; otherwise all are kept. Other events stand
 * as they are, effort and fast-mode changes included: they record no
 * before-and-after values to compare.
 *
 * @param pending the events since the last request, oldest first
 */
export function effectivePending(pending: readonly EventRecord[]): readonly EventRecord[] {
  const switches = pending.filter(e => e.kind === 'model_switch');
  const from = switches[0]?.detail?.from;
  const to = switches[switches.length - 1]?.detail?.to;
  if (from === undefined || to === undefined || baseModelId(from) !== baseModelId(to)) return pending;
  return pending.filter(e => e.kind !== 'model_switch');
}

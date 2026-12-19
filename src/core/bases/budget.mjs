// @ts-check
// How much work an expression may do. Every node and every builtin is charged in proportion to its work, before the
// work is done, against a budget for one evaluation, a budget for one view, and a wall clock deadline for the view.
import { TooComplex } from './types.mjs';

export const STEPS = 100000, // one evaluation
  STEPS_TOTAL = 2000000, // one view
  DEADLINE_MS = 200; // one view, wall clock

/**
 * @param {EvalContext} ctx
 * @param {number} n units of work about to be done
 */
export function charge(ctx, n) {
  ctx.step.left -= n;
  ctx.total.left -= n;
  if (ctx.step.left < 0 || ctx.total.left < 0) throw new TooComplex();
  if ((n >= 256 || (++ctx.beat & 127) === 0) && Date.now() > ctx.deadline) throw new TooComplex();
}

/**
 * Give a context its budgets: the view's (kept if set) and a fresh one for this evaluation.
 * @param {EvalContext} ctx
 */
export function arm(ctx) {
  ctx.total ??= { left: STEPS_TOTAL };
  ctx.deadline ??= Date.now() + DEADLINE_MS;
  ctx.beat ??= 0;
  ctx.step = { left: STEPS };
  ctx.tick ??= () => charge(ctx, 1);
}

/**
 * The size a builtin pays for: text length, list length, one for anything else.
 * @param {BValue} v
 * @returns {number}
 */
export const sizeOf = v => (typeof v === 'string' || Array.isArray(v) ? v.length : 1);

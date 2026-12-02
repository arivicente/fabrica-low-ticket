/**
 * Item #3: encadeamento completo S01.1 -> S05.4 com handlers reais.
 *
 * `runFullPipeline(offer, options)`:
 *   - usa `defaultHandlers` reais (override com `options.handlers` por step_code),
 *   - mantem pipeline.lock (Item #1) e CircuitBreaker (Item #2) intactos,
 *   - maker-checker S05.3 reprovado -> rewind para S05.2,
 *   - para obrigatoriamente em S05.4_READY_FOR_TRAFFIC aguardando aprovacao humana,
 *   - NUNCA auto-aprova S05.4, NUNCA publica/Stripe/traffic/WhatsApp real.
 *
 * Para seguir, exige aprovacao humana explicita via
 * `runner.approveReadyForTraffic(state, { approved_by })`.
 */

import { createRunner } from './runner.js';
import { defaultHandlers } from './default_handlers.js';

export async function runFullPipeline(offer, options = {}) {
  const runner = options.runner ?? createRunner(options.runnerOptions ?? {});
  const handlers = { ...defaultHandlers, ...(options.handlers ?? {}) };
  return runner.run(offer, {
    ...options,
    dryRun: false,
    handlers,
    maxRewinds: options.maxRewinds ?? 2
  });
}

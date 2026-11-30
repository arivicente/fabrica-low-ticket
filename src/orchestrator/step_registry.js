/**
 * Registro canonico dos passos S01.1 a S05.4.
 *
 * `step_code` base numerico `S01.1`..`S05.4`.
 * `S03.3_DEMAND_PULSE` e `S05.4_READY_FOR_TRAFFIC` preservam sufixo.
 * `S03.3` alias. `S05.4_READY_FOR_TRAFFIC` e portao humano apos `S05.4`, nao substitui `S05.4`.
 * Nomes `*_UPPER_SNAKE` do plano canonico sao aliases; `name` estavel.
 */

import { S03_3_DEMAND_PULSE, S05_4_READY_FOR_TRAFFIC } from './state_machine.js';
import { demandPulse } from '../miner/demand_pulse.js';

export { S03_3_DEMAND_PULSE, S05_4_READY_FOR_TRAFFIC } from './state_machine.js';

const phase = (code, name, makerChecker = null, extra = {}) => ({
  step_code: code,
  name,
  phase: code.slice(0, 3),
  maker_checker: makerChecker,
  retryable: true,
  watchdog_ms: null,
  max_retries: null,
  ...extra
});

export const STEP_REGISTRY = Object.freeze([
  phase('S01.1', 'SCRAPE_RAW', null, { aliases: ['S01.1_SCRAPE_RAW', 'offer_intake'] }),
  phase('S01.2', 'DEDUP_BLACKLIST', null, { aliases: ['S01.2_DEDUP_BLACKLIST', 'offer_normalization'] }),
  phase('S01.3', 'evidence_collection'),
  phase('S01.4', 'offer_scoring'),

  phase('S02.1', 'LP_FETCH', null, { aliases: ['S02.1_LP_FETCH'] }),
  phase('S02.2', 'FUNNEL_DETECT', null, { aliases: ['S02.2_FUNNEL_DETECT'] }),
  phase('S02.3', 'asset_selection'),
  phase('S02.4', 'maker_checker_prep'),

  phase('S03.1', 'PILAR_CLASSIFY', null, { aliases: ['S03.1_PILAR_CLASSIFY', 'page_maker'] }),
  phase('S03.2', 'ANGLE_EXTRACT', null, { aliases: ['S03.2_ANGLE_EXTRACT', 'ads_maker'] }),
  phase(S03_3_DEMAND_PULSE, 'S03.3_DEMAND_PULSE', null, {
    aliases: ['S03.3', 'S03.3_DEMAND_PULSE'],
    handler: demandPulse,
    description: 'Sinal de demanda ativa verificado antes de S04; UNKNOWN + verified=false sem dado real.'
  }),
  phase('S03.4', 'CHECKOUT_MAKER', 'checkout', { aliases: ['S03.4_CHECKOUT_MAKER', 'checkout_maker'] }),

  phase('S04.1', 'UNIT_ECON', null, { aliases: ['S04.1_UNIT_ECON', 'page_checker'] }),
  phase('S04.2', 'PEPITA_SCORE', null, { aliases: ['S04.2_PEPITA_SCORE', 'ads_checker'] }),
  phase('S04.3', 'checkout_checker', 'checkout', { aliases: ['S04.3_CHECKOUT_AUDIT', 'S04.3_CHECKOUT_AUDITOR', 'CHECKOUT_AUDITOR'] }),
  phase('S04.4', 'risk_and_honesty_check'),

  phase('S05.1', 'CLONE_AND_DECONSTRUCT', null, { aliases: ['S05.1_CLONE_AND_DECONSTRUCT', 'CLONE_AND_DECONSTRUCT', 'validation_packaging'] }),
  phase('S05.2', 'MODEL_ASSETS', null, { aliases: ['S05.2_MODEL_ASSETS', 'MODEL_ASSETS', 'traffic_readiness'] }),
  phase('S05.3', 'MAKER_CHECKER_AUDIT', 'all', {
    aliases: ['S05.3_MAKER_CHECKER_AUDIT', 'MAKER_CHECKER_AUDIT', 'human_review_preparation'],
    runs_checkers: ['page', 'ads', 'checkout'],
    on_failure: 'S05.2',
    retryable: false
  }),
  phase('S05.4', 'READY_FOR_TRAFFIC', null, {
    aliases: [S05_4_READY_FOR_TRAFFIC, 'S05.4_READY_FOR_TRAFFIC', 'ready_for_traffic'],
    gate_after: S05_4_READY_FOR_TRAFFIC,
    pause_for_human_approval: true
  })
].map(Object.freeze));

export const STEP_CODES = Object.freeze(STEP_REGISTRY.map((s) => s.step_code));
export const GATES = Object.freeze({
  S05_4_READY_FOR_TRAFFIC
});

const BY_CODE = new Map();
for (const step of STEP_REGISTRY) {
  BY_CODE.set(step.step_code, step);
  for (const alias of step.aliases ?? []) BY_CODE.set(alias, step);
}

export function getStep(stepCode) {
  const step = BY_CODE.get(stepCode);
  if (!step) throw new Error(`step_code desconhecido: ${stepCode}`);
  return step;
}

export function hasStep(stepCode) {
  return BY_CODE.has(stepCode);
}

export function canonicalStepCode(stepCode) {
  return getStep(stepCode).step_code;
}

export function isGate(gate) {
  return gate === S05_4_READY_FOR_TRAFFIC;
}

export function listStepCodes({ includeGate = false } = {}) {
  const codes = [...STEP_CODES];
  if (includeGate) codes.push(S05_4_READY_FOR_TRAFFIC);
  return codes;
}

export function assertRegistryComplete() {
  const expected = [];
  for (let phaseNo = 1; phaseNo <= 5; phaseNo += 1) {
    for (let stepNo = 1; stepNo <= 4; stepNo += 1) {
      const numeric = `S0${phaseNo}.${stepNo}`;
      if (phaseNo === 3 && stepNo === 3) {
        if (!hasStep(numeric)) throw new Error(`faltando alias ${numeric}`);
        expected.push(S03_3_DEMAND_PULSE);
      } else {
        expected.push(numeric);
      }
    }
  }
  const missing = expected.filter((code) => !STEP_CODES.includes(code));
  if (missing.length) throw new Error(`passos ausentes: ${missing.join(', ')}`);
  if (!hasStep(S03_3_DEMAND_PULSE)) throw new Error(`faltando ${S03_3_DEMAND_PULSE}`);
  if (!hasStep('S03.1_PILAR_CLASSIFY')) throw new Error('faltando S03.1_PILAR_CLASSIFY');
  if (!hasStep('S05.3_MAKER_CHECKER_AUDIT')) throw new Error('faltando S05.3_MAKER_CHECKER_AUDIT');
  if (!isGate(S05_4_READY_FOR_TRAFFIC)) throw new Error(`faltando portao ${S05_4_READY_FOR_TRAFFIC}`);
  return true;
}

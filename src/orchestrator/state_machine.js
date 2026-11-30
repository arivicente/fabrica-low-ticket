/**
 * Maquina de estados do orquestrador.
 *
 * Nao persiste segredos. `run_id`, `offer_id` e `step_code` sao identificadores,
 * nao credenciais. Toda transicao devolve um novo objeto (imutavel).
 */

export const RUN_STATUS = Object.freeze({
  CREATED: 'created',
  RUNNING: 'running',
  PAUSED: 'paused',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled'
});

export const STEP_STATUS = Object.freeze({
  PENDING: 'pending',
  RUNNING: 'running',
  RETRYING: 'retrying',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  SKIPPED: 'skipped',
  PAUSED: 'paused'
});

export const S03_3_DEMAND_PULSE = 'S03.3_DEMAND_PULSE';
export const S05_4_READY_FOR_TRAFFIC = 'S05.4_READY_FOR_TRAFFIC';

const RUN_TRANSITIONS = Object.freeze({
  [RUN_STATUS.CREATED]: [RUN_STATUS.RUNNING, RUN_STATUS.CANCELLED],
  [RUN_STATUS.RUNNING]: [RUN_STATUS.PAUSED, RUN_STATUS.COMPLETED, RUN_STATUS.FAILED, RUN_STATUS.CANCELLED],
  [RUN_STATUS.PAUSED]: [RUN_STATUS.RUNNING, RUN_STATUS.COMPLETED, RUN_STATUS.CANCELLED],
  [RUN_STATUS.COMPLETED]: [],
  [RUN_STATUS.FAILED]: [RUN_STATUS.RUNNING, RUN_STATUS.CANCELLED],
  [RUN_STATUS.CANCELLED]: []
});

const STEP_TRANSITIONS = Object.freeze({
  [STEP_STATUS.PENDING]: [STEP_STATUS.RUNNING, STEP_STATUS.SKIPPED],
  [STEP_STATUS.RUNNING]: [STEP_STATUS.SUCCEEDED, STEP_STATUS.FAILED, STEP_STATUS.RETRYING, STEP_STATUS.PAUSED],
  [STEP_STATUS.RETRYING]: [STEP_STATUS.RUNNING, STEP_STATUS.FAILED],
  [STEP_STATUS.FAILED]: [STEP_STATUS.RUNNING, STEP_STATUS.SKIPPED],
  [STEP_STATUS.PAUSED]: [STEP_STATUS.RUNNING, STEP_STATUS.SUCCEEDED],
  [STEP_STATUS.SUCCEEDED]: [],
  [STEP_STATUS.SKIPPED]: []
});

function clone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value ?? null));
}

function nowIso(clock) {
  if (typeof clock === 'function') return clock();
  if (clock instanceof Date) return clock.toISOString();
  return new Date().toISOString();
}

export function canTransitionRun(from, to) {
  return Boolean(RUN_TRANSITIONS[from]?.includes(to));
}

export function canTransitionStep(from, to) {
  return Boolean(STEP_TRANSITIONS[from]?.includes(to));
}

export function createStepState(stepCode, extra = {}) {
  return {
    step_code: stepCode,
    status: STEP_STATUS.PENDING,
    attempts: 0,
    started_at: null,
    finished_at: null,
    error: null,
    output: null,
    ...extra
  };
}

export function createRunState({ run_id, offer_id, steps = [], telemetryDir = null, now = null } = {}) {
  if (!run_id || typeof run_id !== 'string') throw new Error('run_id obrigatorio');
  if (!offer_id || typeof offer_id !== 'string') throw new Error('offer_id obrigatorio');

  const stepStates = {};
  for (const step of steps) {
    const code = typeof step === 'string' ? step : step.step_code;
    if (!code) throw new Error('step_code obrigatorio');
    stepStates[code] = createStepState(code);
  }

  const createdAt = nowIso(now);
  return {
    run_id,
    offer_id,
    status: RUN_STATUS.CREATED,
    step_code: null,
    current_step: null,
    gate: null,
    gate_status: null,
    telemetryDir,
    created_at: createdAt,
    updated_at: createdAt,
    started_at: null,
    finished_at: null,
    steps: stepStates,
    outputs: {},
    events: [],
    error: null
  };
}

export function transitionRun(state, to, patch = {}, { now = null } = {}) {
  if (!canTransitionRun(state.status, to)) {
    throw new Error(`Transicao de run invalida: ${state.status} -> ${to}`);
  }
  const at = nowIso(now);
  return {
    ...clone(state),
    ...clone(patch),
    status: to,
    updated_at: at,
    started_at: to === RUN_STATUS.RUNNING && !state.started_at ? at : state.started_at,
    finished_at: (to === RUN_STATUS.COMPLETED || to === RUN_STATUS.FAILED || to === RUN_STATUS.CANCELLED) ? at : state.finished_at
  };
}

export function transitionStep(state, stepCode, to, patch = {}, { now = null } = {}) {
  const current = state.steps?.[stepCode];
  if (!current) throw new Error(`step_code desconhecido: ${stepCode}`);
  if (!canTransitionStep(current.status, to)) {
    throw new Error(`Transicao de step invalida (${stepCode}): ${current.status} -> ${to}`);
  }

  const at = nowIso(now);
  const steps = clone(state.steps);
  steps[stepCode] = {
    ...steps[stepCode],
    ...clone(patch),
    status: to,
    started_at: to === STEP_STATUS.RUNNING && !current.started_at ? at : current.started_at,
    finished_at: (to === STEP_STATUS.SUCCEEDED || to === STEP_STATUS.FAILED || to === STEP_STATUS.SKIPPED) ? at : current.finished_at
  };

  return {
    ...clone(state),
    steps,
    updated_at: at
  };
}

export function startStep(state, stepCode, { now = null } = {}) {
  const attempts = (state.steps?.[stepCode]?.attempts ?? 0) + 1;
  const running = transitionStep(state, stepCode, STEP_STATUS.RUNNING, { attempts }, { now });
  return {
    ...running,
    step_code: stepCode,
    current_step: stepCode
  };
}

export function retryStep(state, stepCode, error, { now = null } = {}) {
  return transitionStep(state, stepCode, STEP_STATUS.RETRYING, {
    error: serializeError(error)
  }, { now });
}

export function succeedStep(state, stepCode, output = null, { now = null } = {}) {
  const withOutput = transitionStep(state, stepCode, STEP_STATUS.SUCCEEDED, {
    output: clone(output),
    error: null
  }, { now });
  return {
    ...withOutput,
    outputs: { ...withOutput.outputs, [stepCode]: clone(output) }
  };
}

export function failStep(state, stepCode, error, { now = null } = {}) {
  const failed = transitionStep(state, stepCode, STEP_STATUS.FAILED, {
    error: serializeError(error)
  }, { now });
  return {
    ...failed,
    error: serializeError(error)
  };
}

export function pauseAtGate(state, gate = S05_4_READY_FOR_TRAFFIC, { now = null } = {}) {
  if (state.status !== RUN_STATUS.RUNNING) {
    // Permite pausar um run ja em execucao sem inventar transicao dupla.
    if (state.status === RUN_STATUS.PAUSED) return { ...clone(state), gate, gate_status: 'awaiting_human_approval' };
  }
  const paused = transitionRun(state, RUN_STATUS.PAUSED, {
    gate,
    gate_status: 'awaiting_human_approval',
    current_step: state.current_step
  }, { now });
  return paused;
}

export function approveGate(state, { approved_by = null, now = null } = {}) {
  if (state.status !== RUN_STATUS.PAUSED) throw new Error(`Run nao esta pausado: ${state.status}`);
  const approvedAt = nowIso(now);
  return {
    ...clone(state),
    status: RUN_STATUS.COMPLETED,
    gate_status: 'approved',
    approved_by,
    approved_at: approvedAt,
    finished_at: approvedAt,
    updated_at: approvedAt
  };
}

export function resumeGate(state, { now = null } = {}) {
  if (state.status !== RUN_STATUS.PAUSED) throw new Error(`Run nao esta pausado: ${state.status}`);
  return transitionRun(state, RUN_STATUS.RUNNING, { gate_status: 'approved' }, { now });
}

export function serializeError(error) {
  if (!error) return null;
  if (typeof error === 'string') return { message: error };
  return {
    name: error.name || 'Error',
    message: error.message || String(error),
    code: error.code || null,
    step_code: error.step_code || null
  };
}

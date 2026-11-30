/**
 * Persistencia de estado vivo do orquestrador.
 *
 * `02-dados/telemetria/pipeline_state.json` por padrao.
 * Escrita atomica. Nao guarda segredos. `offer_id`, `run_id`, `step_code`,
 * `attempts`, `started_at`, `finished_at`, `status`. `idempotency`.
 */

import fs from 'fs';
import path from 'path';
import { TELEMETRY_DIR } from '../config/paths.js';

const SECRET_KEY_RE = /(secret|token|password|api[_-]?key|access[_-]?key|secret[_-]?key|authorization|bearer|credential)/i;
const SECRET_VALUE_RE = /(sk|pk|rk)_(live|test)_[A-Za-z0-9_-]+|apify_api_[A-Za-z0-9_-]+|xai-[A-Za-z0-9_-]+|whsec_[A-Za-z0-9_-]+/g;

export const PIPELINE_STATE_SCHEMA_VERSION = 1;
export const PIPELINE_STATE_FILENAME = 'pipeline_state.json';

export function defaultPipelineStateFile(telemetryDir = TELEMETRY_DIR) {
  return process.env.PIPELINE_STATE_FILE || path.join(telemetryDir, PIPELINE_STATE_FILENAME);
}

export function emptyPipelineState() {
  return {
    schema_version: PIPELINE_STATE_SCHEMA_VERSION,
    updated_at: null,
    runs: {},
    offers: {},
    idempotency: {}
  };
}

function sanitize(value, depth = 0) {
  if (depth > 8) return '[max-depth]';
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === 'string') return value.replace(SECRET_VALUE_RE, '[redacted]');
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => sanitize(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = SECRET_KEY_RE.test(k) ? '[redacted]' : sanitize(v, depth + 1);
  return out;
}

export function loadPipelineState(file = defaultPipelineStateFile()) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      ...emptyPipelineState(),
      ...parsed,
      runs: parsed.runs ?? {},
      offers: parsed.offers ?? {},
      idempotency: parsed.idempotency ?? {}
    };
  } catch {
    return emptyPipelineState();
  }
}

export function savePipelineState(state, file = defaultPipelineStateFile(), { event = null, now = () => new Date().toISOString() } = {}) {
  const merged = mergePipelineState(loadPipelineState(file), state, { event, now });
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(sanitize(merged), null, 2), 'utf8');
  fs.renameSync(tmp, file);
  return merged;
}

export function mergePipelineState(previous, state, { event = null, now = () => new Date().toISOString() } = {}) {
  const base = previous && typeof previous === 'object' ? previous : emptyPipelineState();
  const runId = state.run_id;
  const offerId = state.offer_id;
  const updatedAt = now();
  const steps = sanitize(state.steps ?? {});
  const outputs = sanitize(state.outputs ?? {});
  const runRecord = sanitize({
    run_id: runId,
    offer_id: offerId,
    status: state.status,
    step_code: state.step_code ?? state.current_step ?? null,
    current_step: state.current_step ?? state.step_code ?? null,
    gate: state.gate ?? null,
    gate_status: state.gate_status ?? null,
    created_at: state.created_at ?? null,
    started_at: state.started_at ?? null,
    finished_at: state.finished_at ?? null,
    updated_at: updatedAt,
    attempts: sumAttempts(steps),
    steps,
    outputs,
    error: state.error ?? null,
    last_event: event ? { name: event, at: updatedAt } : base.runs?.[runId]?.last_event ?? null
  });

  const runs = { ...(base.runs ?? {}) };
  runs[runId] = { ...(runs[runId] ?? {}), ...runRecord };

  const offers = { ...(base.offers ?? {}) };
  offers[offerId] = sanitize({
    ...(offers[offerId] ?? {}),
    offer_id: offerId,
    run_id: runId,
    status: state.status,
    step_code: state.step_code ?? state.current_step ?? null,
    gate: state.gate ?? null,
    updated_at: updatedAt
  });

  const idempotency = { ...(base.idempotency ?? {}) };
  for (const [stepCode, step] of Object.entries(steps)) {
    if (step?.status !== 'succeeded') continue;
    const key = `${runId}:${stepCode}`;
    idempotency[key] = sanitize({
      run_id: runId,
      offer_id: offerId,
      step_code: stepCode,
      status: step.status,
      attempts: step.attempts ?? null,
      started_at: step.started_at ?? null,
      finished_at: step.finished_at ?? null,
      artifact: step.output ?? null
    });
  }

  return sanitize({
    schema_version: PIPELINE_STATE_SCHEMA_VERSION,
    updated_at: updatedAt,
    runs,
    offers,
    idempotency
  });
}

function sumAttempts(steps) {
  return Object.values(steps ?? {}).reduce((sum, s) => sum + (Number(s?.attempts) || 0), 0);
}

export function recordStep(pipelineStateFile, state, { event = null } = {}) {
  return savePipelineState(state, pipelineStateFile, { event });
}

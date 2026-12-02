/**
 * Runner do orquestrador.
 *
 * - `run_id`, `offer_id`, `step_code`
 * - watchdog por passo (timeout + AbortController)
 * - retries com backoff
 * - telemetria JSONL em `TELEMETRY_DIR` (`../02-dados/telemetria` por padrao)
 * - pausa no portao `S05.4_READY_FOR_TRAFFIC`
 * - integra Maker-Checker sem publicar automaticamente
 *
 * Nunca grava segredos em telemetria. Nao faz traffic automaticamente.
 */

import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { TELEMETRY_DIR, PIPELINE_STATE_FILE, ensureDataDir } from '../config/paths.js';
import { STEP_REGISTRY, canonicalStepCode } from './step_registry.js';
import { makerCheckerAudit } from '../factory/maker_checker_audit.js';
import { savePipelineState } from './pipeline_state.js';
import { CHECKPOINT_EVENTS, CHECKPOINT_KIND, buildCheckpoint } from './checkpoint.js';
import {
  acquireLock,
  releaseLock,
  defaultLockPath,
  DEFAULT_LOCK_TTL_MS,
  PipelineLockError
} from './pipeline_lock.js';
import {
  CircuitBreaker,
  CircuitBreakerError,
  CIRCUIT_OPEN,
  DEGRADED_MODE,
  DEGRADED_MODE_EVENT
} from './circuit_breaker.js';
import {
  buildGatePayload,
  GATE_PAUSE_EVENT,
  GATE_PAYLOAD_EVENT
} from './gate_payload.js';
import {
  RUN_STATUS,
  STEP_STATUS,
  S05_4_READY_FOR_TRAFFIC,
  createRunState,
  startStep,
  retryStep,
  succeedStep,
  failStep,
  pauseAtGate,
  approveGate,
  transitionRun,
  serializeError
} from './state_machine.js';

export class WatchdogTimeoutError extends Error {
  constructor(stepCode, watchdogMs) {
    super(`watchdog timeout no ${stepCode} apos ${watchdogMs}ms`);
    this.name = 'WatchdogTimeoutError';
    this.code = 'WATCHDOG_TIMEOUT';
    this.step_code = stepCode;
    this.watchdogMs = watchdogMs;
  }
}

const SECRET_KEY_RE = /(secret|token|password|api[_-]?key|access[_-]?key|secret[_-]?key|authorization|bearer|credential)/i;

function sanitizeTelemetry(value, depth = 0) {
  if (depth > 6) return '[max-depth]';
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === 'string') return redactString(value);
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => sanitizeTelemetry(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEY_RE.test(k)) {
      out[k] = '[redacted]';
    } else {
      out[k] = sanitizeTelemetry(v, depth + 1);
    }
  }
  return out;
}

function redactString(value) {
  return String(value)
    .replace(/(sk|pk|rk)_(live|test)_[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/apify_api_[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/xai-[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]');
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithWatchdog(stepCode, fn, watchdogMs, signalParent = null) {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(signalParent?.reason);
  if (signalParent) {
    if (signalParent.aborted) controller.abort(signalParent.reason);
    else signalParent.addEventListener('abort', onParentAbort, { once: true });
  }

  let timer = null;
  try {
    const work = Promise.resolve().then(() => fn({ signal: controller.signal }));
    if (!watchdogMs || watchdogMs <= 0) {
      return await work;
    }
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort(new WatchdogTimeoutError(stepCode, watchdogMs));
        reject(new WatchdogTimeoutError(stepCode, watchdogMs));
      }, watchdogMs);
    });
    return await Promise.race([work, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
    if (signalParent) signalParent.removeEventListener('abort', onParentAbort);
  }
}

function resolveHandler(step, handlers = {}) {
  if (typeof step.handler === 'function') return step.handler;
  const code = canonicalStepCode(step.step_code);
  const name = step.name;
  return handlers[code] || handlers[name] || handlers[step.step_code] || null;
}

function normalizeResult(result) {
  if (result === false) return { ok: false, reason: 'handler retornou false' };
  if (result === null || result === undefined) return { ok: true, output: null };
  if (typeof result === 'object' && Object.prototype.hasOwnProperty.call(result, 'ok')) {
    return result.ok === false
      ? { ...result, ok: false }
      : { ...result, ok: true };
  }
  return { ok: true, output: result };
}

export class OrchestratorRunner {
  constructor(options = {}) {
    this.registry = options.registry ?? STEP_REGISTRY;
    this.telemetryDir = options.telemetryDir ?? TELEMETRY_DIR;
    this.watchdogMs = options.watchdogMs ?? 30_000;
    this.maxRetries = options.maxRetries ?? 2;
    this.retryBackoffMs = options.retryBackoffMs ?? 1_000;
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? (() => new Date().toISOString());
    this.onEvent = options.onEvent ?? null;
    this.makerChecker = options.makerChecker ?? null;
    this.pipelineStateFile = options.pipelineStateFile ?? null;
    // Circuit Breaker por servico (Item #2). `false` desliga; instancia customizada aceita.
    this.circuitBreaker = options.circuitBreaker === false
      ? null
      : (options.circuitBreaker ?? new CircuitBreaker(options.circuitBreakerOptions ?? {}));
    // Checkpoint verbal + visual por etapa.
    this.checkpoints = options.checkpoints ?? true;
    this.onCheckpoint = options.onCheckpoint ?? null;
    this.speak = options.speak ?? null;             // callback verbal (ex.: TTS)
    this.printVisual = options.printVisual ?? null; // callback visual
    this.verbal = options.verbal ?? true;
    this.visual = options.visual ?? true;
    this.checkpointStream = options.checkpointStream === undefined ? null : options.checkpointStream;
  }

  telemetryPath(runId) {
    return path.join(this.telemetryDir, `run-${runId}.jsonl`);
  }

  appendTelemetry(runId, record) {
    const line = JSON.stringify(sanitizeTelemetry({
      ts: this.now(),
      run_id: runId,
      ...record
    }));
    try {
      ensureDataDir();
      fs.mkdirSync(this.telemetryDir, { recursive: true });
      fs.appendFileSync(this.telemetryPath(runId), `${line}\n`, 'utf8');
    } catch (err) {
      // Telemetria nunca deve derrubar o run; nao imprime segredo.
      // Mantem visivel a falha sem incluir payload sensivel.
      this.onEvent?.({ event: 'telemetry_write_failed', message: err.message });
    }
  }

  pipelineStatePath() {
    return this.pipelineStateFile ?? (this.telemetryDir === TELEMETRY_DIR ? PIPELINE_STATE_FILE : path.join(this.telemetryDir, 'pipeline_state.json'));
  }

  emit(state, event, details = {}) {
    const record = {
      event,
      offer_id: state.offer_id,
      step_code: state.step_code,
      ...details
    };
    this.appendTelemetry(state.run_id, record);
    try {
      savePipelineState(state, this.pipelineStatePath(), { event, now: this.now });
    } catch (err) {
      this.onEvent?.({ event: 'pipeline_state_write_failed', message: err.message });
    }
    this.onEvent?.(record);
    this.emitCheckpoint(event, state, record);
  }

  /**
   * Checkpoint verbal + visual por etapa. Sanitizado; nunca inclui output/segredo.
   * Chama `onCheckpoint`, `speak` (verbal) e `printVisual`/`checkpointStream` (visual).
   * Sempre registra evento `checkpoint` na telemetria. Nunca derruba o run.
   */
  emitCheckpoint(event, state, details = {}) {
    if (!this.checkpoints) return null;
    if (!CHECKPOINT_EVENTS.includes(event)) return null;

    const runId = state?.run_id ?? null;
    const stepCode = details.step_code ?? state?.step_code ?? state?.current_step ?? null;
    const steps = Object.keys(state?.steps ?? {});
    const idx = stepCode ? steps.indexOf(stepCode) : -1;
    const index = idx >= 0 ? idx + 1 : null;
    const total = steps.length || null;
    const status = stepCode ? (state?.steps?.[stepCode]?.status ?? null) : null;

    const registryByCode = new Map();
    for (const s of (this.registry ?? [])) {
      if (s?.step_code) registryByCode.set(s.step_code, s);
      for (const a of (s?.aliases ?? [])) registryByCode.set(a, s);
    }
    const stepName = stepCode ? (registryByCode.get(stepCode)?.name ?? null) : null;

    const checkpoint = buildCheckpoint({
      event,
      run_id: runId,
      offer_id: state?.offer_id ?? null,
      step_code: stepCode,
      step_name: stepName,
      status,
      attempt: details.attempt ?? state?.steps?.[stepCode]?.attempts ?? null,
      index,
      total,
      gate: details.gate ?? state?.gate ?? null
    });

    try {
      this.appendTelemetry(runId ?? 'unknown', {
        event: CHECKPOINT_KIND,
        checkpoint_event: event,
        kind: CHECKPOINT_KIND,
        offer_id: checkpoint.offer_id,
        step_code: checkpoint.step_code,
        step_name: checkpoint.step_name,
        status: checkpoint.status,
        attempt: checkpoint.attempt,
        index: checkpoint.index,
        total: checkpoint.total,
        progress: checkpoint.progress,
        gate: checkpoint.gate,
        verbal: checkpoint.verbal,
        visual: checkpoint.visual,
        verified: false
      });
    } catch { /* telemetria nunca derruba */ }

    try { this.onCheckpoint?.(checkpoint); } catch { /* noop */ }

    if (this.verbal) {
      try { this.speak?.(checkpoint.verbal, checkpoint); } catch { /* noop */ }
    }
    if (this.visual) {
      try {
        if (this.printVisual) this.printVisual(checkpoint.visual, checkpoint);
        else this.checkpointStream?.write?.(`${checkpoint.visual}\n`);
      } catch { /* noop */ }
    }

    return checkpoint;
  }

  async run(offer, options = {}) {
    const offerId = String(
      options.offer_id ??
      offer?.offer_id ??
      offer?.id ??
      offer?.domain ??
      offer?.slug ??
      'unknown'
    );
    const runId = String(options.run_id ?? randomUUID());
    const rawSteps = options.steps ?? this.registry;
    const steps = rawSteps.map((rawStep) => {
      if (typeof rawStep === 'string') return { step_code: canonicalStepCode(rawStep), name: rawStep, retryable: true };
      return { ...rawStep, step_code: canonicalStepCode(rawStep.step_code) };
    });
    const handlers = options.handlers ?? {};
    const dryRun = Boolean(options.dryRun);
    const maxRetries = options.maxRetries ?? this.maxRetries;
    const watchdogMs = options.watchdogMs ?? this.watchdogMs;
    const retryBackoffMs = options.retryBackoffMs ?? this.retryBackoffMs;
    const maxRewinds = options.maxRewinds ?? 2;
    const telemetryDir = options.telemetryDir ?? this.telemetryDir;
    const makerChecker = options.makerChecker ?? this.makerChecker;

    const originalTelemetryDir = this.telemetryDir;
    this.telemetryDir = telemetryDir;

    let state = createRunState({
      run_id: runId,
      offer_id: offerId,
      steps,
      telemetryDir,
      now: this.now
    });
    state = transitionRun(state, RUN_STATUS.RUNNING, {}, { now: this.now });
    this.emit(state, 'run_started', { dry_run: dryRun });

    const outputs = {};

    let rewinds = 0;

    // Trava de concorrencia (pipeline.lock): apenas um run por vez.
    // Criacao atomica com 'wx'; lock orfao/expirado e limpo; release no `finally`.
    const lockEnabled = options.pipelineLock !== false;
    const lockPath = options.lockPath ?? defaultLockPath(telemetryDir);
    const lockTtlMs = options.lockTtlMs ?? DEFAULT_LOCK_TTL_MS;
    let lock = null;
    if (lockEnabled) {
      lock = acquireLock(lockPath, { runId, ttlMs: lockTtlMs });
      if (!lock.acquired) {
        const err = new PipelineLockError(
          `pipeline ja em execucao: lock ativo em ${lockPath}`,
          { code: 'PIPELINE_LOCKED', lockPath, existing: lock.existing ?? null }
        );
        try {
          state = transitionRun(state, RUN_STATUS.FAILED, { error: serializeError(err) }, { now: this.now });
        } catch {
          state = { ...state, status: RUN_STATUS.FAILED, error: serializeError(err), updated_at: this.now() };
        }
        this.emit(state, 'run_failed', { error: serializeError(err) });
        this.telemetryDir = originalTelemetryDir;
        return state;
      }
    }

    try {
      for (let index = 0; index < steps.length; index += 1) {
        const step = steps[index];
        const stepCode = canonicalStepCode(step.step_code);
        const handler = resolveHandler(step, handlers) || (stepCode === 'S05.3' ? makerCheckerAudit : null);
        const stepMaxRetries = step.max_retries ?? maxRetries;
        const stepWatchdogMs = step.watchdog_ms ?? watchdogMs;

        if (!handler && !dryRun) {
          throw new Error(`nenhum handler registrado para ${stepCode}`);
        }

        let attempt = 0;

        while (attempt <= stepMaxRetries) {
          attempt += 1;
          state = startStep(state, stepCode, { now: this.now });
          this.emit(state, 'step_started', { attempt, dry_run: dryRun });

          try {
            let result;
            if (dryRun) {
              result = { ok: true, output: null, dry_run: true };
            } else {
              // Circuit Breaker por chave de servico; DEGRADED_MODE sem derrubar etapas independentes.
              const serviceKey = step.service ?? step.service_key ?? `step:${stepCode}`;
              if (this.circuitBreaker && !this.circuitBreaker.canRequest(serviceKey)) {
                const err = new CircuitBreakerError(
                  `circuito aberto para ${serviceKey}; servico em ${DEGRADED_MODE}`,
                  { service: serviceKey, code: CIRCUIT_OPEN }
                );
                this.emit(state, DEGRADED_MODE_EVENT, {
                  service: serviceKey,
                  mode: DEGRADED_MODE,
                  state: CIRCUIT_OPEN,
                  step_code: stepCode
                });
                throw err;
              }
              try {
                result = await runWithWatchdog(stepCode, async ({ signal }) => {
                  const context = {
                    run_id: runId,
                    offer_id: offerId,
                    step_code: stepCode,
                    step,
                    offer,
                    outputs,
                    previous: outputs,
                    signal,
                    makerChecker,
                    circuitBreaker: this.circuitBreaker,
                    serviceKey,
                    telemetry: (event, details = {}) => this.emit(state, event, details),
                    attempt
                  };
                  const raw = await handler(context);
                  return normalizeResult(raw);
                }, stepWatchdogMs);
              } catch (err) {
                this.circuitBreaker?.recordFailure(serviceKey);
                throw err;
              }
              if (result.ok === false) {
                this.circuitBreaker?.recordFailure(serviceKey);
              } else {
                this.circuitBreaker?.recordSuccess(serviceKey);
              }
            }

            if (result.ok === false) {
              throw new Error(result.reason || result.error || `passo ${stepCode} retornou ok=false`);
            }

            // Maker-Checker opcional por passo: artifact + checks antes de marcar sucesso.
            let checkedOutput = result.output !== undefined ? result.output : result;
            if (makerChecker && step.maker_checker) {
              const checked = await makerChecker(result, {
                run_id: runId,
                offer_id: offerId,
                step_code: stepCode,
                kind: step.maker_checker,
                offer,
                outputs
              });
              if (checked?.ok === false) {
                throw new Error(`maker-checker reprovou ${stepCode}`);
              }
              checkedOutput = checked?.artifact ?? checkedOutput;
            }

            const output = checkedOutput;
            outputs[stepCode] = output;
            state = succeedStep(state, stepCode, output, { now: this.now });
            this.emit(state, 'step_succeeded', { attempt });

            // Portao humano: para antes de qualquer traffic automatico.
            if (stepCode === 'S05.4' || step.gate_after === S05_4_READY_FOR_TRAFFIC) {
              state = pauseAtGate(state, S05_4_READY_FOR_TRAFFIC, { now: this.now });
              // Payload estruturado de aviso do portao; sem WhatsApp real; sem auto-aprovar.
              const gatePayload = buildGatePayload(state, { gate: S05_4_READY_FOR_TRAFFIC, now: this.now });
              this.emit(state, GATE_PAUSE_EVENT, { ...gatePayload, gate_status: state.gate_status });
              this.emit(state, GATE_PAYLOAD_EVENT, gatePayload);
              this.telemetryDir = originalTelemetryDir;
              return state;
            }

            break;
          } catch (err) {
            const canRetry = attempt <= stepMaxRetries && step.retryable !== false && err?.code !== CIRCUIT_OPEN;
            if (canRetry) {
              state = retryStep(state, stepCode, err, { now: this.now });
              this.emit(state, 'step_retry', {
                attempt,
                next_attempt: attempt + 1,
                error: serializeError(err)
              });
              await this.sleep(retryBackoffMs * attempt);
              // `retrying` -> `running` ocorre no inicio da proxima iteracao.
              continue;
            }

            state = failStep(state, stepCode, err, { now: this.now });
            this.emit(state, 'step_failed', { attempt, error: serializeError(err) });

            // S05.3_MAKER_CHECKER_AUDIT reprovado -> reencaminha S05.2, antes de S05.4.
            if (step.on_failure && step.retryable === false && rewinds < maxRewinds) {
              const targetIndex = steps.findIndex((s) => s.step_code === step.on_failure);
              if (targetIndex >= 0) {
                rewinds += 1;
                const targetCode = steps[targetIndex].step_code;
                const stepsAfterRewind = cloneSteps(state.steps);
                stepsAfterRewind[stepCode] = resetStep(stepCode);
                stepsAfterRewind[targetCode] = resetStep(targetCode);
                delete outputs[stepCode];
                delete outputs[targetCode];

                // Ja estamos `running`; nao usar transitionRun(running->running).
                // Reabre o run para `targetCode` e reseta os passos reencaminhados.
                state = {
                  ...state,
                  status: RUN_STATUS.RUNNING,
                  error: null,
                  current_step: targetCode,
                  step_code: targetCode,
                  updated_at: this.now(),
                  steps: stepsAfterRewind,
                  outputs: Object.fromEntries(Object.entries(state.outputs ?? {}).filter(([k]) => k !== stepCode && k !== targetCode)),
                  finished_at: null
                };
                this.emit(state, 'rewind', { from: stepCode, to: targetCode, rewinds });
                index = targetIndex - 1;
                continue;
              }
            }

            throw err;
          }
        }
      }

      state = transitionRun(state, RUN_STATUS.COMPLETED, {}, { now: this.now });
      this.emit(state, 'run_completed');
      this.telemetryDir = originalTelemetryDir;
      return state;
    } catch (err) {
      // `failStep` ja pode ter sido aplicado; nao derruba se run falhou por handler.
      if (state.status !== RUN_STATUS.FAILED) {
        try {
          state = transitionRun(state, RUN_STATUS.FAILED, { error: serializeError(err) }, { now: this.now });
        } catch {
          state = { ...state, status: RUN_STATUS.FAILED, error: serializeError(err), updated_at: this.now() };
        }
      }
      this.emit(state, 'run_failed', { error: serializeError(err) });
      this.telemetryDir = originalTelemetryDir;
      return state;
    } finally {
      // Sempre libera o lock, mesmo em sucesso, falha, portao ou excecao.
      if (lock?.acquired) {
        try { releaseLock(lock.lockPath, { runId }); } catch { /* release nunca derruba o run */ }
      }
      this.telemetryDir = originalTelemetryDir;
    }
  }

  approveReadyForTraffic(state, { approved_by = null } = {}) {
    if (state.gate !== S05_4_READY_FOR_TRAFFIC) throw new Error(`portao inesperado: ${state.gate}`);
    // Bloqueio de avanço: exige aprovacao humana EXPLICITA (approved_by nao vazio).
    if (approved_by == null || String(approved_by).trim() === '') {
      throw new Error('aprovacao humana explicita obrigatoria: informe approved_by (nao aprova automaticamente)');
    }
    const approved = approveGate(state, { approved_by, now: this.now });
    this.appendTelemetry(approved.run_id, {
      event: 'gate_approved',
      offer_id: approved.offer_id,
      step_code: approved.step_code,
      gate: S05_4_READY_FOR_TRAFFIC,
      approved_by
    });
    try {
      savePipelineState(approved, this.pipelineStatePath(), { event: 'gate_approved', now: this.now });
    } catch (err) {
      this.onEvent?.({ event: 'pipeline_state_write_failed', message: err.message });
    }
    this.emitCheckpoint('gate_approved', approved, {
      step_code: approved.step_code,
      gate: S05_4_READY_FOR_TRAFFIC
    });
    return approved;
  }
}

function cloneSteps(steps) {
  return Object.fromEntries(Object.entries(steps ?? {}).map(([k, v]) => [k, { ...v }]));
}

function resetStep(stepCode) {
  return {
    step_code: stepCode,
    status: STEP_STATUS.PENDING,
    attempts: 0,
    started_at: null,
    finished_at: null,
    error: null,
    output: null
  };
}

export function createRunner(options = {}) {
  return new OrchestratorRunner(options);
}

export async function runOrchestrator(offer, options = {}) {
  const runner = createRunner(options.runnerOptions ?? {});
  return runner.run(offer, options);
}

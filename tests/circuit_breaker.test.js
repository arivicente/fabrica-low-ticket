import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

import {
  CircuitBreaker,
  CircuitBreakerError,
  CIRCUIT_STATE,
  CIRCUIT_CLOSED,
  CIRCUIT_OPEN,
  CIRCUIT_HALF_OPEN,
  DEGRADED_MODE,
  CIRCUIT_OPEN as CODE_CIRCUIT_OPEN
} from '../src/orchestrator/circuit_breaker.js';
import { createRunner } from '../src/orchestrator/runner.js';

function tempDir(prefix = 'circuit-breaker-') {
  const base = process.env.OPENCODE_TEMP || path.join(os.tmpdir(), 'opencode');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

function makeClock(start = 0) {
  let t = start;
  return { now: () => t, set: (v) => { t = v; }, advance: (ms) => { t += ms; } };
}

// ---------------- unidade: CircuitBreaker ----------------

test('estado inicial CLOSED; canRequest; nao degradado', () => {
  const cb = new CircuitBreaker();
  assert.equal(cb.getState('apify'), CIRCUIT_CLOSED);
  assert.equal(cb.canRequest('apify'), true);
  assert.equal(cb.isOpen('apify'), false);
  assert.equal(cb.isDegraded('apify'), false);
  assert.equal(cb.degradedMode, false);
  assert.equal(CIRCUIT_STATE.OPEN, CIRCUIT_OPEN);
});

test('abertura apos `failureThreshold` falhas consecutivas', () => {
  const clock = makeClock();
  const cb = new CircuitBreaker({ failureThreshold: 3, now: clock.now });

  cb.recordFailure('apify');
  cb.recordFailure('apify');
  assert.equal(cb.getState('apify'), CIRCUIT_CLOSED, '2 < 3 ainda fechado');
  assert.equal(cb.canRequest('apify'), true);

  cb.recordFailure('apify'); // 3a consecutiva
  assert.equal(cb.getState('apify'), CIRCUIT_OPEN);
  assert.equal(cb.isOpen('apify'), true);
  assert.equal(cb.canRequest('apify'), false, 'bloqueia rapido enquanto OPEN');
  assert.equal(cb.isDegraded('apify'), true);
  assert.ok(cb.degradedServices().includes('apify'));
  assert.equal(cb.degradedMode, true);
});

test('falhas consecutivas resetam em sucesso', () => {
  const cb = new CircuitBreaker({ failureThreshold: 3 });
  cb.recordFailure('trends');
  cb.recordFailure('trends');
  cb.recordSuccess('trends'); // reseta contagem
  cb.recordFailure('trends');
  cb.recordFailure('trends');
  assert.equal(cb.getState('trends'), CIRCUIT_CLOSED, '2 apos reset ainda fechado');
  cb.recordFailure('trends');
  assert.equal(cb.getState('trends'), CIRCUIT_OPEN);
});

test('OPEN -> HALF_OPEN apos cooldown; transicao deterministica', () => {
  const clock = makeClock(1_000);
  const cb = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 5_000, now: clock.now });

  cb.recordFailure('lp_inspector');
  cb.recordFailure('lp_inspector'); // OPEN em t=1000
  assert.equal(cb.getState('lp_inspector'), CIRCUIT_OPEN);

  clock.advance(4_999); // t=5999 < 6000
  assert.equal(cb.getState('lp_inspector'), CIRCUIT_OPEN, 'ainda dentro do cooldown');
  assert.equal(cb.canRequest('lp_inspector'), false);

  clock.advance(1); // t=6000 == cooldown
  assert.equal(cb.getState('lp_inspector'), CIRCUIT_HALF_OPEN);
  assert.equal(cb.canRequest('lp_inspector'), true, 'deixa teste em HALF_OPEN');
});

test('HALF_OPEN + sucesso -> CLOSED', () => {
  const clock = makeClock();
  const cb = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000, now: clock.now });
  cb.recordFailure('apify');
  assert.equal(cb.getState('apify'), CIRCUIT_OPEN);
  clock.advance(1_000);
  assert.equal(cb.getState('apify'), CIRCUIT_HALF_OPEN);
  cb.recordSuccess('apify');
  assert.equal(cb.getState('apify'), CIRCUIT_CLOSED);
  assert.equal(cb.canRequest('apify'), true);
});

test('HALF_OPEN + falha -> OPEN novamente', () => {
  const clock = makeClock();
  const cb = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000, now: clock.now });
  cb.recordFailure('apify');
  clock.advance(1_000);
  assert.equal(cb.getState('apify'), CIRCUIT_HALF_OPEN);
  cb.recordFailure('apify');
  assert.equal(cb.getState('apify'), CIRCUIT_OPEN);
  assert.equal(cb.canRequest('apify'), false);
});

test('successThreshold > 1 em HALF_OPEN', () => {
  const clock = makeClock();
  const cb = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000, successThreshold: 2, now: clock.now });
  cb.recordFailure('svc');
  clock.advance(1_000);
  assert.equal(cb.getState('svc'), CIRCUIT_HALF_OPEN);
  cb.recordSuccess('svc');
  assert.equal(cb.getState('svc'), CIRCUIT_HALF_OPEN, '1 sucesso nao basta');
  cb.recordSuccess('svc');
  assert.equal(cb.getState('svc'), CIRCUIT_CLOSED);
});

test('servicos sao independentes (DEGRADED_MODE por chave)', () => {
  const cb = new CircuitBreaker({ failureThreshold: 1 });
  cb.recordFailure('apify');
  assert.equal(cb.isOpen('apify'), true);
  assert.equal(cb.canRequest('trends'), true, 'outro servico nao e derrubado');
  assert.equal(cb.isDegraded('trends'), false);
  assert.equal(cb.getState('trends'), CIRCUIT_CLOSED);
  assert.deepEqual(cb.degradedServices(), ['apify']);
});

test('reset(service) e resetAll', () => {
  const cb = new CircuitBreaker({ failureThreshold: 1 });
  cb.recordFailure('a');
  cb.recordFailure('b');
  cb.reset('a');
  assert.equal(cb.isOpen('a'), false);
  assert.equal(cb.isOpen('b'), true);
  cb.resetAll();
  assert.equal(cb.degradedMode, false);
});

test('call(): sucesso registra; erro registra + rethrow', async () => {
  const cb = new CircuitBreaker({ failureThreshold: 2 });
  const ok = await cb.call('svc', async () => 42);
  assert.equal(ok, 42);
  assert.equal(cb.getState('svc'), CIRCUIT_CLOSED);

  await assert.rejects(() => cb.call('svc', async () => { throw new Error('x'); }), /x/);
  await assert.rejects(() => cb.call('svc', async () => { throw new Error('y'); }), /y/);
  assert.equal(cb.isOpen('svc'), true, '2 falhas consecutivas abrem');
});

test('call(): OPEN bloqueia rapido com CircuitBreakerError; fallback opcional', async () => {
  const cb = new CircuitBreaker({ failureThreshold: 1 });
  cb.recordFailure('svc');
  let called = false;
  await assert.rejects(
    () => cb.call('svc', async () => { called = true; return 1; }),
    (err) => err instanceof CircuitBreakerError && err.code === CODE_CIRCUIT_OPEN
  );
  assert.equal(called, false, 'nao chama fn quando OPEN');

  const fb = await cb.call('svc', async () => 1, { fallback: () => 'degraded' });
  assert.equal(fb, 'degraded');
});

test('nao registra segredos; stats retorna copia', () => {
  const cb = new CircuitBreaker({ failureThreshold: 1 });
  cb.recordFailure('svc');
  const snap = cb.stats('svc');
  assert.equal(snap.state, CIRCUIT_OPEN);
  snap.state = CIRCUIT_CLOSED; // mutacao na copia nao afeta interno
  assert.equal(cb.isOpen('svc'), true);
  assert.ok(!JSON.stringify(cb.stats('svc')).match(/sk_|pk_|rk_|token|secret|password/i));
});

// ---------------- integracao com OrchestratorRunner ----------------

test('runner: circuito abre apos falhas consecutivas e bloqueia rapido sem derrubar (DEGRADED_MODE)', async () => {
  const telemetryDir = tempDir('runner-');
  let calls = 0;
  const runner = createRunner({
    telemetryDir,
    maxRetries: 0,
    retryBackoffMs: 0,
    checkpoints: false,
    circuitBreakerOptions: { failureThreshold: 2, cooldownMs: 60_000 }
  });

  const opts = {
    run_id: 'cb',
    steps: ['S01.1'],
    handlers: { 'S01.1': async () => { calls += 1; throw new Error('servico fora'); } }
  };

  const r1 = await runner.run({ id: 'o' }, { ...opts, run_id: 'cb-1' });
  assert.equal(r1.status, 'failed');
  assert.equal(calls, 1);

  const r2 = await runner.run({ id: 'o' }, { ...opts, run_id: 'cb-2' });
  assert.equal(r2.status, 'failed');
  assert.equal(calls, 2, '2a falha consecutiva');

  assert.equal(runner.circuitBreaker.isOpen('step:S01.1'), true);

  const callsBefore = calls;
  const r3 = await runner.run({ id: 'o' }, { ...opts, run_id: 'cb-3' });
  assert.equal(r3.status, 'failed');
  assert.equal(calls, callsBefore, 'bloqueio rapido: handler NAO chamado');
  assert.equal(r3.error?.code, CIRCUIT_OPEN);

  // evento degraded_mode na telemetria sanitizada
  const raw = fs.readFileSync(path.join(telemetryDir, 'run-cb-3.jsonl'), 'utf8');
  const events = raw.trim().split('\n').map((l) => JSON.parse(l));
  const degraded = events.find((e) => e.event === 'degraded_mode');
  assert.ok(degraded, 'emite degraded_mode');
  assert.equal(degraded.mode, DEGRADED_MODE);
  assert.equal(degraded.service, 'step:S01.1');
  assert.ok(!/sk_|pk_|rk_|secret|token|password/i.test(raw));

  // pipeline.lock nao fica residual (Item #1 intacto)
  assert.equal(fs.existsSync(path.join(telemetryDir, 'pipeline.lock')), false);
});

test('runner: servico independente nao e derrubado por outro circuito aberto', async () => {
  const telemetryDir = tempDir('runner-');
  const runner = createRunner({ telemetryDir, maxRetries: 0, retryBackoffMs: 0, checkpoints: false, circuitBreakerOptions: { failureThreshold: 1 } });

  // abre circuito para 'step:S01.1'
  await runner.run({ id: 'o' }, { run_id: 'x-1', steps: ['S01.1'], handlers: { 'S01.1': async () => { throw new Error('x'); } } });
  assert.equal(runner.circuitBreaker.isOpen('step:S01.1'), true);

  // outra chave de servico continua fechada
  assert.equal(runner.circuitBreaker.canRequest('step:S01.2'), true);
  assert.equal(runner.circuitBreaker.canRequest('apify'), true);
});

test('runner: sucesso fecha/reseta circuito; CircuitBreaker nao afeta pipeline_lock', async () => {
  const telemetryDir = tempDir('runner-');
  const runner = createRunner({ telemetryDir, maxRetries: 0, retryBackoffMs: 0, checkpoints: false, circuitBreakerOptions: { failureThreshold: 2 } });

  // 1 falha (1 < 2)
  await runner.run({ id: 'o' }, { run_id: 's-1', steps: ['S01.1'], handlers: { 'S01.1': async () => { throw new Error('x'); } } });
  assert.equal(runner.circuitBreaker.isOpen('step:S01.1'), false);

  // sucesso reseta; run completa; lock liberado
  const ok = await runner.run({ id: 'o' }, { run_id: 's-2', steps: ['S01.1'], handlers: { 'S01.1': async () => ({ ok: true }) } });
  assert.equal(ok.status, 'completed');
  assert.equal(runner.circuitBreaker.getState('step:S01.1'), CIRCUIT_CLOSED);
  assert.equal(fs.existsSync(path.join(telemetryDir, 'pipeline.lock')), false);
});

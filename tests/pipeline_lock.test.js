import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

import {
  acquireLock,
  releaseLock,
  readLock,
  isProcessActive,
  isLockStale,
  defaultLockPath,
  PIPELINE_LOCK_FILENAME,
  DEFAULT_LOCK_TTL_MS
} from '../src/orchestrator/pipeline_lock.js';
import { createRunner } from '../src/orchestrator/runner.js';

const DEAD_PID = 99_999_999; // pid que nao corresponde a nenhum processo

function tempDir(prefix = 'pipeline-lock-') {
  const base = process.env.OPENCODE_TEMP || path.join(os.tmpdir(), 'opencode');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

function lockPathIn(dir) {
  return defaultLockPath(dir);
}

test('aquisicao atomica cria pipeline.lock com { pid, acquiredAt, runId }', () => {
  const dir = tempDir();
  const lockPath = lockPathIn(dir);

  const lock = acquireLock(lockPath, { runId: 'run-abc' });

  assert.equal(lock.acquired, true);
  assert.equal(lock.runId, 'run-abc');
  assert.equal(lock.pid, process.pid);
  assert.ok(fs.existsSync(lockPath));
  assert.ok(lockPath.endsWith(PIPELINE_LOCK_FILENAME));

  const onDisk = readLock(lockPath);
  assert.equal(onDisk.pid, process.pid);
  assert.equal(onDisk.runId, 'run-abc');
  assert.equal(typeof onDisk.acquiredAt, 'string');
  assert.ok(Number.isFinite(Date.parse(onDisk.acquiredAt)));
  // nunca grava segredos
  const raw = fs.readFileSync(lockPath, 'utf8');
  assert.ok(!/sk_|pk_|rk_|token|secret|password/i.test(raw));
});

test('liberacao remove arquivo e libera para nova aquisicao', () => {
  const dir = tempDir();
  const lockPath = lockPathIn(dir);

  const lock = acquireLock(lockPath, { runId: 'run-1' });
  assert.equal(lock.acquired, true);

  assert.equal(releaseLock(lockPath, { runId: 'run-1' }), true);
  assert.equal(fs.existsSync(lockPath), false);

  const again = acquireLock(lockPath, { runId: 'run-2' });
  assert.equal(again.acquired, true);
  assert.equal(readLock(lockPath).runId, 'run-2');
});

test('objeto retornado expoe release()', () => {
  const dir = tempDir();
  const lockPath = lockPathIn(dir);
  const lock = acquireLock(lockPath, { runId: 'run-x' });
  assert.equal(typeof lock.release, 'function');
  assert.equal(lock.release(), true);
  assert.equal(fs.existsSync(lockPath), false);
});

test('bloqueio de concorrencia: segundo acquire com lock ativo falha', () => {
  const dir = tempDir();
  const lockPath = lockPathIn(dir);

  const first = acquireLock(lockPath, { runId: 'run-A' });
  assert.equal(first.acquired, true);

  const second = acquireLock(lockPath, { runId: 'run-B' });
  assert.equal(second.acquired, false);
  assert.equal(second.reason, 'PIPELINE_LOCKED');
  assert.equal(second.existing?.runId, 'run-A');

  // lock do primeiro continua intacto
  assert.equal(readLock(lockPath).runId, 'run-A');

  // apos liberar, nova aquisicao funciona
  assert.equal(releaseLock(lockPath, { runId: 'run-A' }), true);
  const third = acquireLock(lockPath, { runId: 'run-B' });
  assert.equal(third.acquired, true);
});

test('releaseLock nao remove lock de outro run', () => {
  const dir = tempDir();
  const lockPath = lockPathIn(dir);

  acquireLock(lockPath, { runId: 'mine' });

  assert.equal(releaseLock(lockPath, { runId: 'other' }), false);
  assert.equal(fs.existsSync(lockPath), true);
  assert.equal(readLock(lockPath).runId, 'mine');

  assert.equal(releaseLock(lockPath, { runId: 'mine' }), true);
  assert.equal(fs.existsSync(lockPath), false);
});

test('recuperacao de lock orfao: pid morto e removido e lock readquirido', () => {
  const dir = tempDir();
  const lockPath = lockPathIn(dir);

  fs.writeFileSync(lockPath, JSON.stringify({
    pid: DEAD_PID,
    acquiredAt: new Date().toISOString(),
    runId: 'run-morto'
  }), 'utf8');

  assert.equal(isProcessActive(DEAD_PID), false);

  const lock = acquireLock(lockPath, { runId: 'run-novo' });
  assert.equal(lock.acquired, true);
  assert.equal(lock.reclaimedStale, true);

  const onDisk = readLock(lockPath);
  assert.equal(onDisk.pid, process.pid);
  assert.equal(onDisk.runId, 'run-novo');
});

test('recuperacao de lock expirado (TTL) mesmo com pid ativo', () => {
  const dir = tempDir();
  const lockPath = lockPathIn(dir);

  const ttlMs = 1000;
  const old = new Date(Date.now() - ttlMs * 5).toISOString();
  fs.writeFileSync(lockPath, JSON.stringify({
    pid: process.pid, // pid ATIVO, mas lock expirado
    acquiredAt: old,
    runId: 'run-expirado'
  }), 'utf8');

  const lock = acquireLock(lockPath, { runId: 'run-novo', ttlMs });
  assert.equal(lock.acquired, true);
  assert.equal(lock.reclaimedStale, true);
  assert.equal(readLock(lockPath).runId, 'run-novo');
});

test('lock ativo e nao expirado NAO e roubado', () => {
  const dir = tempDir();
  const lockPath = lockPathIn(dir);

  fs.writeFileSync(lockPath, JSON.stringify({
    pid: process.pid,
    acquiredAt: new Date().toISOString(),
    runId: 'run-ativo'
  }), 'utf8');

  const lock = acquireLock(lockPath, { runId: 'run-intruso', ttlMs: DEFAULT_LOCK_TTL_MS });
  assert.equal(lock.acquired, false);
  assert.equal(readLock(lockPath).runId, 'run-ativo');
});

test('isProcessActive: pid proprio ativo; pid invalido/morto inativo', () => {
  assert.equal(isProcessActive(process.pid), true);
  assert.equal(isProcessActive(DEAD_PID), false);
  assert.equal(isProcessActive(0), false);
  assert.equal(isProcessActive(-1), false);
  assert.equal(isProcessActive(null), false);
  assert.equal(isProcessActive(undefined), false);
  assert.equal(isProcessActive('not-a-pid'), false);
});

test('isLockStale distingue pid morto, expirado e ativo', () => {
  const dir = tempDir();
  const lockPath = lockPathIn(dir);
  const nowMs = Date.now();

  const dead = isLockStale(lockPath, { pid: DEAD_PID, acquiredAt: new Date(nowMs).toISOString(), runId: 'x' }, { nowMs, ttlMs: 1000 });
  assert.equal(dead.pidInactive, true);
  assert.equal(dead.stale, true);

  const expired = isLockStale(lockPath, { pid: process.pid, acquiredAt: new Date(nowMs - 10_000).toISOString(), runId: 'x' }, { nowMs, ttlMs: 1000 });
  assert.equal(expired.expired, true);
  assert.equal(expired.stale, true);

  const active = isLockStale(lockPath, { pid: process.pid, acquiredAt: new Date(nowMs).toISOString(), runId: 'x' }, { nowMs, ttlMs: 1000 });
  assert.equal(active.stale, false);
});

// ---------- integracao com o runner ----------

test('runner: pipeline.lock liberado no finally apos run (sucesso)', async () => {
  const telemetryDir = tempDir('runner-');
  const lockPath = lockPathIn(telemetryDir);
  const runner = createRunner({ telemetryDir, maxRetries: 0, retryBackoffMs: 0, checkpoints: false });

  const state = await runner.run({ id: 'o' }, { dryRun: true, run_id: 'run-lock-ok', steps: ['S01.1'] });

  assert.equal(state.status, 'completed'); // sem portao S05.4; run completa
  assert.equal(fs.existsSync(lockPath), false, 'lock removido no finally');
});

test('runner: pipeline.lock liberado no finally mesmo quando run falha', async () => {
  const telemetryDir = tempDir('runner-');
  const lockPath = lockPathIn(telemetryDir);
  const runner = createRunner({ telemetryDir, maxRetries: 0, retryBackoffMs: 0, checkpoints: false });

  const state = await runner.run({ id: 'o' }, {
    run_id: 'run-lock-fail',
    steps: ['S01.1'],
    handlers: { 'S01.1': async () => { throw new Error('boom'); } }
  });

  assert.equal(state.status, 'failed');
  assert.equal(fs.existsSync(lockPath), false, 'lock removido no finally mesmo em falha');
});

test('runner: concorrencia bloqueada quando pipeline.lock ativo', async () => {
  const telemetryDir = tempDir('runner-');
  const lockPath = lockPathIn(telemetryDir);
  const runner = createRunner({ telemetryDir, maxRetries: 0, retryBackoffMs: 0, checkpoints: false });

  // lock ativo segurado por um "outro run" (pid atual = ativo)
  const held = acquireLock(lockPath, { runId: 'run-outro' });
  assert.equal(held.acquired, true);

  const state = await runner.run({ id: 'o' }, { dryRun: true, run_id: 'run-bloqueado', steps: ['S01.1'] });

  assert.equal(state.status, 'failed');
  assert.equal(state.error?.code, 'PIPELINE_LOCKED');
  // nao removeu o lock do outro run
  assert.equal(fs.existsSync(lockPath), true);
  assert.equal(readLock(lockPath).runId, 'run-outro');
});

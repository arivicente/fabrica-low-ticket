import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

import {
  STEP_CODES,
  S03_3_DEMAND_PULSE,
  S05_4_READY_FOR_TRAFFIC,
  assertRegistryComplete,
  listStepCodes
} from '../src/orchestrator/step_registry.js';
import { createRunner } from '../src/orchestrator/runner.js';

function tempDir() {
  const base = process.env.OPENCODE_TEMP || path.join(os.tmpdir(), 'opencode');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, 'orchestrator-'));
}

test('registry completo S01.1..S05.4 + S03.3_DEMAND_PULSE + portao', () => {
  assert.equal(assertRegistryComplete(), true);
  assert.equal(STEP_CODES.length, 20);
  assert.ok(STEP_CODES.includes('S01.1'));
  assert.ok(STEP_CODES.includes('S05.4'));
  assert.ok(STEP_CODES.includes(S03_3_DEMAND_PULSE));
  assert.ok(!STEP_CODES.includes('S03.3'));
  assert.ok(listStepCodes({ includeGate: true }).includes(S05_4_READY_FOR_TRAFFIC));
});

test('dry-run executa todos os passos, emite telemetria e pausa em S05.4_READY_FOR_TRAFFIC', async () => {
  const telemetryDir = tempDir();
  const runner = createRunner({ telemetryDir, watchdogMs: 100, maxRetries: 0, retryBackoffMs: 0 });
  const state = await runner.run({ id: 'young-inventors' }, { dryRun: true, run_id: 'run-dry-1' });

  assert.equal(state.run_id, 'run-dry-1');
  assert.equal(state.offer_id, 'young-inventors');
  assert.equal(state.status, 'paused');
  assert.equal(state.gate, S05_4_READY_FOR_TRAFFIC);
  assert.equal(state.gate_status, 'awaiting_human_approval');
  assert.equal(state.steps['S05.4'].status, 'succeeded');
  assert.equal(state.steps[S03_3_DEMAND_PULSE].status, 'succeeded');

  const telemetryFile = path.join(telemetryDir, 'run-run-dry-1.jsonl');
  assert.ok(fs.existsSync(telemetryFile));
  const events = fs.readFileSync(telemetryFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(events.some((e) => e.event === 'gate_pause' && e.gate === S05_4_READY_FOR_TRAFFIC));
  assert.ok(events.some((e) => e.event === 'step_succeeded' && e.step_code === S03_3_DEMAND_PULSE));
});

test('aprovacao humana no portao nao publica traffic automaticamente', async () => {
  const telemetryDir = tempDir();
  const runner = createRunner({ telemetryDir, maxRetries: 0 });
  const paused = await runner.run({ id: 'o' }, { dryRun: true, run_id: 'run-gate', steps: ['S05.4'] });
  const approved = runner.approveReadyForTraffic(paused, { approved_by: 'humano' });
  assert.equal(approved.status, 'completed');
  assert.equal(approved.gate_status, 'approved');
  assert.equal(approved.approved_by, 'humano');
});

test('retries com backoff ate sucesso', async () => {
  const telemetryDir = tempDir();
  let calls = 0;
  const runner = createRunner({ telemetryDir, retryBackoffMs: 0, sleep: async () => {} });
  const state = await runner.run({ id: 'o' }, {
    run_id: 'run-retry',
    steps: ['S01.1'],
    maxRetries: 2,
    handlers: {
      'S01.1': async () => {
        calls += 1;
        if (calls < 3) throw new Error(`falha ${calls}`);
        return { ok: true, output: { calls } };
      }
    }
  });

  assert.equal(state.status, 'completed');
  assert.equal(calls, 3);
  assert.equal(state.steps['S01.1'].attempts, 3);
});

test('watchdog marca step failed e run failed', async () => {
  const telemetryDir = tempDir();
  const runner = createRunner({ telemetryDir, retryBackoffMs: 0, sleep: async () => {} });
  const state = await runner.run({ id: 'o' }, {
    run_id: 'run-watchdog',
    steps: [{ step_code: 'S01.1', watchdog_ms: 5, max_retries: 0 }],
    handlers: {
      'S01.1': async () => new Promise((resolve) => setTimeout(() => resolve({ ok: true }), 50))
    }
  });

  assert.equal(state.status, 'failed');
  assert.equal(state.steps['S01.1'].status, 'failed');
  assert.equal(state.steps['S01.1'].error.code, 'WATCHDOG_TIMEOUT');
});

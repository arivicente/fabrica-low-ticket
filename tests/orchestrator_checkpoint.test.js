import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { createRunner } from '../src/orchestrator/runner.js';
import { buildCheckpoint, CHECKPOINT_EVENTS, CHECKPOINT_KIND } from '../src/orchestrator/checkpoint.js';

function tempDir() {
  const base = process.env.OPENCODE_TEMP || path.join(os.tmpdir(), 'opencode');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, 'checkpoint-'));
}

test('buildCheckpoint emite sinal verbal + visual sanitizado por etapa', () => {
  const cp = buildCheckpoint({
    event: 'step_succeeded',
    run_id: 'run-1',
    offer_id: 'young-inventors',
    step_code: 'S01.1',
    step_name: 'SCRAPE_RAW',
    status: 'succeeded',
    index: 1,
    total: 20,
    output: { secret: 'sk_live_SHOULD_NOT_LEAK' }
  });

  assert.equal(cp.kind, CHECKPOINT_KIND);
  assert.equal(cp.verified, false);
  assert.equal(cp.progress, '1/20');
  assert.equal(cp.step_code, 'S01.1');
  assert.equal(cp.step_name, 'SCRAPE_RAW');
  assert.ok(cp.verbal.includes('S01.1'));
  assert.ok(cp.verbal.includes('1/20'));
  assert.ok(cp.visual.includes('S01.1'));
  assert.ok(cp.visual.includes('CONCLUIDO'));
  // nunca vaza output/segredo
  assert.ok(!JSON.stringify(cp).includes('sk_live_SHOULD_NOT_LEAK'));
  assert.ok(!('output' in cp));
});

test('eventos de checkpoint cobrem cada etapa e o portao', () => {
  for (const e of ['step_started', 'step_succeeded', 'step_failed', 'step_retry', 'gate_pause', 'run_started', 'run_completed', 'run_failed']) {
    assert.ok(CHECKPOINT_EVENTS.includes(e), `faltando ${e}`);
  }
});

test('runner emite onCheckpoint + verbal + visual para cada etapa, sem segredo', async () => {
  const telemetryDir = tempDir();
  const checkpoints = [];
  const spoken = [];
  const printed = [];

  const runner = createRunner({
    telemetryDir,
    watchdogMs: 100,
    maxRetries: 0,
    retryBackoffMs: 0,
    onCheckpoint: (cp) => checkpoints.push(cp),
    speak: (verbal) => spoken.push(verbal),
    printVisual: (visual) => printed.push(visual)
  });

  const state = await runner.run({ id: 'young-inventors' }, { dryRun: true, run_id: 'run-cp-1' });
  assert.equal(state.status, 'paused');

  // checkpoint por etapa: started + succeeded de cada um dos 20 passos
  const started = checkpoints.filter((c) => c.event === 'step_started');
  const succeeded = checkpoints.filter((c) => c.event === 'step_succeeded');
  assert.equal(started.length, 20);
  assert.equal(succeeded.length, 20);

  // todos os checkpoints tem verbal + visual + progress
  for (const c of checkpoints.filter((c) => c.step_code)) {
    assert.ok(typeof c.verbal === 'string' && c.verbal.length > 0);
    assert.ok(typeof c.visual === 'string' && c.visual.length > 0);
    assert.ok(c.total === 20);
  }

  // portao gera checkpoint humano
  const gate = checkpoints.find((c) => c.event === 'gate_pause');
  assert.ok(gate);
  assert.equal(gate.verified, false);
  assert.ok(gate.verbal.toLowerCase().includes('aprovacao'));

  // sinais verbais e visuais foram emitidos
  assert.ok(spoken.length >= 40);
  assert.ok(printed.length >= 40);

  // telemetria contem eventos `checkpoint`
  const events = fs.readFileSync(path.join(telemetryDir, 'run-run-cp-1.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const cpEvents = events.filter((e) => e.event === CHECKPOINT_KIND);
  assert.ok(cpEvents.length >= 40);
  assert.ok(cpEvents.some((e) => e.checkpoint_event === 'step_started' && e.step_code === 'S01.1'));
  assert.ok(cpEvents.every((e) => e.verified === false));

  // nada de segredo na telemetria
  const raw = fs.readFileSync(path.join(telemetryDir, 'run-run-cp-1.jsonl'), 'utf8');
  assert.ok(!/sk_live_|pk_live_|rk_live_/.test(raw));
});

test('checkpoints podem ser desligados', async () => {
  const telemetryDir = tempDir();
  let count = 0;
  const runner = createRunner({ telemetryDir, maxRetries: 0, checkpoints: false, onCheckpoint: () => { count += 1; } });
  await runner.run({ id: 'o' }, { dryRun: true, run_id: 'run-off', steps: ['S01.1'] });
  assert.equal(count, 0);
});

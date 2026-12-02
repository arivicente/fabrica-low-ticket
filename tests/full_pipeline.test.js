import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { runFullPipeline } from '../src/orchestrator/full_pipeline.js';
import { defaultHandlers } from '../src/orchestrator/default_handlers.js';
import { createRunner } from '../src/orchestrator/runner.js';
import { STEP_CODES, S05_4_READY_FOR_TRAFFIC } from '../src/orchestrator/step_registry.js';
import { RUN_STATUS, STEP_STATUS } from '../src/orchestrator/state_machine.js';
import { GATE_PAYLOAD_KIND, GATE_PAUSE_EVENT, GATE_PAYLOAD_EVENT } from '../src/orchestrator/gate_payload.js';

function tempDir(prefix = 'full-pipeline-') {
  const base = process.env.OPENCODE_TEMP || path.join(os.tmpdir(), 'opencode');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

function readTelemetry(telemetryDir, runId) {
  const file = path.join(telemetryDir, `run-${runId}.jsonl`);
  return fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
}

test('encadeamento completo S01.1 -> S05.4 para em S05.4_READY_FOR_TRAFFIC aguardando humano', async () => {
  const telemetryDir = tempDir();
  const runner = createRunner({ telemetryDir, maxRetries: 0, retryBackoffMs: 0, checkpoints: false });
  const run_id = 'full-1';

  const state = await runFullPipeline(
    { id: 'o1', domain: 'x.com', headline: 'H', keywords: ['kw'], winningAd: { hookPreview: 'hook real' } },
    { runner, run_id, telemetryDir }
  );

  // passou por TODAS as etapas S01.1..S05.4 (20 + S03.3 alias canonico)
  assert.equal(STEP_CODES.length, 20);
  for (const code of STEP_CODES) {
    assert.ok(state.steps[code], `etapa ${code} presente`);
    assert.equal(state.steps[code].status, STEP_STATUS.SUCCEEDED, `etapa ${code} sucedida`);
  }

  // para obrigatoriamente em S05.4_READY_FOR_TRAFFIC; nao conclui; nao aprova
  assert.equal(state.status, RUN_STATUS.PAUSED);
  assert.equal(state.gate, S05_4_READY_FOR_TRAFFIC);
  assert.equal(state.gate_status, 'awaiting_human_approval');
  assert.equal(state.steps['S05.4'].status, STEP_STATUS.SUCCEEDED);
  assert.equal(state.steps['S05.3'].status, STEP_STATUS.SUCCEEDED);
  assert.notEqual(state.status, RUN_STATUS.COMPLETED);
  assert.notEqual(state.gate_status, 'approved');

  // S05.3 maker-checker aprovou antes de S05.4
  assert.equal(state.outputs['S05.3']?.ok, true);

  // pipeline.lock liberado (Item #1 intacto); nada externo
  assert.equal(fs.existsSync(path.join(telemetryDir, 'pipeline.lock')), false);
});

test('payload estruturado de aviso do portao registrado na telemetria', async () => {
  const telemetryDir = tempDir();
  const run_id = 'gate-1';
  const state = await runFullPipeline({ id: 'o1' }, {
    run_id,
    telemetryDir,
    runnerOptions: { telemetryDir, maxRetries: 0, retryBackoffMs: 0, checkpoints: false }
  });

  const events = readTelemetry(telemetryDir, run_id);

  const pause = events.find((e) => e.event === GATE_PAUSE_EVENT);
  assert.ok(pause, 'evento gate_pause');
  assert.equal(pause.gate, S05_4_READY_FOR_TRAFFIC);

  const payloadEvent = events.find((e) => e.event === GATE_PAYLOAD_EVENT);
  assert.ok(payloadEvent, 'evento gate_payload');
  assert.equal(payloadEvent.kind, GATE_PAYLOAD_KIND);
  assert.equal(payloadEvent.gate, S05_4_READY_FOR_TRAFFIC);
  assert.equal(payloadEvent.gate_status, 'awaiting_human_approval');
  assert.equal(payloadEvent.requires_human_approval, true);
  assert.equal(payloadEvent.auto_approved, false);
  assert.equal(payloadEvent.approved, false);
  assert.equal(payloadEvent.blocking, true);
  assert.equal(payloadEvent.action_required, 'human_approval');
  assert.equal(payloadEvent.ready_for_traffic, false);
  assert.equal(payloadEvent.run_id, run_id);
  assert.equal(payloadEvent.offer_id, 'o1');
  assert.ok(Array.isArray(payloadEvent.succeeded_steps) && payloadEvent.succeeded_steps.includes('S05.4'));
  assert.ok(payloadEvent.succeeded_steps.includes('S05.3'));
  assert.ok(payloadEvent.human_approval?.approved_by_required === true);
  // sem disparo real de WhatsApp
  assert.equal(payloadEvent.notifications?.whatsapp_real, false);
  assert.equal(payloadEvent.notifications?.sent, false);
  assert.equal(payloadEvent.notifications?.mode, 'payload_only');
  // sem segredos
  const raw = JSON.stringify(payloadEvent);
  assert.ok(!/sk_|pk_|rk_|apify_api_|xai-|Bearer\s+|secret|password/i.test(raw));

  // run segue pausado; nao aprovado automaticamente
  assert.equal(state.status, RUN_STATUS.PAUSED);
});

test('maker-checker reprova S05.3 -> retorna para S05.2; nao chega a S05.4', async () => {
  const telemetryDir = tempDir();
  const runner = createRunner({ telemetryDir, maxRetries: 0, retryBackoffMs: 0, checkpoints: false });
  const run_id = 'rewind-1';

  const state = await runner.run({ id: 'o1' }, {
    run_id,
    telemetryDir,
    maxRetries: 0,
    maxRewinds: 1,
    handlers: {
      ...defaultHandlers,
      // S05.2 sempre produz artefato insuficiente -> S05.3 reprova
      'S05.2': async () => ({ ok: true, output: {} })
    }
  });

  assert.notEqual(state.status, RUN_STATUS.PAUSED);
  assert.notEqual(state.gate, S05_4_READY_FOR_TRAFFIC);
  assert.notEqual(state.steps['S05.4'].status, STEP_STATUS.SUCCEEDED);
  assert.equal(state.steps['S05.3'].status, STEP_STATUS.FAILED);
  assert.equal(state.status, RUN_STATUS.FAILED);

  const events = readTelemetry(telemetryDir, run_id);
  const rewind = events.find((e) => e.event === 'rewind' && e.from === 'S05.3' && e.to === 'S05.2');
  assert.ok(rewind, 'evento rewind S05.3 -> S05.2');
  assert.equal(events.some((e) => e.event === GATE_PAYLOAD_EVENT), false, 'nao chega ao portao');
});

test('bloqueio de avanco sem aprovacao humana explicita', async () => {
  const telemetryDir = tempDir();
  const runner = createRunner({ telemetryDir, maxRetries: 0, retryBackoffMs: 0, checkpoints: false });
  const state = await runFullPipeline({ id: 'o1' }, { runner, run_id: 'gate-block', telemetryDir });

  assert.equal(state.status, RUN_STATUS.PAUSED);
  assert.equal(state.gate_status, 'awaiting_human_approval');

  // sem approved_by -> lanca; nao aprova
  assert.throws(() => runner.approveReadyForTraffic(state, {}), /aprovacao humana explicita/);
  assert.throws(() => runner.approveReadyForTraffic(state, { approved_by: null }), /aprovacao humana explicita/);
  assert.throws(() => runner.approveReadyForTraffic(state, { approved_by: '   ' }), /aprovacao humana explicita/);
  assert.throws(() => runner.approveReadyForTraffic(state, { approved_by: '' }), /aprovacao humana explicita/);
  assert.throws(() => runner.approveReadyForTraffic(state), /aprovacao humana explicita/);

  // portao inesperado tambem bloqueia
  assert.throws(() => runner.approveReadyForTraffic({ ...state, gate: null }, { approved_by: 'humano' }), /portao inesperado/);

  // continua pausado, nao concluido
  assert.equal(state.status, RUN_STATUS.PAUSED);
  assert.equal(state.gate_status, 'awaiting_human_approval');

  // so aprova com humano explicito
  const approved = runner.approveReadyForTraffic(state, { approved_by: 'humano@exemplo' });
  assert.equal(approved.status, RUN_STATUS.COMPLETED);
  assert.equal(approved.gate_status, 'approved');
  assert.equal(approved.approved_by, 'humano@exemplo');
  // nada publicado
  assert.equal(fs.existsSync(path.join(telemetryDir, 'pipeline.lock')), false);
});

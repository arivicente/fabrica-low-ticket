/**
 * Payload estruturado de aviso do portao S05.4_READY_FOR_TRAFFIC (Item #3).
 *
 * Registrado na telemetria (eventos `gate_pause` + `gate_payload`).
 * NAO dispara WhatsApp real, NAO aprova S05.4, NAO publica/Stripe/traffic.
 * Sanitizado (nunca inclui segredos); `emit` re-aplica `sanitizeTelemetry`.
 */

export const S05_4_READY_FOR_TRAFFIC = 'S05.4_READY_FOR_TRAFFIC';
export const GATE_PAYLOAD_KIND = 'S05.4_GATE_PAYLOAD';
export const GATE_PAUSE_EVENT = 'gate_pause';
export const GATE_PAYLOAD_EVENT = 'gate_payload';

function nowIso(clock) {
  if (typeof clock === 'function') return clock();
  if (clock instanceof Date) return clock.toISOString();
  return new Date().toISOString();
}

function safe(str, max = 280) {
  if (str == null) return null;
  const s = String(str).replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * Monta o payload do portao a partir do `state`.
 * `gate_status: 'awaiting_human_approval'`; `approved:false`; `auto_approved:false`.
 */
export function buildGatePayload(state = {}, { gate = S05_4_READY_FOR_TRAFFIC, now = null } = {}) {
  const outputs = state.outputs ?? {};
  const steps = state.steps ?? {};
  const succeededSteps = Object.values(steps)
    .filter((s) => s?.status === 'succeeded')
    .map((s) => s.step_code);

  const maker = outputs['S05.3'] ?? outputs.S05_3 ?? null;
  const model = outputs['S05.2'] ?? outputs.S05_2 ?? null;
  const page = model?.page ?? null;
  const ads = model?.ads ?? null;
  const checkout = model?.checkout ?? null;
  const adsCount = Array.isArray(ads?.ads) ? ads.ads.length : (Array.isArray(ads) ? ads.length : 0);

  return {
    kind: GATE_PAYLOAD_KIND,
    gate,
    gate_status: 'awaiting_human_approval',
    requires_human_approval: true,
    auto_approved: false,
    approved: false,
    blocking: true,
    action_required: 'human_approval',
    ready_for_traffic: false, // so apos aprovacao humana explicita
    // identificadores (nao sao credenciais)
    run_id: safe(state.run_id),
    offer_id: safe(state.offer_id),
    step_code: safe(state.current_step ?? 'S05.4'),
    succeeded_steps: succeededSteps,
    maker_checker: maker
      ? { ok: maker.ok === true, rewind_to: maker.rewind_to ?? null, reason: safe(maker.reason) }
      : null,
    artifacts: {
      page_ready: Boolean(page),
      ads_ready: adsCount === 3,
      ads_count: adsCount,
      checkout_ready: Boolean(checkout),
      checkout_simulated: checkout?.simulated === true
    },
    human_approval: {
      required: true,
      approved_by: null,
      approved_at: null,
      approve_via: 'approveReadyForTraffic(state, { approved_by })',
      approved_by_required: true
    },
    notifications: {
      // sem disparo real; apenas payload
      whatsapp_real: false,
      sent: false,
      mode: 'payload_only'
    },
    created_at: nowIso(now)
  };
}

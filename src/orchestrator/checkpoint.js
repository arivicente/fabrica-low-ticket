/**
 * Checkpoint por etapa do orquestrador (sinal verbal + visual).
 *
 * Para CADA passo (e para eventos de portao/rewind/retry/falha/fim de run)
 * emite um objeto `checkpoint` com:
 *   - `kind`: 'checkpoint'
 *   - `event`: evento de origem (step_started | step_succeeded | step_failed | ...)
 *   - `run_id`, `offer_id`, `step_code`, `step_name`, `status`
 *   - `index`, `total`, `progress` (1-based; `progress` = "N/M")
 *   - `verbal`: frase curta para anunciar em voz (TTS/leitura) ou no log falado
 *   - `visual`: linha ASCII pronta para terminal/UI
 *   - `message`: alias de `verbal`
 *
 * Honesto e sanitizado: nunca inclui output do passo, segredos ou payloads.
 * `checkpoint` sempre contem `verified=false` quando nao ha verificacao real
 * embutida; o sinal e sobre a etapa, nao sobre a qualidade do resultado.
 *
 * Nao faz I/O por conta propria: quem integra decide imprimir, falar (TTS),
 * renderizar na UI ou persistir. `CheckpointEmitter` oferece esses ganchos.
 */

export const CHECKPOINT_KIND = 'checkpoint';

/** Eventos que geram checkpoint. */
export const CHECKPOINT_EVENTS = Object.freeze([
  'run_started',
  'step_started',
  'step_succeeded',
  'step_retry',
  'step_failed',
  'rewind',
  'gate_pause',
  'gate_approved',
  'run_completed',
  'run_failed'
]);

const EVENT_LABEL = Object.freeze({
  run_started: 'RUN_INICIADO',
  step_started: 'EM_ANDAMENTO',
  step_succeeded: 'CONCLUIDO',
  step_retry: 'RETENTANDO',
  step_failed: 'FALHOU',
  rewind: 'REWIND',
  gate_pause: 'AGUARDANDO_APROVACAO',
  gate_approved: 'APROVADO',
  run_completed: 'RUN_CONCLUIDO',
  run_failed: 'RUN_FALHOU'
});

/** Rotulo verbal (PT-BR) por evento. */
const VERBAL_VERB = Object.freeze({
  run_started: 'iniciado',
  step_started: 'iniciando',
  step_succeeded: 'concluido',
  step_retry: 'tentando novamente',
  step_failed: 'falhou',
  rewind: 'voltando para refazer',
  gate_pause: 'aguardando sua aprovacao humana',
  gate_approved: 'aprovado por humano',
  run_completed: 'concluido',
  run_failed: 'falhou'
});

function safeStepName(stepCode, registryByCode) {
  if (!stepCode) return null;
  const step = registryByCode?.get?.(stepCode);
  return step?.name ?? null;
}

/**
 * Monta um checkpoint sanitizado. Nao inclui `output`.
 */
export function buildCheckpoint({
  event,
  run_id = null,
  offer_id = null,
  step_code = null,
  step_name = null,
  status = null,
  attempt = null,
  index = null,
  total = null,
  gate = null,
  extra = null
} = {}) {
  const label = EVENT_LABEL[event] ?? event;
  const verb = VERBAL_VERB[event] ?? event;
  const hasIndex = Number.isInteger(index) && index >= 1;
  const hasTotal = Number.isInteger(total) && total >= 1;
  const progress = hasIndex && hasTotal ? `${index}/${total}` : null;

  const stepLabel = step_code
    ? `${step_code}${step_name ? ` ${step_name}` : ''}`
    : null;

  const verbal = buildVerbal({ event, verb, stepLabel, progress, gate, attempt, run_id, offer_id });
  const visual = buildVisual({ label, stepLabel, progress, status, attempt, gate, verbal });

  return {
    kind: CHECKPOINT_KIND,
    event,
    verified: false,
    run_id,
    offer_id,
    step_code,
    step_name,
    status,
    attempt,
    index: hasIndex ? index : null,
    total: hasTotal ? total : null,
    progress,
    gate,
    label,
    verbal,
    visual,
    message: verbal,
    extra: extra ?? null
  };
}

function buildVerbal({ event, verb, stepLabel, progress, gate, attempt, run_id, offer_id }) {
  const parts = [];
  if (stepLabel) parts.push(stepLabel);
  parts.push(verb);
  if (event === 'step_retry' && attempt) parts.push(`tentativa ${attempt}`);
  if (progress) parts.push(`(${progress})`);
  if (gate) parts.push(`portao ${gate}`);
  const who = offer_id ? `oferta ${offer_id}` : null;
  if (event === 'run_started') return `Run iniciado${who ? ` para ${who}` : ''}${run_id ? ` (run ${run_id})` : ''}.`;
  if (event === 'run_completed') return `Run concluido${who ? ` para ${who}` : ''}.`;
  if (event === 'run_failed') return `Run falhou${who ? ` para ${who}` : ''}.`;
  if (event === 'gate_pause') return `${stepLabel ?? 'Portao'} aguardando sua aprovacao humana${gate ? ` (${gate})` : ''}. Nada foi publicado.`;
  return `${parts.join(' ')}.`;
}

function buildVisual({ label, stepLabel, progress, status, attempt, gate, verbal }) {
  const tag = progress ? `[${progress.padStart(5)}]` : '[  ---]';
  const name = stepLabel ?? '-';
  const extra = [
    status ? status : null,
    attempt ? `attempt=${attempt}` : null,
    gate ? `gate=${gate}` : null
  ].filter(Boolean).join(' ');
  const head = `${tag} ${name}`;
  const dots = Math.max(1, 40 - head.length);
  return `${head} ${'.'.repeat(dots)} ${label}${extra ? ` ${extra}` : ''}`;
}

/**
 * Emissor de checkpoints. Plugavel.
 *
 * @param {object} opts
 *  - onCheckpoint(cp): callback com o checkpoint sanitizado
 *  - speak(verbal, cp): callback verbal (ex.: TTS do SO); chamado se `verbal=true`
 *  - printVisual(visual, cp): callback visual; se omitido usa `stream.write`
 *  - stream: destino visual (default process.stderr); `null` desliga
 *  - verbal: habilita sinal verbal (default true)
 *  - visual: habilita sinal visual (default true)
 *  - registry: Map step_code->step (para `step_name`)
 */
export class CheckpointEmitter {
  constructor(opts = {}) {
    this.onCheckpoint = opts.onCheckpoint ?? null;
    this.speak = opts.speak ?? null;
    this.printVisual = opts.printVisual ?? null;
    this.stream = opts.stream === undefined ? process.stderr : opts.stream;
    this.verbal = opts.verbal ?? true;
    this.visual = opts.visual ?? true;
    this.registry = opts.registry ?? null;
    this.history = [];
  }

  registryByCode() {
    if (this.registry instanceof Map) return this.registry;
    if (Array.isArray(this.registry)) {
      return new Map(this.registry.map((s) => [s.step_code, s]));
    }
    return null;
  }

  emit(checkpoint) {
    this.history.push(checkpoint);
    // callback sempre recebe o checkpoint completo e sanitizado
    try { this.onCheckpoint?.(checkpoint); } catch { /* sinal nunca derruba o run */ }

    if (this.verbal) {
      try { this.speak?.(checkpoint.verbal, checkpoint); } catch { /* noop */ }
    }
    if (this.visual) {
      const line = `${checkpoint.visual}\n`;
      try {
        if (this.printVisual) this.printVisual(checkpoint.visual, checkpoint);
        else this.stream?.write?.(line);
      } catch { /* noop */ }
    }
    return checkpoint;
  }

  /**
   * Atalho: monta + emite a partir de um evento do runner.
   */
  emitEvent(event, state = {}, details = {}) {
    if (!CHECKPOINT_EVENTS.includes(event)) return null;
    const stepCode = details.step_code ?? state.step_code ?? state.current_step ?? null;
    const steps = Object.keys(state.steps ?? {});
    const idx = stepCode ? steps.indexOf(stepCode) : -1;
    const index = idx >= 0 ? idx + 1 : null;
    const total = steps.length || null;
    const status = stepCode ? (state.steps?.[stepCode]?.status ?? null) : null;

    return this.emit(buildCheckpoint({
      event,
      run_id: state.run_id ?? null,
      offer_id: state.offer_id ?? null,
      step_code: stepCode,
      step_name: safeStepName(stepCode, this.registryByCode()),
      status,
      attempt: details.attempt ?? state.steps?.[stepCode]?.attempts ?? null,
      index,
      total,
      gate: details.gate ?? state.gate ?? null,
      extra: details.extra ?? null
    }));
  }
}

export function createCheckpointEmitter(opts = {}) {
  return new CheckpointEmitter(opts);
}

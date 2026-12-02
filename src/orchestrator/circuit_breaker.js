/**
 * Circuit Breaker (trava de disjuntor) - Item #2.
 *
 * Disjuntor simples e deterministico, por chave de servico
 * (ex.: `apify`, `trends`, `lp_inspector`, `step:S01.1`, `checkout`, `rede`).
 *
 * Estados:
 *   - `CLOSED`    : servico saudavel; requisicoes passam. Falhas consecutivas contam.
 *   - `OPEN`      : servico degradado; requisicoes sao bloqueadas rapido
 *                   (`CircuitBreakerError`, code `CIRCUIT_OPEN`) ate `cooldownMs` passar.
 *   - `HALF_OPEN` : apos cooldown, deixa teste(s); `successThreshold` sucessos -> `CLOSED`;
 *                   qualquer falha -> `OPEN` novamente.
 *
 * `DEGRADED_MODE`: servico com breaker `OPEN`/`HALF_OPEN` fica degradado,
 * SEM derrubar etapas independentes nem outros servicos. `degradedServices()`
 * lista o que esta degradado. Nunca registra segredos.
 *
 * `now` e injetavel para testes deterministicos. Nao altera `pipeline.lock`.
 */

export const CIRCUIT_CLOSED = 'CLOSED';
export const CIRCUIT_OPEN = 'OPEN';
export const CIRCUIT_HALF_OPEN = 'HALF_OPEN';

export const CIRCUIT_STATE = Object.freeze({
  CLOSED: CIRCUIT_CLOSED,
  OPEN: CIRCUIT_OPEN,
  HALF_OPEN: CIRCUIT_HALF_OPEN
});

export const DEGRADED_MODE = 'DEGRADED_MODE';
export const DEGRADED_MODE_EVENT = 'degraded_mode';

export const CIRCUIT_BREAKER_DEFAULTS = Object.freeze({
  failureThreshold: 3,
  cooldownMs: 30_000,
  successThreshold: 1
});

export class CircuitBreakerError extends Error {
  constructor(message, { code = CIRCUIT_OPEN, service = null, retryAfterMs = null } = {}) {
    super(message);
    this.name = 'CircuitBreakerError';
    this.code = code;
    this.service = service;
    this.retryAfterMs = retryAfterMs;
  }
}

function positiveInt(value, fallback) {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function nonNegativeMs(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function emptyService(service) {
  return {
    service,
    state: CIRCUIT_CLOSED,
    consecutiveFailures: 0,
    consecutiveSuccesses: 0,
    openedAt: null,
    lastFailureAt: null,
    lastSuccessAt: null,
    totalFailures: 0,
    totalSuccesses: 0
  };
}

export class CircuitBreaker {
  constructor(options = {}) {
    this.failureThreshold = positiveInt(options.failureThreshold, CIRCUIT_BREAKER_DEFAULTS.failureThreshold);
    this.cooldownMs = nonNegativeMs(options.cooldownMs, CIRCUIT_BREAKER_DEFAULTS.cooldownMs);
    this.successThreshold = positiveInt(options.successThreshold, CIRCUIT_BREAKER_DEFAULTS.successThreshold);
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this._services = new Map();
  }

  _get(service) {
    const key = String(service ?? 'unknown');
    let s = this._services.get(key);
    if (!s) {
      s = emptyService(key);
      this._services.set(key, s);
    }
    return s;
  }

  /** Aplica transicao OPEN -> HALF_OPEN quando o cooldown ja passou. */
  _normalize(service) {
    const s = this._get(service);
    if (s.state === CIRCUIT_OPEN && s.openedAt != null && (this.now() - s.openedAt) >= this.cooldownMs) {
      s.state = CIRCUIT_HALF_OPEN;
      s.consecutiveSuccesses = 0;
    }
    return s;
  }

  /** Estado efetivo do servico (considera cooldown). */
  getState(service) {
    return this._normalize(service).state;
  }

  /** `true` se NAO pode chamar o servico agora (breaker OPEN). */
  isOpen(service) {
    return this.getState(service) === CIRCUIT_OPEN;
  }

  /** `true` se permite a requisicao (CLOSED ou HALF_OPEN apos cooldown). */
  canRequest(service) {
    return this.getState(service) !== CIRCUIT_OPEN;
  }

  /** Servico degradado = nao esta totalmente CLOSED. Nao afeta outros servicos. */
  isDegraded(service) {
    return this.getState(service) !== CIRCUIT_CLOSED;
  }

  /** Lista de chaves de servico em DEGRADED_MODE. */
  degradedServices() {
    const out = [];
    for (const key of this._services.keys()) {
      if (this.isDegraded(key)) out.push(key);
    }
    return out;
  }

  /** `DEGRADED_MODE` se ha algum servico degradado. */
  get degradedMode() {
    return this.degradedServices().length > 0;
  }

  recordSuccess(service) {
    const s = this._normalize(service);
    s.totalSuccesses += 1;
    s.lastSuccessAt = this.now();
    s.consecutiveFailures = 0;

    if (s.state === CIRCUIT_HALF_OPEN) {
      s.consecutiveSuccesses += 1;
      if (s.consecutiveSuccesses >= this.successThreshold) {
        s.state = CIRCUIT_CLOSED;
        s.openedAt = null;
        s.consecutiveSuccesses = 0;
      }
    } else {
      s.state = CIRCUIT_CLOSED;
      s.openedAt = null;
      s.consecutiveSuccesses = 0;
    }
    return s.state;
  }

  recordFailure(service) {
    const s = this._normalize(service);
    s.totalFailures += 1;
    s.lastFailureAt = this.now();
    s.consecutiveFailures += 1;
    s.consecutiveSuccesses = 0;

    if (s.state === CIRCUIT_HALF_OPEN) {
      // teste em half-open falhou -> reabre
      s.state = CIRCUIT_OPEN;
      s.openedAt = this.now();
    } else if (s.state === CIRCUIT_CLOSED && s.consecutiveFailures >= this.failureThreshold) {
      s.state = CIRCUIT_OPEN;
      s.openedAt = this.now();
    } else if (s.state === CIRCUIT_OPEN) {
      s.openedAt = this.now(); // reinicia cooldown
    }
    return s.state;
  }

  /** Snapshot (copia) do estado de um servico. */
  stats(service) {
    return { ...this._normalize(service) };
  }

  /** Reseta um servico. */
  reset(service) {
    const key = String(service ?? 'unknown');
    this._services.set(key, emptyService(key));
  }

  /** Reseta tudo. */
  resetAll() {
    this._services.clear();
  }

  /**
   * Executa `fn` sob protecao do breaker.
   * Se OPEN: bloqueia rapido com `CircuitBreakerError` (ou chama `options.fallback`).
   * Sucesso -> recordSuccess; erro -> recordFailure + rethrow.
   */
  async call(service, fn, options = {}) {
    if (typeof fn !== 'function') {
      throw new CircuitBreakerError('fn invalida', { code: 'CIRCUIT_BREAKER_INVALID_FN', service: String(service ?? 'unknown') });
    }
    const key = String(service ?? 'unknown');
    if (!this.canRequest(key)) {
      const retryAfterMs = this._retryAfterMs(key);
      const err = new CircuitBreakerError(`circuito aberto para ${key}`, { service: key, code: CIRCUIT_OPEN, retryAfterMs });
      if (typeof options.fallback === 'function') return await options.fallback(err);
      throw err;
    }
    try {
      const result = await fn();
      this.recordSuccess(key);
      return result;
    } catch (err) {
      this.recordFailure(key);
      throw err;
    }
  }

  _retryAfterMs(service) {
    const s = this._normalize(service);
    if (s.state !== CIRCUIT_OPEN || s.openedAt == null) return 0;
    return Math.max(0, this.cooldownMs - (this.now() - s.openedAt));
  }
}

/**
 * Pipeline lock (trava de concorrencia) - Item #1.
 *
 * Garante que apenas um run do orquestrador execute por vez.
 *
 * - Criacao atomica com flag `'wx'` (falha `EEXIST` se o lock ja existir).
 * - Arquivo `pipeline.lock` em `TELEMETRY_DIR` (`02-dados/telemetria` por padrao)
 *   contendo `{ pid, acquiredAt, runId }`. Nunca grava segredos.
 * - Lock orfao/expirado e limpo automaticamente:
 *   * `pid` morto (`process.kill(pid, 0)` lanca `ESRCH`; `EPERM` conta como ativo), ou
 *   * `acquiredAt` mais antigo que `ttlMs` (TTL), ou
 *   * conteudo invalido/ausente e arquivo mais antigo que `ttlMs`.
 * - `releaseLock()` remove o lock; so remove se o `runId` for o nosso
 *   (nao apaga lock de outro run). Nunca lanca.
 *
 * Integracao no runner: `acquireLock(...)` no inicio e `releaseLock(...)` no `finally`.
 */

import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

export const PIPELINE_LOCK_FILENAME = 'pipeline.lock';
export const DEFAULT_LOCK_TTL_MS = 10 * 60 * 1000; // 10 minutos

export class PipelineLockError extends Error {
  constructor(message, { code = 'PIPELINE_LOCK_ERROR', lockPath = null, existing = null } = {}) {
    super(message);
    this.name = 'PipelineLockError';
    this.code = code;
    this.lockPath = lockPath;
    this.existing = existing;
  }
}

/** Caminho padrao do lock dentro da pasta de telemetria. */
export function defaultLockPath(telemetryDir) {
  return path.join(telemetryDir, PIPELINE_LOCK_FILENAME);
}

/**
 * `true` se existe um processo ativo com esse pid.
 * `process.kill(pid, 0)` nao envia sinal; apenas testa existencia.
 * `EPERM` (existe mas sem permissao) conta como ativo; `ESRCH`/resto conta como inativo.
 */
export function isProcessActive(pid) {
  const pidNum = typeof pid === 'string' ? Number(pid) : pid;
  if (!Number.isInteger(pidNum) || pidNum <= 0) return false;
  try {
    process.kill(pidNum, 0);
    return true;
  } catch (err) {
    if (err && err.code === 'EPERM') return true;
    return false;
  }
}

/** Le e parseia o lock. Retorna `null` se ausente ou invalido. Nunca lanca. */
export function readLock(lockPath) {
  let raw;
  try {
    raw = fs.readFileSync(lockPath, 'utf8');
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseAcquiredAtMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return ms;
    const asNum = Number(value);
    if (Number.isFinite(asNum)) return asNum;
  }
  return NaN;
}

function lockMtimeMs(lockPath) {
  try {
    return fs.statSync(lockPath).mtimeMs;
  } catch {
    return NaN;
  }
}

/**
 * Decide se um lock existente esta orfao/expirado.
 * Conservador: pid desconhecido + arquivo recente NAO conta como orfao
 * (evita corrida com outro processo que acabou de criar o lock).
 */
export function isLockStale(lockPath, existing, { nowMs = Date.now(), ttlMs = DEFAULT_LOCK_TTL_MS } = {}) {
  const pidRaw = existing?.pid;
  const pidNum = typeof pidRaw === 'string' ? Number(pidRaw) : pidRaw;
  const hasPid = Number.isInteger(pidNum) && pidNum > 0;
  const pidInactive = hasPid && !isProcessActive(pidNum);

  const acquiredAtMs = parseAcquiredAtMs(existing?.acquiredAt);
  let expired;
  if (Number.isFinite(acquiredAtMs)) {
    expired = (nowMs - acquiredAtMs) >= ttlMs;
  } else {
    const mtimeMs = lockMtimeMs(lockPath);
    expired = Number.isFinite(mtimeMs) ? (nowMs - mtimeMs) >= ttlMs : true;
  }

  return { stale: pidInactive || expired, pidInactive, expired, hasPid };
}

/**
 * Tenta adquirir o lock de forma atomica.
 *
 * @returns {{ acquired: true, lockPath, runId, pid, acquiredAt, reclaimedStale, release }}
 *        | {{ acquired: false, reason, lockPath, existing, lockInfo }}
 * Lanca `PipelineLockError` apenas em erro de I/O real (nao em concorrencia).
 */
export function acquireLock(lockPath, options = {}) {
  if (!lockPath || typeof lockPath !== 'string') {
    throw new PipelineLockError('lockPath invalido', { code: 'PIPELINE_LOCK_INVALID_PATH' });
  }
  const ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : DEFAULT_LOCK_TTL_MS;
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const runId = String(options.runId ?? randomUUID());
  const pid = Number.isInteger(options.pid) ? options.pid : process.pid;
  const acquiredAt = new Date(nowMs).toISOString();

  const dir = path.dirname(lockPath);
  fs.mkdirSync(dir, { recursive: true });

  const payload = JSON.stringify({ pid, acquiredAt, runId }, null, 2);

  const tryCreate = () => {
    // `'wx'`: cria o arquivo; falha EEXIST se ja existir. Atomico no nivel do SO.
    const fd = fs.openSync(lockPath, 'wx');
    try {
      fs.writeFileSync(fd, payload, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
  };

  const success = (reclaimedStale, lockInfo = null) => ({
    acquired: true,
    lockPath,
    runId,
    pid,
    acquiredAt,
    reclaimedStale,
    lockInfo,
    release: () => releaseLock(lockPath, { runId })
  });

  // 1a tentativa: criacao atomica.
  try {
    tryCreate();
    return success(false);
  } catch (err) {
    if (err.code !== 'EEXIST') {
      // Erro de I/O real ao criar: nao deixa lixo parcial.
      try { fs.unlinkSync(lockPath); } catch { /* noop */ }
      throw new PipelineLockError(`falha ao criar lock: ${err.message}`, {
        code: 'PIPELINE_LOCK_IO', lockPath
      });
    }
  }

  // Lock ja existe: verificar se esta orfao/expirado.
  const existing = readLock(lockPath);
  const lockInfo = isLockStale(lockPath, existing, { nowMs, ttlMs });

  if (!lockInfo.stale) {
    return {
      acquired: false,
      reason: 'PIPELINE_LOCKED',
      lockPath,
      existing,
      lockInfo
    };
  }

  // Lock orfao/expirado: remover e tentar novamente uma unica vez.
  try { fs.unlinkSync(lockPath); } catch { /* outro processo pode ter removido */ }

  try {
    tryCreate();
    return success(true, lockInfo);
  } catch (err) {
    if (err.code === 'EEXIST') {
      return {
        acquired: false,
        reason: 'PIPELINE_LOCKED',
        lockPath,
        existing: readLock(lockPath),
        lockInfo
      };
    }
    throw new PipelineLockError(`falha ao recriar lock: ${err.message}`, {
      code: 'PIPELINE_LOCK_IO', lockPath
    });
  }
}

/**
 * Libera o lock. Nunca lanca; retorna `true` se removeu.
 * Se `runId` for informado e o lock no disco for de outro run, NAO remove.
 */
export function releaseLock(lockPath, options = {}) {
  if (!lockPath || typeof lockPath !== 'string') return false;
  const runId = options.runId;

  let existing = null;
  try {
    existing = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    // conteudo invalido: ainda tenta remover abaixo (lock orfao).
    existing = null;
  }

  if (runId != null && existing && existing.runId != null && String(existing.runId) !== String(runId)) {
    return false; // nao apaga lock de outro run
  }

  try {
    fs.unlinkSync(lockPath);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    return false; // release nunca derruba o run
  }
}

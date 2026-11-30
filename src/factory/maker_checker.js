/**
 * Contrato Maker-Checker.
 *
 * Maker produz artifact; Checker verifica. Nada e publicado automaticamente.
 * Checker pode retornar boolean, {ok, checks, reason} ou lancar erro.
 */

function asArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

export function getMaker(moduleOrFn) {
  if (typeof moduleOrFn === 'function') return moduleOrFn;
  if (typeof moduleOrFn?.make === 'function') return moduleOrFn.make;
  if (typeof moduleOrFn?.maker === 'function') return moduleOrFn.maker;
  throw new Error('maker invalido: esperado funcao ou {make}');
}

export function getChecker(moduleOrFn) {
  if (typeof moduleOrFn === 'function') return moduleOrFn;
  if (typeof moduleOrFn?.check === 'function') return moduleOrFn.check;
  if (typeof moduleOrFn?.checker === 'function') return moduleOrFn.checker;
  throw new Error('checker invalido: esperado funcao ou {check}');
}

export function normalizeCheckResult(result) {
  if (result === true) return { ok: true, checks: [], reason: null };
  if (result === false) return { ok: false, checks: [], reason: 'checker reprovou' };
  if (!result || typeof result !== 'object') return { ok: false, checks: [], reason: 'checker nao retornou resultado' };
  const checks = asArray(result.checks ?? result.failures ?? result.errors ?? []);
  const ok = result.ok === true || (result.ok === undefined && checks.every((c) => c?.ok !== false));
  return {
    ...result,
    ok,
    checks,
    reason: result.reason ?? (ok ? null : 'checker reprovou')
  };
}

export async function runMakerChecker({ maker, checker, input, context = {} }) {
  const make = getMaker(maker);
  const check = getChecker(checker);
  const artifact = await make(input, context);
  let checkResult;
  try {
    checkResult = normalizeCheckResult(await check(artifact, context, input));
  } catch (err) {
    checkResult = {
      ok: false,
      checks: [{ ok: false, name: 'checker_exception', message: err.message }],
      reason: err.message
    };
  }
  return {
    ok: checkResult.ok === true,
    artifact,
    checks: checkResult.checks ?? [],
    check: checkResult,
    reason: checkResult.reason ?? null
  };
}

export function check(name, ok, details = {}) {
  return { name, ok: Boolean(ok), ...details };
}

const SECRET_VALUE_RE = /^(sk|pk|rk)_(live|test)_|^apify_api_|^xai-|^EAA[A-Za-z0-9]|^Bearer\s+/i;
const SECRET_KEY_RE = /(secret|token|password|api[_-]?key|access[_-]?key|secret[_-]?key|authorization)/i;

export function findHardcodedSecrets(value, path = '$', found = []) {
  if (value === null || value === undefined) return found;
  if (typeof value === 'string') {
    if (SECRET_VALUE_RE.test(value)) found.push({ path, reason: 'valor parece credencial' });
    return found;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => findHardcodedSecrets(v, `${path}[${i}]`, found));
    return found;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEY_RE.test(k) && typeof v === 'string' && v.trim() !== '') {
        // Nomes de binding como SALES_DB/META_ACCESS_TOKEN sem valor nao sao segredo.
        // Valor nao vazio em campo sensivel e reprovado.
        found.push({ path: `${path}.${k}`, reason: 'campo sensivel preenchido' });
      }
      findHardcodedSecrets(v, `${path}.${k}`, found);
    }
  }
  return found;
}

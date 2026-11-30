/**
 * Validador rigoroso de status de Landing Page antes de registrar ou disparar alerta.
 * Tolera rate-limit (429) e falhas transitórias com 1 retry e backoff curto (autonomia honesta:
 * 429 real após retry → NOT live; nunca assume online sem confirmação).
 */
export async function verifyUrlIsLive(targetUrl, timeoutMs = 8000, { retries = 1, retryDelayMs = 1500 } = {}) {
  if (!targetUrl || typeof targetUrl !== 'string') return { isLive: false, reason: 'URL inválida' };
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) return { isLive: false, reason: 'URL sem http(s)' };

  let last = { isLive: false, reason: 'desconhecido' };

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const res = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        },
        signal: controller.signal
      });
      clearTimeout(timer);

      if (res.status >= 200 && res.status < 400) {
        return { isLive: true, finalUrl: res.url, statusCode: res.status };
      }

      last = { isLive: false, statusCode: res.status, reason: `HTTP Status ${res.status}` };
      // 429/5xx podem ser transitórios: retry; 4xx definitivo: não adianta
      const transient = res.status === 429 || res.status >= 500;
      if (!transient) break;
    } catch (err) {
      last = { isLive: false, reason: err.message };
    }

    if (attempt < retries) await new Promise(r => setTimeout(r, retryDelayMs));
  }

  return last;
}

/**
 * Validador rigoroso de status de Landing Page antes de registrar ou disparar alerta
 */
export async function verifyUrlIsLive(targetUrl, timeoutMs = 8000) {
  if (!targetUrl || typeof targetUrl !== 'string') return false;
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) return false;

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

    // Considera online se status 200 a 399
    if (res.status >= 200 && res.status < 400) {
      return {
        isLive: true,
        finalUrl: res.url,
        statusCode: res.status
      };
    }

    return {
      isLive: false,
      statusCode: res.status,
      reason: `HTTP Status ${res.status}`
    };
  } catch (err) {
    return {
      isLive: false,
      reason: err.message
    };
  }
}

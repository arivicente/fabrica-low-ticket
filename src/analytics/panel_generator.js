/**
 * MINERADOR DE OFERTAS | Painel HTML Estático Clean
 *
 * Gera um único arquivo HTML sem servidor, sem build, sem dependências externas.
 * Abre direto no navegador. Focado em decisão rápida (GO / CAUTELA / DESCARTAR).
 */

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMoney(n, currency = 'USD') {
  if (!Number.isFinite(n)) return 'n/d';
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(n);
  } catch {
    return `${n}`;
  }
}

function originBadge(offer) {
  const ds = offer.dataSource || offer.scanMeta?.dataSource || 'legacy';
  if (ds === 'live' || ds === 'ao_vivo' || ds === 'real') return { label: '[AO VIVO]', cls: 'live' };
  if (ds === 'mock' || ds === 'simulado' || ds === 'simulated') return { label: 'SIMULADO', cls: 'simulated' };
  return { label: 'LEGADO', cls: 'legacy' };
}

function verdict(offer) {
  const score = offer.qualification?.score ?? Math.round(offer.escalaScore * 0.4 || 0);
  const gatesPassed = offer.qualification?.gatesPassed;
  const econTier = offer.economics?.tier;
  const lp = offer.lpInspection || {};

  if (gatesPassed === false) return { label: 'DESCARTAR', cls: 'discard' };
  if (lp.isPhysicalProductSignal) return { label: 'DESCARTAR (físico)', cls: 'discard' };

  // Não basta score alto: precisa de evidência de funil/infoproduto real
  const hasCheckout = lp.checkoutPlatform && lp.checkoutPlatform !== 'Desconhecida';
  const hasVsl = lp.hasVslOrVideo;
  const hasH1 = !!lp.h1;

  if (score >= 70 && (hasCheckout || hasVsl || hasH1) && econTier !== 'red') return { label: 'GO', cls: 'go' };
  if (score >= 50) return { label: 'CAUTELA', cls: 'caution' };
  return { label: 'CAUTELA', cls: 'caution' };
}

function renderOfferCard(offer) {
  const id = escapeHtml(offer.id || '');
  const domain = escapeHtml(offer.domain || '');
  const targetUrl = escapeHtml(offer.targetUrl || '');
  const market = escapeHtml(offer.market || 'US');
  const currency = escapeHtml(offer.metrics?.ticketCurrency || 'USD');
  const ticket = escapeHtml(offer.metrics?.ticketEstimado || 'n/d');
  const aov = offer.upsellIntelligence?.projectedAOV || 'n/d';
  const ltv = offer.upsellIntelligence?.maxLTVEstimated || 'n/d';
  const escalaScore = offer.escalaScore ?? 0;
  const qualScore = offer.qualification?.score;
  const tier = offer.qualification?.tier || '—';
  const stage = offer.maturity?.stage || '—';
  const ads = offer.metrics?.totalAdsAtivos ?? 0;
  const days = offer.metrics?.diasAtivoMax ?? 0;
  const badge = originBadge(offer);
  const v = verdict(offer);

  const lp = offer.lpInspection || {};
  const econ = offer.economics || {};
  const topCreatives = Array.isArray(offer.topCreatives) ? offer.topCreatives.slice(0, 5) : [];
  const mind = offer.mindReaderData || {};
  const funnelElements = offer.upsellIntelligence?.discoveredFunnelElements || [];

  const checkout = escapeHtml(lp.checkoutPlatform || offer.upsellIntelligence?.checkoutPlatform || 'Desconhecida');
  const h1 = escapeHtml(lp.h1 || '(sem H1 detectado)');
  const lpTitle = escapeHtml(lp.title || '');
  const priceOnPage = escapeHtml(lp.priceOnPage || 'não detectado na página');
  const guarantee = lp.hasGuarantee ? '✓ Garantia/reembolso sinalizado' : '— sem garantia sinalizada';
  const vsl = lp.hasVslOrVideo ? '✓ VSL/vídeo detectado' : '— sem vídeo detectado';
  const physical = lp.isPhysicalProductSignal ? '<span class="warn">⚠️ sinais de produto físico</span>' : '';

  const creativesHtml = topCreatives.length === 0
    ? '<p class="muted">Sem criativos preservados ainda (rode scan com versão atual).</p>'
    : topCreatives.map(c => `
        <div class="creative">
          <div class="creative-head">
            <span class="badge small">${escapeHtml(c.mediaType || 'AD')}</span>
            <strong>${escapeHtml(c.headline || '(sem headline)')}</strong>
            <span class="muted">${c.diasAtivo ?? 0} dias ativo</span>
          </div>
          <p class="creative-text">${escapeHtml((c.adText || '').slice(0, 400))}</p>
          <div class="creative-links">
            ${c.adLibraryLink ? `<a href="${escapeHtml(c.adLibraryLink)}" target="_blank" rel="noreferrer">🔗 Meta Ad Library</a>` : ''}
            ${c.videoUrl ? `<a href="${escapeHtml(c.videoUrl)}" target="_blank" rel="noreferrer">🎬 Vídeo</a>` : ''}
          </div>
        </div>
      `).join('');

  const funnelHtml = funnelElements.length === 0
    ? '<li class="muted">Nenhum elemento de funil extra adicional detectado.</li>'
    : funnelElements.slice(0, 6).map(el => `<li>${escapeHtml(el.type || '')} — ${escapeHtml(el.name || el.url || '')}</li>`).join('');

  return `
  <article class="card" data-origin="${badge.cls}" data-verdict="${v.cls}" data-tier="${tier}">
    <header class="card-header">
      <div>
        <h3>${domain}</h3>
        <div class="muted">${market} · ${currency} · ${escapeHtml(offer.offerType || 'n/d')}</div>
      </div>
      <div class="badges">
        <span class="badge ${badge.cls}">${badge.label}</span>
        <span class="badge verdict-${v.cls}">${v.label}</span>
        ${qualScore !== undefined ? `<span class="badge">Score ${qualScore}</span>` : ''}
        <span class="badge">Escala ${escalaScore}</span>
      </div>
    </header>

    <section class="summary-grid">
      <div><span class="label">Ticket</span><strong>${ticket}</strong></div>
      <div><span class="label">AOV</span><strong>${escapeHtml(aov)}</strong></div>
      <div><span class="label">LTV</span><strong>${escapeHtml(ltv)}</strong></div>
      <div><span class="label">ROAS</span><strong>${Number.isFinite(econ.roas) ? econ.roas + 'x' : 'n/d'}</strong></div>
      <div><span class="label">Break-even</span><strong>${Number.isFinite(econ.breakEvenConversion) ? (econ.breakEvenConversion * 100).toFixed(2) + '%' : 'n/d'}</strong></div>
      <div><span class="label">Ads ativos</span><strong>${ads}</strong></div>
      <div><span class="label">Longevidade</span><strong>${days} dias</strong></div>
      <div><span class="label">Maturidade</span><strong>${escapeHtml(stage)}</strong></div>
    </section>

    <section class="block">
      <h4>🏷️ Raio-X da Landing Page</h4>
      <ul>
        <li><strong>H1:</strong> ${h1}</li>
        ${lpTitle ? `<li><strong>Title:</strong> ${lpTitle}</li>` : ''}
        <li><strong>Preço na página:</strong> ${priceOnPage}</li>
        <li><strong>Checkout detectado:</strong> ${checkout}</li>
        <li>${vsl} · ${guarantee}</li>
        ${physical}
      </ul>
      <div class="links">
        <a href="${targetUrl}" target="_blank" rel="noreferrer">🌐 Abrir Landing Page</a>
        ${offer.winningAd?.adLibraryLink ? `<a href="${escapeHtml(offer.winningAd.adLibraryLink)}" target="_blank" rel="noreferrer">🔗 Ad Library</a>` : ''}
      </div>
    </section>

    <section class="block">
      <h4>🎬 Top criativos</h4>
      ${creativesHtml}
    </section>

    <section class="block">
      <h4>🧠 Mente do cliente & funil</h4>
      <ul>
        ${mind.unspokenPain ? `<li><strong>Dor oculta:</strong> ${escapeHtml(mind.unspokenPain)}</li>` : ''}
        ${mind.failedAttempts ? `<li><strong>Tentativas falhas:</strong> ${escapeHtml(mind.failedAttempts)}</li>` : ''}
        ${mind.goldenOutcome ? `<li><strong>Desejo dourado:</strong> ${escapeHtml(mind.goldenOutcome)}</li>` : ''}
        ${offer.reangulacaoSugerida ? `<li><strong>Ângulo:</strong> ${escapeHtml(offer.reangulacaoSugerida)}</li>` : ''}
      </ul>
      <ul>${funnelHtml}</ul>
    </section>

    <footer class="card-footer">
      <button class="copy-btn" data-copy="node minerador.js modelar ${id}">📋 Copiar comando modelar</button>
      <code>node minerador.js dossie ${id}</code>
    </footer>
  </article>
  `;
}

export function generatePanelHtml(offers = [], meta = {}) {
  const safeOffers = Array.isArray(offers) ? offers : [];
  const total = safeOffers.length;
  const live = safeOffers.filter(o => (o.dataSource === 'live')).length;
  const simulated = safeOffers.filter(o => (o.dataSource === 'mock' || o.dataSource === 'simulado')).length;
  const legacy = total - live - simulated;

  const cards = safeOffers.map(renderOfferCard).join('\n');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Minerador de Ofertas | Painel de Decisão</title>
<style>
  :root { --bg:#0f172a; --card:#1e293b; --muted:#94a3b8; --border:#334155; --text:#e2e8f0; }
  * { box-sizing:border-box; }
  body { margin:0; font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background:var(--bg); color:var(--text); }
  header.page { padding:24px; border-bottom:1px solid var(--border); }
  header.page h1 { margin:0 0 8px; font-size:22px; }
  header.page .meta { color:var(--muted); font-size:13px; }
  .filters { display:flex; flex-wrap:wrap; gap:8px; padding:12px 24px; border-bottom:1px solid var(--border); position:sticky; top:0; background:var(--bg); z-index:10; }
  .filters button { background:var(--card); color:var(--text); border:1px solid var(--border); border-radius:8px; padding:6px 10px; cursor:pointer; }
  .filters button.active { border-color:#38bdf8; color:#38bdf8; }
  main { padding:24px; display:grid; grid-template-columns:1fr; gap:16px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px; }
  .card-header { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; }
  .card-header h3 { margin:0 0 4px; font-size:18px; }
  .badges { display:flex; flex-wrap:wrap; gap:6px; }
  .badge { display:inline-block; padding:3px 8px; border-radius:999px; background:#334155; font-size:11px; font-weight:600; }
  .badge.small { padding:1px 6px; }
  .badge.live { background:#14532d; color:#bbf7d0; }
  .badge.simulated { background:#713f12; color:#fde68a; }
  .badge.legacy { background:#374151; color:#d1d5db; }
  .badge.verdict-go { background:#166534; color:#bbf7d0; }
  .badge.verdict-caution { background:#713f12; color:#fde68a; }
  .badge.verdict-discard { background:#7f1d1d; color:#fecaca; }
  .summary-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(120px,1fr)); gap:10px; margin:14px 0; }
  .summary-grid .label { display:block; color:var(--muted); font-size:11px; text-transform:uppercase; letter-spacing:.04em; }
  .summary-grid strong { font-size:14px; }
  .block { margin-top:14px; border-top:1px solid var(--border); padding-top:12px; }
  .block h4 { margin:0 0 8px; font-size:13px; color:#cbd5e1; }
  .block ul { margin:0 0 8px; padding-left:18px; }
  .block li { margin-bottom:4px; font-size:13px; }
  .muted { color:var(--muted); }
  .warn { color:#fbbf24; }
  .links { display:flex; gap:10px; flex-wrap:wrap; margin-top:8px; }
  a { color:#38bdf8; text-decoration:none; }
  a:hover { text-decoration:underline; }
  .creative { border:1px solid var(--border); border-radius:8px; padding:10px; margin-bottom:8px; background:#0f172a; }
  .creative-head { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:6px; }
  .creative-text { margin:0 0 8px; font-size:12px; color:#cbd5e1; white-space:pre-wrap; }
  .creative-links { display:flex; gap:10px; }
  .card-footer { margin-top:14px; display:flex; gap:10px; align-items:center; flex-wrap:wrap; }
  button { background:#0ea5e9; color:#fff; border:0; border-radius:8px; padding:8px 12px; cursor:pointer; font-weight:600; }
  code { background:#0f172a; border:1px solid var(--border); border-radius:6px; padding:4px 6px; font-size:12px; }
</style>
</head>
<body>
<header class="page">
  <h1>⛏️ Minerador de Ofertas | Painel de Decisão</h1>
  <div class="meta">
    ${total} ofertas · ${live} ao vivo · ${simulated} simuladas · ${legacy} legado ·
    última geração: ${escapeHtml(meta.generatedAt || new Date().toISOString())}
  </div>
</header>

<div class="filters">
  <button class="active" data-filter="all">Todas</button>
  <button data-filter="live">Ao vivo</button>
  <button data-filter="simulated">Simuladas</button>
  <button data-filter="legacy">Legado</button>
  <button data-filter="go">Só GO</button>
</div>

<main id="grid">
${cards}
</main>

<script>
  // Filtros simples, sem servidor
  const buttons = document.querySelectorAll('.filters button');
  const cards = document.querySelectorAll('.card');
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      buttons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const f = btn.dataset.filter;
      cards.forEach(c => {
        let show = true;
        if (f === 'live') show = c.dataset.origin === 'live';
        else if (f === 'simulated') show = c.dataset.origin === 'simulated';
        else if (f === 'legacy') show = c.dataset.origin === 'legacy';
        else if (f === 'go') show = c.dataset.verdict === 'go';
        c.style.display = show ? '' : 'none';
      });
    });
  });

  // Copiar comando
  document.querySelectorAll('.copy-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        const old = btn.textContent;
        btn.textContent = '✓ Copiado!';
        setTimeout(() => { btn.textContent = old; }, 1200);
      } catch (e) {}
    });
  });
</script>
</body>
</html>`;
}

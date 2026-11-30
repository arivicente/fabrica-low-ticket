/**
 * MINERADOR DE OFERTAS | REPORT GENERATOR
 * Relatório final autônomo (markdown + JSON). Humano só recebe resultados.
 */

function fmtMoney(m, c) { return m === null || m === undefined ? 'n/d' : `${c || ''} ${Number(m).toFixed(2)}`.trim(); }

export function buildRankingJson(ranked, meta = {}) {
  return {
    generatedAt: new Date().toISOString(),
    ...meta,
    total: ranked.length,
    goldenNuggets: ranked.filter(o => o.pepita?.goldenNugget).length,
    ranking: ranked.map((o, i) => ({
      rank: i + 1,
      id: o.id,
      domain: o.domain,
      targetUrl: o.targetUrl,
      market: o.market,
      language: o.language,
      pepitaTier: o.pepita?.pepitaTier,
      pepitaScore: o.pepita?.pepitaScore,
      goldenNugget: o.pepita?.goldenNugget ?? false,
      baseTier: o.qualification?.tier,
      baseScore: o.qualification?.score,
      escalaScore: o.escalaScore,
      linkVerified: o.linkVerified === true,
      ticket: o.metrics?.ticketEstimado || 'Desconhecido',
      ticketLocal: o.metrics?.ticketLocal ?? null,
      ticketCurrency: o.metrics?.ticketCurrency ?? null,
      totalAdsAtivos: o.metrics?.totalAdsAtivos ?? 0,
      diasAtivoMax: o.metrics?.diasAtivoMax ?? 0,
      novosAdsUltimos7Dias: o.metrics?.novosAdsUltimos7Dias ?? 0,
      checkoutPlatform: o.upsellIntelligence?.checkoutPlatform || o.lpInspection?.checkoutPlatform || 'n/d',
      economicsTier: o.economics?.tier ?? 'n/d',
      roas: o.economics?.roas ?? null,
      breakEvenConversion: o.economics?.breakEvenConversion ?? null,
      goalFeasibility: o.pepita?.goalEconomics?.feasibility ?? 'n/d',
      dailyAdBudgetToHitGoalLocal: o.pepita?.goalEconomics?.dailyAdBudgetToHitGoalLocal ?? null,
      conversionsPerDayNeeded: o.pepita?.goalEconomics?.conversionsPerDayNeeded ?? null,
      profitPerDayTarget: o.pepita?.goalEconomics?.profitPerDayTarget ?? null,
      components: o.pepita?.components ?? {},
      refinedGatesFailed: (o.pepita?.refinedGates || []).filter(g => !g.passed).map(g => g.id),
      clusterSize: o.cluster?.size ?? 1,
      mirrors: o.cluster?.mirrors ?? [],
      reasons: o.pepita?.reasons ?? o.qualification?.reasons ?? []
    }))
  };
}

export function renderMarkdownReport(ranked, meta = {}) {
  const goal = meta.goal || { targetNetPerDay: 1000, targetCurrency: 'BRL' };
  const json = buildRankingJson(ranked, meta);
  const lines = [];

  lines.push(`# Relatório de Garimpo — Pepitas de Ouro`);
  lines.push('');
  lines.push(`- Gerado em: ${json.generatedAt}`);
  lines.push(`- Modo de entrada: ${meta.mode || 'n/d'}`);
  lines.push(`- Ofertas avaliadas (após dedup): ${json.total}`);
  lines.push(`- 🥇 Pepitas de ouro: **${json.goldenNuggets}**`);
  lines.push(`- **Meta: lucro líquido ${goal.targetNetPerDay} ${goal.targetCurrency}/dia** com a oferta selecionada`);
  lines.push(`- Kit inicial de validação: 3 anúncios + página de vendas + checkout Stripe + PDF simples`);
  if (meta.kitsGenerated?.length) lines.push(`- Kits gerados: ${meta.kitsGenerated.length}`);
  lines.push('');
  lines.push(`> Honestidade: nada foi inventado. Números de tráfego/economia são **estimativas declaradas** a partir de longevidade + densidade de anúncios + moeda/faixa do mercado. Dado ausente aparece como "n/d" e NUNCA conta a favor.`);
  lines.push('');

  // ---------- ranking ----------
  lines.push(`## Ranking`);
  lines.push('');
  lines.push(`| # | Tier | Score | Oferta | Mercado | Ticket | Escala | Ads | Dias | Econ | ROAS | Break-even | Meta R$/dia | Link | Checkout |`);
  lines.push(`|---|------|-------|--------|---------|--------|--------|-----|------|------|------|------------|-------------|------|----------|`);
  for (const r of json.ranking) {
    const be = r.breakEvenConversion === null ? 'n/d' : (r.breakEvenConversion * 100).toFixed(2) + '%';
    lines.push(`| ${r.rank} | ${r.pepitaTier}${r.goldenNugget ? ' 🥇' : ''} | ${r.pepitaScore} | ${r.domain} | ${r.market} | ${r.ticket} | ${r.escalaScore} | ${r.totalAdsAtivos} | ${r.diasAtivoMax} | ${r.economicsTier} | ${r.roas ?? 'n/d'} | ${be} | ${r.goalFeasibility} | ${r.linkVerified ? '200' : 'X'} | ${r.checkoutPlatform} |`);
  }
  lines.push('');

  // ---------- golden nuggets ----------
  const golden = json.ranking.filter(r => r.goldenNugget);
  lines.push(`## 🥇 Pepitas de ouro`);
  lines.push('');
  if (golden.length === 0) {
    lines.push(`Nenhuma oferta passou em **todos** os gates refinados + escala + economia golden + meta plausível nesta rodada.`);
    lines.push(`Isso NÃO é falha do sistema: é o filtro recusando apostas sem dados. Ver "gates reprovados" abaixo e enviar mais ofertas.`);
  } else {
    for (const g of golden.slice(0, 10)) {
      lines.push(`### ${g.rank}. ${g.domain} — score ${g.pepitaScore} (${g.pepitaTier})`);
      lines.push(`- Ticket: ${g.ticket} | Escala: ${g.escalaScore} | Ads: ${g.totalAdsAtivos} | Dias: ${g.diasAtivoMax}`);
      lines.push(`- Economia: ${g.economicsTier} | ROAS ${g.roas ?? 'n/d'}x | break-even ${g.breakEvenConversion === null ? 'n/d' : (g.breakEvenConversion * 100).toFixed(2) + '%'}`);
      lines.push(`- Meta: ${g.goalFeasibility}${g.dailyAdBudgetToHitGoalLocal !== null ? ` | orçamento ~${g.dailyAdBudgetToHitGoalLocal}/dia` : ''}${g.conversionsPerDayNeeded !== null ? ` | ~${g.conversionsPerDayNeeded} vendas/dia` : ''}`);
      lines.push(`- URL: ${g.targetUrl}`);
      lines.push('');
    }
  }

  // ---------- detalhes/gates ----------
  lines.push(`## Detalhe por oferta (gates reprovados + motivos)`);
  lines.push('');
  for (const r of json.ranking) {
    lines.push(`### ${r.rank}. ${r.domain} — ${r.pepitaTier} ${r.pepitaScore}`);
    if (r.refinedGatesFailed.length) lines.push(`- Gates reprovados: ${r.refinedGatesFailed.join(', ')}`);
    for (const reason of (r.reasons || []).slice(0, 10)) lines.push(`- ${reason}`);
    lines.push('');
  }

  // ---------- kits ----------
  if (meta.kitsGenerated?.length) {
    lines.push(`## Kits de teste de validação gerados`);
    lines.push('');
    for (const k of meta.kitsGenerated) {
      lines.push(`### ${k.domain}`);
      lines.push(`- Pasta: \`${k.outputDir}\``);
      lines.push(`- 3 anúncios: \`ads/campaign_ready_creatives.json\``);
      lines.push(`- Página de vendas: \`public/index.html\``);
      lines.push(`- Checkout Stripe: ${k.validationTest?.checkout}`);
      lines.push(`- Entregável PDF: \`entregavel/${k.validationTest?.deliverablePdf ? k.validationTest.deliverablePdf.split(/[\\/]/).pop() : ''}\``);
      lines.push(`- Preço: ${k.validationTest?.price} ${k.validationTest?.currency} | Meta: R$${k.goal?.targetNetPerDay}/dia`);
      lines.push('');
    }
  }

  // ---------- autonomia ----------
  lines.push(`## Como rodar (autonomia)`);
  lines.push('');
  lines.push('```');
  lines.push('# entrada do usuário (1+ ofertas):');
  lines.push('node minerador.js reanalisar https://oferta1.com https://oferta2.com');
  lines.push('node minerador.js reanalisar --file=lista.txt');
  lines.push('# reanálise do cofre já pesquisado, com critérios refinados:');
  lines.push('node minerador.js reanalisar --vault');
  lines.push('# mineração autônoma + ciclo completo + kit + relatório:');
  lines.push('node minerador.js ciclo');
  lines.push('# gerar kit de validação para uma oferta específica:');
  lines.push('node minerador.js kit <OFFER_ID>');
  lines.push('```');
  lines.push('');

  return lines.join('\n');
}

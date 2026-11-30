import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });

import { MetaSpyEngine } from './scrapers/meta_spy.js';
import { ModelarPipeline } from './automations/modelar_pipeline.js';
import { OffersStore } from './database/store.js';
import { UpsellFinder } from './analytics/upsell_finder.js';
import { geoLabel } from './config/geo.js';
import { getMarket, marketForDomain } from './config/markets.js';
import { formatMoney } from './i18n/money.js';
import { URL } from 'url';
import { evaluateOffer, rankOffers } from './analytics/qualification.js';
import { rankOffersPepita, scorePepita, PEPITA_CRITERIA } from './analytics/pepita_scorer.js';
import { generatePanelHtml } from './analytics/panel_generator.js';
import { DATA_DIR, ensureDataDir } from './config/paths.js';
import { parseOfferInputs, ingestUrls } from './intake/offer_intake.js';
import { ValidationKit } from './automations/validation_kit.js';
import { runAutonomousCiclo } from './automations/autonomous_ciclo.js';
import { renderMarkdownReport, buildRankingJson } from './analytics/report_generator.js';

const [,, command, param] = process.argv;

function flagValue(name) {
  const prefix = `--${name}=`;
  const arg = process.argv.find(a => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : null;
}

const geoFlag = flagValue('geo');
const countryFlag = flagValue('country');

function originTag(offer) {
  const ds = offer.dataSource;
  if (ds === 'live') return '[AO VIVO]';
  if (ds === 'mock' || ds === 'simulado') return '[SIMULADO]';
  return '[LEGADO]';
}

async function main() {
  const spy = new MetaSpyEngine();
  const pipeline = new ModelarPipeline();
  const store = new OffersStore();

  switch (command) {
    case 'scan': {
      const simulate = process.argv.includes('--simulate');
      const alerts = process.argv.includes('--alerts');
      const noAlerts = process.argv.includes('--no-alerts');
      console.log(`\n🔍 Minerador de Ofertas investigando a Meta Ad Library em busca de funis escalando...`);
      const res = await spy.runSpyScan({ maxAds: 30, simulate, geo: geoFlag, country: countryFlag, alerts, noAlerts });
      console.log(`\n🎉 Varredura concluída com sucesso!`);
      console.log(`• Fonte dos dados: ${res.scanMeta.dataSource === 'live' ? 'Apify (real)' : 'base fixa (simulada)'}`);
      console.log(`• Mercado: ${res.scanMeta.country} | Moeda: ${res.scanMeta.currency}`);
      console.log(`• Ofertas consolidadas e online: ${res.ofertasConsolidadas}`);
      console.log(`• Ofertas em destaque com alerta de escala: ${res.topOffers.length}`);
      break;
    }

    case 'modelar': {
      if (!param) {
        console.error('❌ Por favor, informe o ID da oferta para modelar. Exemplo: node minerador.js modelar <OFFER_ID>');
        process.exit(1);
      }
      console.log(`⚙️ Pipeline acionado para prototipar a oferta: ${param}...`);
      const result = await pipeline.execute(param);
      console.log(`\n🎉 OFERTA PROTOTIPADA COM SUCESSO!`);
      console.log(`📁 Diretório da nova oferta: ${result.outputDir}`);
      console.log(`🌐 Landing page gerada: ${result.landingPageFile}`);
      console.log(`📦 Repositório Bitbucket: ${result.bitbucketRepo}`);
      console.log(`🎨 Criativos de teste prontos: ${result.adsReadyCount} criativos em /ads`);
      break;
    }

    case 'upsell': {
      if (!param) {
        console.error('❌ Por favor, informe a URL para auditar a esteira. Exemplo: node minerador.js upsell <URL>');
        process.exit(1);
      }
      console.log(`🔍 Investigando esteira oculta e subdomínios para: ${param}...`);
      const finder = new UpsellFinder();
      let domain = param;
      try { domain = new URL(param).hostname.replace('www.', ''); } catch {}
      const market = marketForDomain(param) || getMarket(countryFlag || 'US');
      const res = await finder.auditOfferFunnel(
        { domain, targetUrl: param, market: market.code, metrics: { ticketEstimado: formatMoney(market.upsellTicket, market.currency) } },
        market
      );
      console.log('\n======================================================');
      console.log('⛏️ MINERADOR DE OFERTAS | RELATÓRIO DE ESTEIRA OCULTA & UPSELL');
      console.log('======================================================');
      console.log(`🌐 Domínio: ${res.domain}`);
      console.log(`💵 Ticket Front-End: ${res.frontEndTicket}`);
      console.log(`💳 Plataforma Checkout: ${res.checkoutPlatform}`);
      console.log(`📦 Status da Esteira: ${res.funnelHealthTier}`);
      console.log(`🏷️ Order Bump: ${res.estimatedBumpTicket}`);
      console.log(`💰 Ticket Médio Projetado (AOV): ${res.projectedAOV}`);
      console.log(`💎 Valor Máximo do Funil (LTV): ${res.maxLTVEstimated}`);
      console.log(`🔗 Elementos de Funil Descobertos: ${res.discoveredFunnelElements.length}`);
      res.discoveredFunnelElements.forEach((el, i) => {
        console.log(`  [${i + 1}] ${el.title} (${el.source}) -> ${el.url}`);
      });
      console.log('======================================================\n');
      break;
    }

    case 'top10': {
      const top10 = store.getTop10Leaderboard();
      console.log('\n========================================================================================');
      console.log('🏆 MINERADOR DE OFERTAS | TOP 10 LEADERBOARD');
      console.log('========================================================================================');
      if (top10.length === 0) {
        console.log('Nenhuma oferta qualificada ainda. Execute: node minerador.js scan');
      } else {
        top10.forEach((o, i) => {
          const q = o.qualification;
          console.log(`\nRANK #${i + 1} ${originTag(o)} | [${q.tier}] ${o.maturity.stage} | Score: ${q.score}/100 (Escala ${o.escalaScore}/100)`);
          console.log(`🌐 Domínio: ${o.domain} | Ticket: ${o.metrics.ticketEstimado} (${o.metrics.ticketCategoria || 'Low-Ticket'})`);
          console.log(`⏱️ Longevidade: ${o.metrics.diasAtivoMax} dias | 📈 Ads Ativos: ${o.metrics.totalAdsAtivos}`);
          if (o.upsellIntelligence) {
            console.log(`🛒 Esteira Oculta: AOV Estimado: ${o.upsellIntelligence.projectedAOV} | LTV Máx: ${o.upsellIntelligence.maxLTVEstimated} (${o.upsellIntelligence.funnelHealthTier})`);
          }
          if (o.economics) {
            const be = o.economics.breakEvenConversion === null
              ? 'n/d'
              : `${(o.economics.breakEvenConversion * 100).toFixed(2)}%`;
            console.log(`💰 Economia: ${o.economics.verdict} | ROAS ${o.economics.roas}x | break-even ${be}`);
          }
          console.log(`🚦 Ad Spend Diário: ${o.trafficMetrics?.dailySpendEstimated || 'Sob Análise'}`);
          if (o.cluster && o.cluster.size > 1) {
            console.log(`🪞 Espelhos agrupados: ${o.cluster.size} domínios (${o.cluster.mirrors.slice(0, 3).join(', ')})`);
          }
          if (q.reasons.length > 0) {
            console.log(`📋 ${q.reasons.join(' | ')}`);
          }
          console.log(`🎯 Ação Recomendada: ${o.maturity.recommendedAction}`);
          console.log(`👉 Para testar e modelar: node minerador.js modelar ${o.id}`);
        });
      }
      console.log('\n========================================================================================\n');
      break;
    }

    case 'dossie': {
      if (!param) {
        console.error('❌ Por favor, informe o ID da oferta. Exemplo: node minerador.js dossie <OFFER_ID>');
        process.exit(1);
      }
      const raw = store.getOfferById(param);
      if (!raw) {
        console.error(`❌ Oferta com ID "${param}" não encontrada no cofre.`);
        process.exit(1);
      }
      const o = evaluateOffer(raw);
      const lp = raw.lpInspection || {};
      const econ = o.economics || {};
      const q = o.qualification;
      const origin = raw.dataSource === 'live' ? 'AO VIVO' : raw.dataSource === 'mock' ? 'SIMULADO' : 'LEGADO';

      console.log('\n======================================================');
      console.log(`⛏️ MINERADOR DE OFERTAS | DOSSIÊ COMPLETO | [${origin}]`);
      console.log('======================================================');
      console.log(`\n🎯 ID: ${o.id}`);
      console.log(`🌐 Domínio: ${o.domain}`);
      console.log(`🔗 Landing Page: ${o.targetUrl}`);
      console.log(`📌 Página(s): ${(o.pageNames || []).join(', ') || 'n/d'}`);
      console.log(`🌍 Mercado: ${o.market || 'n/d'} | Moeda: ${o.metrics?.ticketCurrency || 'n/d'} | Idioma: ${o.language || 'n/d'}`);

      console.log(`\n--- Pontuação & Qualificação ---`);
      console.log(`🔥 Escala Score: ${o.escalaScore}/100 (${o.status})`);
      console.log(`🏆 Tier: ${q.tier} | Score final: ${q.score}/100 | Gates aprovados: ${q.gatesPassed ? 'SIM' : 'NÃO'}`);
      console.log(`📈 Maturidade: ${o.maturity.stage} | ${o.maturity.recommendedAction}`);
      if (o.momentum !== null && o.momentum !== undefined) console.log(`⚡ Momento de ads (7d): ${(o.momentum * 100).toFixed(0)}%`);

      console.log(`\n--- Números da Oferta ---`);
      console.log(`💵 Ticket: ${o.metrics?.ticketEstimado || 'n/d'} (${o.metrics?.ticketCategoria || 'n/d'})`);
      console.log(`📊 Ads ativos: ${o.metrics?.totalAdsAtivos ?? 'n/d'} | Longevidade: ${o.metrics?.diasAtivoMax ?? 'n/d'} dias | Novos 7d: ${o.metrics?.novosAdsUltimos7Dias ?? 'n/d'}`);
      console.log(`🚦 Gasto estimado: ${o.trafficMetrics?.dailySpendEstimated || 'n/d'} | Visitas: ${o.trafficMetrics?.dailyVisitorsEstimated || 'n/d'}`);
      console.log(`🛒 AOV: ${o.upsellIntelligence?.projectedAOV || 'n/d'} | LTV: ${o.upsellIntelligence?.maxLTVEstimated || 'n/d'} | Checkout: ${o.upsellIntelligence?.checkoutPlatform || 'n/d'}`);

      console.log(`\n--- Economia (ROAS & Break-even) ---`);
      console.log(`💰 Veredito: ${econ.verdict || 'n/d'} | Tier: ${econ.tier || 'n/d'} | ROAS: ${econ.roas ?? 'n/d'}x`);
      console.log(`📉 Break-even: ${econ.breakEvenConversion !== undefined && econ.breakEvenConversion !== null ? (econ.breakEvenConversion * 100).toFixed(2) + '%' : 'n/d'} | Conversão assumida: ${econ.conversionAssumed !== undefined ? (econ.conversionAssumed * 100).toFixed(2) + '%' : 'n/d'}`);
      console.log(`📊 CPC: ${econ.cpc ?? 'n/d'} | AOV usado: ${econ.aov ?? 'n/d'} | Receita/dia: ${econ.revenuePerDay ?? 'n/d'}`);
      if (econ.scenarios) {
        console.log(`📊 Cenários ROAS: pessimista=${econ.scenarios.pessimistic?.roas ?? 'n/d'}x base=${econ.scenarios.base?.roas ?? 'n/d'}x otimista=${econ.scenarios.optimistic?.roas ?? 'n/d'}x`);
      }

      console.log(`\n--- Raio-X da Landing Page (inspeção real) ---`);
      console.log(`✅ HTTP/link: ${raw.linkVerified === true ? 'ONLINE 200' : raw.linkVerified === false ? 'OFFLINE' : 'não verificado (simulado)'}`);
      console.log(`📝 H1: ${lp.h1 || '(não detectado)'}`);
      if (lp.title) console.log(`🏷️ Title: ${lp.title}`);
      console.log(`💲 Preço na página: ${lp.priceOnPage || 'não detectado'}`);
      console.log(`💳 Checkout detectado: ${lp.checkoutPlatform || 'n/d'}`);
      console.log(`🎬 VSL/Vídeo: ${lp.hasVslOrVideo ? 'sim' : 'não'} | Garantia: ${lp.hasGuarantee ? 'sim' : 'não'} | Físico: ${lp.isPhysicalProductSignal ? '⚠️ sim' : 'não'}`);
      console.log(`🧭 Tipo inferido: ${raw.offerType || 'n/d'}${raw.offerTypeConfidence !== undefined ? ' (' + raw.offerTypeConfidence + '% confiança)' : ''}`);

      console.log(`\n--- Top Criativos (Meta Ad Library) ---`);
      const creatives = (raw.topCreatives || []).slice(0, 5);
      if (creatives.length === 0) {
        console.log('Sem criativos preservados ainda. Rode scan com versão atual.');
      } else {
        creatives.forEach((c, i) => {
          console.log(`\n[${i + 1}] (${c.mediaType || 'AD'}) ${c.headline || '(sem headline)'} | ${c.diasAtivo ?? 0} dias`);
          console.log(`    ${(c.adText || '').replace(/\n/g, ' ').slice(0, 240)}`);
          if (c.adLibraryLink) console.log(`    🔗 ${c.adLibraryLink}`);
          if (c.videoUrl) console.log(`    🎬 ${c.videoUrl}`);
        });
      }

      console.log(`\n--- Mente do Cliente (YouTube Mind-Reader) ---`);
      const mind = raw.mindReaderData || {};
      if (mind.unspokenPain) console.log(`😰 Dor oculta: ${mind.unspokenPain}`);
      if (mind.failedAttempts) console.log(`🚫 Tentativas falhas: ${mind.failedAttempts}`);
      if (mind.goldenOutcome) console.log(`✨ Desejo dourado: ${mind.goldenOutcome}`);
      if (mind.eliteHooks?.length) {
        console.log(`🪝 Hooks de elite:`);
        mind.eliteHooks.slice(0, 3).forEach(h => console.log(`   - ${h}`));
      }
      if (raw.reangulacaoSugerida) console.log(`💡 Ângulo Oceano Azul: ${raw.reangulacaoSugerida}`);

      console.log(`\n--- Esteira & Upsell ---`);
      console.log(`Status da esteira: ${o.upsellIntelligence?.funnelHealthTier || 'n/d'}`);
      const funnelElements = o.upsellIntelligence?.discoveredFunnelElements || [];
      if (funnelElements.length === 0) console.log('Nenhum elemento de funil adicional detectado.');
      else funnelElements.slice(0, 8).forEach(el => console.log(`  [${el.type}] ${el.name || el.url || ''}`));

      console.log(`\n--- Motivos / Checklist ---`);
      q.reasons.slice(0, 12).forEach(r => console.log(`  - ${r}`));
      console.log(`\n🎯 Próximo passo: node minerador.js modelar ${o.id}`);
      console.log('======================================================\n');
      break;
    }

    case 'painel': {
      const vaultOffers = store.getTopScalingOffers(0); // minScore 0 = todas
      // Sempre tenta reavaliar com a versão atual para o painel limpo
      const ranked = rankOffers(vaultOffers, Math.max(50, vaultOffers.length));
      const html = generatePanelHtml(ranked, { generatedAt: new Date().toISOString() });
      ensureDataDir();
      const outFile = path.join(DATA_DIR, 'painel.html');
      fs.writeFileSync(outFile, html, 'utf8');
      console.log(`\n✅ Painel gerado: ${outFile}`);
      console.log(`📊 Ofertas: ${ranked.length}`);
      console.log(`👉 Abra no navegador (arquivo local).`);
      break;
    }

    case 'decidir': {
      if (!param) {
        console.error('❌ Uso: node minerador.js decidir <OFFER_ID> <aprovada|descartada>');
        process.exit(1);
      }
      const decision = process.argv[4];
      if (!['aprovada', 'descartada'].includes(decision)) {
        console.error('❌ Decisão inválida. Use "aprovada" ou "descartada". Exemplo: node minerador.js decidir <OFFER_ID> aprovada');
        process.exit(1);
      }
      const vault = store.load();
      const offer = vault.offers[param];
      if (!offer) {
        console.error(`❌ Oferta com ID "${param}" não encontrada.`);
        process.exit(1);
      }
      offer.decision = decision;
      offer.decidedAt = new Date().toISOString();
      store.save(vault);
      console.log(`\n✅ Oferta ${param} (${offer.domain}) marcada como ${decision}.`);
      console.log(`📝 Salvo em ${DATA_DIR}\\offers_vault.json`);
      break;
    }

    case 'reanalisar':
    case 'reanalyze':
    case 'add': {
      // ---- reanálise refinada + ranking de pepitas ----
      // fontes: URLs avulsas | lista separada | --file=lista.txt|json | --vault (cofre já pesquisado)
      const rawArgs = process.argv.slice(3);
      const flags = rawArgs.filter(a => a.startsWith('--'));
      const positional = rawArgs.filter(a => !a.startsWith('--'));
      const hasFlag = (name) => flags.some(f => f === `--${name}` || f.startsWith(`--${name}=`));
      const flagVal = (name) => { const f = flags.find(f => f.startsWith(`--${name}=`)); return f ? f.slice(name.length + 3) : null; };

      const goal = {
        targetNetPerDay: Number(flagVal('meta') || flagVal('target') || process.env.TARGET_NET_PER_DAY || 1000),
        targetCurrency: flagVal('currency') || process.env.TARGET_CURRENCY || 'BRL'
      };
      const market = flagVal('market') || flagVal('country') || countryFlag || undefined;
      const limit = Number(flagVal('limit') || 50);

      let offersToRank = [];
      let mode = 'user-input';

      const fileFlag = flagVal('file');
      const inputs = [...positional];
      if (fileFlag) inputs.push(fileFlag);

      if (inputs.length > 0) {
        // entrada do usuário: URLs avulsas, lista, ou arquivo
        const urls = parseOfferInputs(inputs);
        console.log(`\n📥 Entrada recebida: ${urls.length} oferta(s).`);
        const ingested = await ingestUrls(urls, {
          market,
          scanAds: !hasFlag('no-ads'), similarweb: !hasFlag('no-similarweb'),
          trends: !hasFlag('no-trends'),
          mindReader: !hasFlag('no-mindreader'),
          dataSource: 'user-input'
        });
        // persiste no cofre (merge com histórico existente)
        store.upsertOffers(ingested);
        // reanalisa também contra o que já estava no cofre com a mesma URL
        const vault = store.load().offers || {};
        offersToRank = ingested.map(o => vault[o.id] || o);
        mode = 'user-input';
      } else {
        // sem URLs: reanalisa o cofre já pesquisado com critérios refinados (offline)
        const vaultOffers = Object.values(store.load().offers || {});
        offersToRank = vaultOffers;
        mode = 'vault';
        console.log(`\n🔁 Reanalisando cofre: ${vaultOffers.length} oferta(s) já pesquisadas.`);
      }

      // sempre inclui tudo pedido; --vault soma o cofre inteiro
      if (hasFlag('vault') && mode === 'user-input') {
        const vaultOffers = Object.values(store.load().offers || {});
        const byId = new Map(offersToRank.map(o => [o.id, o]));
        for (const o of vaultOffers) if (!byId.has(o.id)) byId.set(o.id, o);
        offersToRank = [...byId.values()];
        mode = 'user-input+vault';
      }

      const ranked = rankOffersPepita(offersToRank, limit, { goal });

      // kit automático para a pepita #1 (a menos que --no-kit)
      const kitsGenerated = [];
      if (!hasFlag('no-kit') && ranked.length > 0) {
        const top = ranked[0];
        if (top.pepita?.goldenNugget || hasFlag('kit-any')) {
          try {
            const kit = new ValidationKit({ goal });
            const manifest = await kit.build(top, { lang: flagVal('lang') || undefined, price: flagVal('price') ? Number(flagVal('price')) : undefined });
            kitsGenerated.push(manifest);
          } catch (e) { console.warn(`⚠️ kit falhou: ${e.message}`); }
        }
      }

      // relatório autônomo
      ensureDataDir();
      const reportsDir = path.join(DATA_DIR, 'reports');
      fs.mkdirSync(reportsDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const meta = { mode, goal, kitsGenerated, source: 'reanalisar' };
      const md = renderMarkdownReport(ranked, meta);
      const json = buildRankingJson(ranked, meta);
      const mdPath = path.join(reportsDir, `relatorio_${stamp}.md`);
      const jsonPath = path.join(reportsDir, `ranking_${stamp}.json`);
      fs.writeFileSync(mdPath, md, 'utf8');
      fs.writeFileSync(jsonPath, JSON.stringify(json, null, 2), 'utf8');

      // saída no terminal
      console.log('\n========================================================================================');
      console.log('⛏️ MINERADOR DE OFERTAS | RANKING REFINADO DE PEPITAS');
      console.log(`Meta: lucro líquido ${goal.targetNetPerDay} ${goal.targetCurrency}/dia | gates refinados + escala + economia + meta`);
      console.log('========================================================================================');
      if (ranked.length === 0) {
        console.log('Nenhuma oferta para ranquear.');
      } else {
        ranked.forEach((o, i) => {
          const p = o.pepita;
          console.log(`\nRANK #${i + 1} ${p.goldenNugget ? '🥇' : '  '} [${p.pepitaTier}] PepitaScore ${p.pepitaScore}/100 (base ${o.qualification?.score} | escala ${o.escalaScore})`);
          console.log(`🌐 ${o.domain} | ${o.targetUrl}`);
          console.log(`💵 ${o.metrics?.ticketEstimado || 'Desconhecido'} | Ads ${o.metrics?.totalAdsAtivos ?? 0} | ${o.metrics?.diasAtivoMax ?? 0}d | checkout ${o.upsellIntelligence?.checkoutPlatform || o.lpInspection?.checkoutPlatform || 'n/d'} | link ${o.linkVerified === true ? '200' : 'X'}`);
          if (o.economics) console.log(`💰 Econ ${o.economics.tier} ROAS ${o.economics.roas}x break-even ${o.economics.breakEvenConversion === null ? 'n/d' : (o.economics.breakEvenConversion * 100).toFixed(2) + '%'}`);
          const g = p.goalEconomics;
          console.log(`🎯 Meta R$${goal.targetNetPerDay}/dia: ${g.feasibility}${g.dailyAdBudgetToHitGoalLocal !== null ? ` | ~${g.dailyAdBudgetToHitGoalLocal}/dia tráfego` : ''}${g.conversionsPerDayNeeded !== null ? ` | ~${g.conversionsPerDayNeeded} vendas/dia` : ''}`);
          const failed = (p.refinedGates || []).filter(x => !x.passed).map(x => x.id);
          if (failed.length) console.log(`🚦 Gates reprovados: ${failed.join(', ')}`);
          console.log(`🆔 id=${o.id} | kit: node minerador.js kit ${o.id}`);
        });
        const goldenCount = ranked.filter(o => o.pepita?.goldenNugget).length;
        console.log(`\n🥇 Pepitas de ouro: ${goldenCount}/${ranked.length}`);
        if (kitsGenerated.length) console.log(`📦 Kit de validação gerado: ${kitsGenerated[0].outputDir}`);
      }
      console.log(`\n📄 Relatório markdown: ${mdPath}`);
      console.log(`📊 Ranking JSON: ${jsonPath}`);
      console.log('========================================================================================\n');
      break;
    }

    case 'kit': {
      if (!param) { console.error('❌ Uso: node minerador.js kit <OFFER_ID> [--price=N] [--lang=pt|en]'); process.exit(1); }
      const raw = store.getOfferById(param);
      if (!raw) { console.error(`❌ Oferta "${param}" não encontrada no cofre.`); process.exit(1); }
      const scored = scorePepita(raw, {});
      const kit = new ValidationKit({ goal: { targetNetPerDay: Number(flagValue('meta') || 1000), targetCurrency: 'BRL' } });
      const price = flagValue('price') ? Number(flagValue('price')) : undefined;
      const manifest = await kit.build(scored, { lang: flagValue('lang') || undefined, price });
      console.log(`\n📦 KIT DE TESTE DE VALIDAÇÃO GERADO`);
      console.log(`📁 ${manifest.outputDir}`);
      console.log(`📣 3 anúncios: ${path.join(manifest.outputDir, 'ads', 'campaign_ready_creatives.json')}`);
      console.log(`🌐 Página de vendas: ${manifest.validationTest.salesPage}`);
      console.log(`💳 Checkout Stripe: ${manifest.validationTest.checkout}`);
      console.log(`📄 Entregável PDF: ${manifest.validationTest.deliverablePdf}`);
      console.log(`💵 Preço: ${manifest.validationTest.price} ${manifest.validationTest.currency}`);
      console.log(`🎯 Meta R$${manifest.goal.targetNetPerDay}/dia: ${manifest.goalEconomics.feasibility}`);
      break;
    }

    case 'ciclo': {
      // ciclo autônomo completo para agendamento periódico
      const result = await runAutonomousCiclo(spy, {
        simulate: process.argv.includes('--simulate'),
        noScan: process.argv.includes('--no-scan'),
        noKit: process.argv.includes('--no-kit'),
        kitAny: process.argv.includes('--kit-any'),
        kitTop: Number(flagValue('kit-top') || 1),
        maxAds: Number(flagValue('max-ads') || 30),
        targetNetPerDay: Number(flagValue('meta') || process.env.TARGET_NET_PER_DAY || 1000),
        targetCurrency: flagValue('currency') || 'BRL',
        geo: geoFlag,
        country: countryFlag,
        alerts: process.argv.includes('--alerts'),
        lang: flagValue('lang') || undefined
      });
      console.log('\n======================================================');
      console.log('⛏️ CICLO AUTÔNOMO CONCLUÍDO');
      console.log('======================================================');
      console.log(JSON.stringify(result, null, 2));
      break;
    }

    case 'status':
    default: {
      const top = store.getTopScalingOffers(50);
      console.log('\n======================================================');
      console.log('⛏️ MINERADOR DE OFERTAS | COFRE DE OFERTAS EM ESCALA');
      console.log('======================================================');
      if (top.length === 0) {
        console.log('Nenhuma oferta catalogada ainda. Execute: node minerador.js scan');
      } else {
        top.forEach((o, i) => {
          console.log(`\n[Oferta #${i + 1}] ${originTag(o)} ID: ${o.id} | Escala Score: ${o.escalaScore}/100 | ${o.status}`);
          console.log(`🌐 Domínio: ${o.domain}`);
          console.log(`⏱️ Longevidade: ${o.metrics.diasAtivoMax} dias | 📈 Ads Ativos: ${o.metrics.totalAdsAtivos}`);
          console.log(`💵 Ticket: ${o.metrics.ticketEstimado} (${o.metrics.ticketCategoria || 'Low-Ticket'})`);
          if (o.upsellIntelligence) {
            console.log(`🛒 Esteira Oculta: AOV: ${o.upsellIntelligence.projectedAOV} | LTV Máx: ${o.upsellIntelligence.maxLTVEstimated} [${o.upsellIntelligence.checkoutPlatform || 'Checkout'}]`);
          }
          if (o.economics) {
            console.log(`💰 Economia: ${o.economics.verdict} (ROAS ${o.economics.roas}x)`);
          }
          if (o.trafficMetrics) {
            console.log(`🚦 Tráfego Direct Response: ${o.trafficMetrics.dailyVisitorsEstimated} | Ad Spend: ${o.trafficMetrics.dailySpendEstimated}`);
            console.log(`🏆 Escala: ${o.trafficMetrics.scaleTier} (Confiança: ${o.trafficMetrics.directResponseConfidence})`);
          }
          if (o.googleTrends) {
            console.log(`📊 Google Trends (${geoLabel(o.googleTrends.geo)}): ${o.googleTrends.trendsScore ?? 'UNKNOWN'}/100 [${o.googleTrends.trendDirection ?? 'UNKNOWN'}] verified=${o.googleTrends.verified === true}`);
            console.log(`🚀 Termos em Ascensão: ${o.googleTrends.risingQueries?.slice(0, 2).join(' | ')}`);
            console.log(`💡 Ângulo Sugerido: ${o.reangulacaoSugerida}`);
          }
          console.log(`🪝 Hook: "${o.winningAd.hookPreview}"`);
          console.log(`👉 Disparar modelagem: node minerador.js modelar ${o.id}`);
        });
      }
      console.log('\n======================================================\n');
      break;
    }
  }
}

main().catch(err => {
  console.error('❌ Falha no Minerador de Ofertas:', err);
});

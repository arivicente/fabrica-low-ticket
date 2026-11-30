import fs from 'fs';
import path from 'path';
import { OffersStore } from '../database/store.js';
import { rankOffersPepita } from '../analytics/pepita_scorer.js';
import { ValidationKit } from './validation_kit.js';
import { renderMarkdownReport, buildRankingJson } from '../analytics/report_generator.js';
import { DATA_DIR, ensureDataDir } from '../config/paths.js';

/**
 * MINERADOR DE OFERTAS | CICLO AUTÔNOMO
 *
 * Passo único para agendamento periódico (cron/automation). Zero intervenção humana:
 *   1. varre (scan) a Meta Ad Library OU reaproveita o cofre;
 *   2. reanalisa TUDO com critérios refinados + meta R$1.000 líq./dia;
 *   3. ranqueia pepitas;
 *   4. gera kit(s) de validação para o(s) melhor(es);
 *   5. escreve relatório (markdown + json) no cofre;
 *   6. (opcional) envia resumo no WhatsApp — desligado por padrão.
 */

export async function runAutonomousCiclo(spy, options = {}) {
  const store = new OffersStore();
  const goal = options.goal || { targetNetPerDay: Number(options.targetNetPerDay) || 1000, targetCurrency: options.targetCurrency || 'BRL' };
  const mode = options.noScan ? 'vault' : 'scan';
  let scanNote = null;

  // 1. varredura
  if (!options.noScan) {
    try {
      await spy.runSpyScan({
        maxAds: options.maxAds || 30,
        simulate: Boolean(options.simulate),
        geo: options.geo || null,
        country: options.country || null,
        alerts: false,
        noAlerts: true // ciclo autônomo: relatório único, sem spam
      });
    } catch (e) {
      scanNote = `Scan indisponível (${e.message}); usando cofre existente.`;
      console.warn(`⚠️ ${scanNote}`);
    }
  }

  // 2-3. reanálise + ranking refinado sobre o cofre inteiro
  const vaultOffers = Object.values(store.load().offers || {});
  const ranked = rankOffersPepita(vaultOffers, options.limit || 50, { goal });

  // 4. kits
  const kitsGenerated = [];
  if (!options.noKit && ranked.length > 0) {
    const kit = new ValidationKit({ goal });
    const kitTop = Math.max(1, Number(options.kitTop) || 1);
    const candidates = ranked.filter(o => o.pepita?.goldenNugget);
    const chosen = (candidates.length ? candidates : (options.kitAny ? ranked : [])).slice(0, kitTop);
    for (const offer of chosen) {
      try {
        const manifest = await kit.build(offer, { lang: options.lang, price: options.price });
        kitsGenerated.push(manifest);
      } catch (e) {
        console.warn(`⚠️ kit falhou para ${offer.domain}: ${e.message}`);
      }
    }
  }

  // 5. relatório
  ensureDataDir();
  const reportsDir = path.join(DATA_DIR, 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const meta = { mode, goal, kitsGenerated, scanNote, source: 'ciclo-autonomo', offersInVault: vaultOffers.length };
  const md = renderMarkdownReport(ranked, meta);
  const json = buildRankingJson(ranked, meta);
  const mdPath = path.join(reportsDir, `relatorio_${stamp}.md`);
  const jsonPath = path.join(reportsDir, `ranking_${stamp}.json`);
  fs.writeFileSync(mdPath, md, 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify(json, null, 2), 'utf8');

  // 6. WhatsApp (opcional)
  let alertsSent = false;
  if (options.alerts && spy?.whatsapp && ranked[0]) {
    try { await spy.whatsapp.sendAlert(ranked[0]); alertsSent = true; } catch { /* honesto: segue sem alerta */ }
  }

  return {
    ok: true,
    mode,
    offersInVault: vaultOffers.length,
    ranked: ranked.length,
    goldenNuggets: ranked.filter(o => o.pepita?.goldenNugget).length,
    kitsGenerated: kitsGenerated.length,
    reportMarkdown: mdPath,
    reportJson: jsonPath,
    scanNote,
    alertsSent,
    top: ranked.slice(0, 5).map(o => ({ domain: o.domain, tier: o.pepita?.pepitaTier, score: o.pepita?.pepitaScore, golden: o.pepita?.goldenNugget }))
  };
}

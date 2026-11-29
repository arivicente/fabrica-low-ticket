import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MaturityTracker } from '../analytics/maturity_tracker.js';
import { VAULT_FILE, ensureDataDir } from '../config/paths.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = VAULT_FILE;
// Caminho antigo (dados moravam dentro do motor). Usado apenas para migração automática.
const LEGACY_DATA_FILE = path.join(__dirname, '..', 'data', 'offers_vault.json');

export class OffersStore {
  constructor() {
    this.ensureFile();
    this.tracker = new MaturityTracker();
  }

  ensureFile() {
    ensureDataDir();

    if (!fs.existsSync(DATA_FILE) && fs.existsSync(LEGACY_DATA_FILE)) {
      fs.copyFileSync(LEGACY_DATA_FILE, DATA_FILE);
      console.log(`📦 Cofre migrado para fora do repositório: ${DATA_FILE}`);
    }

    if (!fs.existsSync(DATA_FILE)) {
      const initial = {
        lastScanAt: null,
        totalOffersTracked: 0,
        offers: {}
      };
      fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
    }
  }

  load() {
    this.ensureFile();
    try {
      const content = fs.readFileSync(DATA_FILE, 'utf8');
      return JSON.parse(content);
    } catch {
      return { lastScanAt: null, totalOffersTracked: 0, offers: {} };
    }
  }

  save(data) {
    // Escrita atômica: evita cofre corrompido se o processo morrer no meio
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  }

  /**
   * Atualiza o vault com as ofertas analisadas e registra o histórico temporal de ads ativos
   */
  upsertOffers(analyzedOffers) {
    const vault = this.load();
    const today = new Date().toISOString().split('T')[0];
    const nowIso = new Date().toISOString();

    vault.lastScanAt = nowIso;

    for (const offer of analyzedOffers) {
      if (!vault.offers[offer.id]) {
        // Nova oferta descoberta
        vault.offers[offer.id] = {
          ...offer,
          firstSeenAt: nowIso,
          history: [
            {
              date: today,
              totalAdsAtivos: offer.metrics.totalAdsAtivos,
              escalaScore: offer.escalaScore
            }
          ]
        };
      } else {
        // Oferta já existente: atualiza dados e appenda histórico diário
        const existing = vault.offers[offer.id];
        existing.escalaScore = offer.escalaScore;
        existing.status = offer.status;
        existing.metrics = offer.metrics;
        existing.winningAd = offer.winningAd;
        existing.lastUpdated = nowIso;
        if (offer.trafficMetrics) existing.trafficMetrics = offer.trafficMetrics;
        if (offer.googleTrends) existing.googleTrends = offer.googleTrends;
        if (offer.reangulacaoSugerida) existing.reangulacaoSugerida = offer.reangulacaoSugerida;
        if (offer.mindReaderData) existing.mindReaderData = offer.mindReaderData;
        if (offer.upsellIntelligence) existing.upsellIntelligence = offer.upsellIntelligence;

        // Adiciona ponto histórico se for novo dia
        const hasTodayEntry = existing.history.some(h => h.date === today);
        if (!hasTodayEntry) {
          existing.history.push({
            date: today,
            totalAdsAtivos: offer.metrics.totalAdsAtivos,
            escalaScore: offer.escalaScore
          });
        }
      }
    }

    vault.totalOffersTracked = Object.keys(vault.offers).length;
    this.save(vault);
    return vault;
  }

  getOfferById(id) {
    const vault = this.load();
    return vault.offers[id] || null;
  }

  getTopScalingOffers(minScore = 70) {
    const vault = this.load();
    return Object.values(vault.offers)
      .filter(o => o.escalaScore >= minScore)
      .sort((a, b) => b.escalaScore - a.escalaScore);
  }

  getTop10Leaderboard() {
    const vault = this.load();
    const offers = Object.values(vault.offers);
    return this.tracker.buildTop10Leaderboard(offers);
  }
}

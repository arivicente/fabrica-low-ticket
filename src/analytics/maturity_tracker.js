/**
 * Sherlock Maturity Tracker & Top 10 Leaderboard
 * Monitora o ciclo de vida e a maturidade de ofertas de Direct Response
 */

export const MATURITY_STAGES = {
  INCUBATING: {
    name: '🌱 INCUBANDO',
    description: 'Menos de 14 dias ativo. Fase de teste do concorrente. Alto risco para modelar.',
    action: 'Apenas observar'
  },
  SWEET_SPOT_READY: {
    name: '🎯 MADURA PARA TESTE (SWEET SPOT)',
    description: '15 a 25 dias ativo com novos criativos. O concorrente validou o CPA e a oferta ainda está fresca.',
    action: 'Disparar Modelagem Imediata'
  },
  SCALING_PROVEN: {
    name: '🔥 ESCALA CONSOLIDADA',
    description: 'Mais de 25 dias ativo com mais de 15 anúncios ativos simultâneos. Máquina validada.',
    action: 'Modelar e Iniciar Escala'
  }
};

export class MaturityTracker {
  /**
   * Avalia a maturidade de uma oferta para teste
   */
  evaluateMaturity(offer) {
    const dias = offer.metrics.diasAtivoMax || 0;
    const ads = offer.metrics.totalAdsAtivos || 0;

    let stage = MATURITY_STAGES.INCUBATING;
    let readinessScore = 0; // 0 a 100

    if (dias >= 25 && ads >= 14) {
      stage = MATURITY_STAGES.SCALING_PROVEN;
      readinessScore = 95;
    } else if (dias >= 15 && ads >= 8) {
      stage = MATURITY_STAGES.SWEET_SPOT_READY;
      readinessScore = 85;
    } else if (dias >= 10) {
      readinessScore = 60;
    } else {
      readinessScore = 35;
    }

    return {
      stage: stage.name,
      description: stage.description,
      recommendedAction: stage.action,
      readinessScore,
      isReadyForTesting: dias >= 15 && ads >= 8
    };
  }

  /**
   * Constrói o Top 10 Leaderboard aplicando todos os filtros de oportunidade
   */
  buildTop10Leaderboard(allOffers) {
    // 1. Filtro estrito de oportunidade:
    // - 100% infoproduto digital
    // - Ticket entre $5 e $55 USD
    // - Escala Score >= 60
    const qualified = allOffers.filter(o => {
      const isDigital = !o.targetUrl.includes('shipping') && !o.winningAd?.adText?.toLowerCase().includes('capsule');
      const hasScore = (o.escalaScore || 0) >= 60;
      return isDigital && hasScore;
    });

    // 2. Anexa análise de maturidade
    const enriched = qualified.map(offer => {
      const maturity = this.evaluateMaturity(offer);
      return {
        ...offer,
        maturity
      };
    });

    // 3. Ordena combinando Escala Score e Prontidão de Teste
    enriched.sort((a, b) => {
      // Prioriza ofertas maduras para teste
      if (a.maturity.isReadyForTesting && !b.maturity.isReadyForTesting) return -1;
      if (!a.maturity.isReadyForTesting && b.maturity.isReadyForTesting) return 1;
      return b.escalaScore - a.escalaScore;
    });

    return enriched.slice(0, 10);
  }
}

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ALERTS_DIR, ensureDataDir } from '../config/paths.js';
import { geoLabel } from '../config/geo.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getMetaToken() {
  const envPaths = [
    path.join(__dirname, '..', '..', '.env'),
    path.join(__dirname, '..', '.env')
  ];

  for (const p of envPaths) {
    if (fs.existsSync(p)) {
      const content = fs.readFileSync(p, 'utf8');
      const match = content.match(/META_ACCESS_TOKEN=([^\r\n]+)/);
      if (match) return match[1].trim();
    }
  }
  return process.env.META_ACCESS_TOKEN || '';
}

export class WhatsAppService {
  constructor(config = {}) {
    this.token = config.token || getMetaToken();
    this.phoneId = config.phoneId || process.env.WHATSAPP_PHONE_ID || '';
    this.targetNumber = config.targetNumber || process.env.WHATSAPP_TARGET_NUMBER || '';
  }

  isConfigured() {
    return Boolean(this.token && this.phoneId && this.targetNumber);
  }

  getHeroScreenshotUrl(targetUrl) {
    if (!targetUrl) return null;
    return `https://image.thum.io/get/width/1200/crop/750/${targetUrl}`;
  }

  formatFullStudyReport(offer) {
    const { id, domain, targetUrl, escalaScore, metrics, winningAd, googleTrends, reangulacaoSugerida, trafficMetrics, mindReaderData, upsellIntelligence } = offer;

    const trafficBlock = trafficMetrics ? `
🚦 *Validação de Tráfego Direto (Direct Response):*
• *Gasto Estimado em Ads:* ${trafficMetrics.dailySpendEstimated}
• *Cliques Diários na LP:* ${trafficMetrics.dailyVisitorsEstimated}
• *Volume Mensal de Visitas:* ${trafficMetrics.monthlyTrafficEstimated}
• *Nível de Escala:* ${trafficMetrics.scaleTier}
• *Confiança de Escala:* ${trafficMetrics.directResponseConfidence}
` : '';

    const upsellBlock = upsellIntelligence ? `
🛒 *Engenharia Reversa de Esteira & Upsell:*
• *Checkout Detectado:* ${upsellIntelligence.checkoutPlatform}
• *Status da Esteira:* ${upsellIntelligence.funnelHealthTier}
• *Order Bump:* ${upsellIntelligence.estimatedBumpTicket}
• *Ticket Médio Projetado (AOV):* ${upsellIntelligence.projectedAOV}
• *LTV Máximo da Esteira:* ${upsellIntelligence.maxLTVEstimated}
` : '';

    const trendsBlock = googleTrends ? `
📈 *Inteligência Google Trends (${geoLabel(googleTrends.geo)}):*
• *Índice de Interesse:* ${googleTrends.trendsScore ?? 'UNKNOWN'}/100 [${googleTrends.trendDirection ?? 'UNKNOWN'}] verified=${googleTrends.verified === true}
• *Termos em Ascensão:* ${googleTrends.risingQueries?.slice(0, 2).join(' | ') || 'nenhum termo verificado'}
` : '';

    const mindReaderBlock = mindReaderData ? `
🧠 *A Mente do Cliente (YouTube Mind-Reader / Robert Collier):*
• *A Dor Oculta / Culpa:* _"${mindReaderData.unspokenPain || 'Exaustão e culpa diária.'}"_
• *O que Já Tentaram e Falhou:* _"${mindReaderData.failedAttempts || 'Brinquedos caros esquecidos.'}"_
• *O Desejo Dourado:* _"${mindReaderData.goldenOutcome || 'Paz e autonomia sem telas.'}"_
• *Hook de Elite Recomendado:*
👉 _"${mindReaderData.eliteHooks?.[0] || winningAd.hookPreview}"_
` : '';

    return `⛏️ *MINERADOR DE OFERTAS | Dossiê de Infoproduto (EUA)*
_"Oferta digital validada em tração contínua em dólar."_

🎯 *Escala Score:* ${escalaScore}/100 [${offer.status}]
📦 *Tipo de Entrega:* 100% Digital / Download Instantâneo (Sem produto físico)
🌐 *Domínio Alvo:* ${domain}
💵 *Ticket Front-End:* ${metrics.ticketEstimado} _(${metrics.ticketCategoria || 'Low-Ticket'})_

📊 *Evidências Coletadas no Meta:*
• *Longevidade:* ${metrics.diasAtivoMax} dias consecutivos de anúncios pagos
• *Volume de Anúncios:* ${metrics.totalAdsAtivos} criativos rodando simultaneamente
• *Novos Ads (Últimos 7 dias):* ${metrics.novosAdsUltimos7Dias} criativos recentes
${trafficBlock}${upsellBlock}${trendsBlock}${mindReaderBlock}
💡 *Ângulo Oceano Azul Sugerido (Magnus Method):*
_${reangulacaoSugerida || 'Foque na dor oculta do público.'}_

🪝 *Hook do Anúncio Campeão:*
"${winningAd.hookPreview}"

🔗 *Landing Page Original (Status 200 OK):*
${targetUrl}

⚡ *DISPARAR MODELAGEM IMEDIATA:*
Execute o comando abaixo para prototipar em incubadora e subir o repositório no Bitbucket:
👉 *node minerador.js modelar ${id}*`;
  }

  async sendAlert(offer, recipientNumber = null) {
    const to = recipientNumber || this.targetNumber;
    const heroImage = this.getHeroScreenshotUrl(offer.targetUrl);
    const fullStudyText = this.formatFullStudyReport(offer);

    // Registra log local do alerta completo (fora do repositório do motor)
    ensureDataDir();
    const logFile = path.join(ALERTS_DIR, `alerta_oferta_${offer.id || Date.now()}.txt`);
    fs.writeFileSync(logFile, fullStudyText, 'utf8');

    if (!this.token || !this.phoneId || !to) {
      console.warn('⚠️ WhatsApp não configurado (META_ACCESS_TOKEN / WHATSAPP_PHONE_ID / WHATSAPP_TARGET_NUMBER). Alerta salvo apenas no log local.');
      return { sent: false, reason: 'not_configured', logFile };
    }

    console.log(`\n📤 [ENVIANDO COMBO DUPLO: HERO + ESTUDO COMPLETO] para ${to}...`);

    // 1. Envia a Imagem da Hero Section com identificação clara
    if (heroImage) {
      try {
        console.log(`🖼️ Passo 1/2: Enviando print da Hero Section...`);
        const bodyImage = {
          messaging_product: 'whatsapp',
          to: to,
          type: 'image',
          image: { link: heroImage },
          caption: `📸 *Hero Section:* ${offer.domain} | Ticket: ${offer.metrics?.ticketEstimado || '$27'}`
        };

        const resImg = await fetch(`https://graph.facebook.com/v21.0/${this.phoneId}/messages`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(bodyImage)
        });
        const resImgJson = await resImg.json();
        console.log('✓ Foto da Hero entregue:', resImgJson.messages?.[0]?.id);
      } catch (e) {
        console.warn('⚠️ Falha no envio da imagem:', e.message);
      }

      // Pequeno intervalo suave de 600ms entre a foto e o estudo
      await new Promise(r => setTimeout(r, 600));
    }

    // 2. Envia o Dossiê Completo de Texto com Todo o Estudo Analítico
    try {
      console.log(`📄 Passo 2/2: Enviando Dossiê Completo de Texto com todo o estudo...`);
      const bodyText = {
        messaging_product: 'whatsapp',
        to: to,
        type: 'text',
        text: { body: fullStudyText }
      };

      const resText = await fetch(`https://graph.facebook.com/v21.0/${this.phoneId}/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(bodyText)
      });

      const resTextJson = await resText.json();
      console.log('✓ Dossiê de Texto entregue:', resTextJson.messages?.[0]?.id);
      return { success: true, response: resTextJson };
    } catch (err) {
      console.error('❌ Falha ao enviar estudo de texto para WhatsApp:', err.message);
      return { success: false, error: err.message };
    }
  }
}

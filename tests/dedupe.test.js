import test from 'node:test';
import assert from 'node:assert/strict';
import { clusterOffers } from '../src/analytics/dedupe.js';

function mirror(domain, headline, pageName = 'Mesma Página') {
  return {
    domain,
    escalaScore: 70,
    pageNames: [pageName],
    winningAd: { headline, hookPreview: 'the same winning hook for this offer' },
    upsellIntelligence: { discoveredFunnelElements: [] }
  };
}

test('agrupa domínios espelho da mesma oferta', () => {
  const clusters = clusterOffers([
    mirror('original.com', 'Printable Routine Pack'),
    mirror('espelho1.com', 'Printable Routine Pack'),
    mirror('espelho2.com', 'Printable Routine Pack')
  ]);

  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].size, 3);
  assert.equal(clusters[0].primary.domain, 'original.com');
  assert.equal(clusters[0].mirrors.length, 2);
});

test('não agrupa ofertas com criativos diferentes', () => {
  const clusters = clusterOffers([
    mirror('a.com', 'Printable Routine Pack'),
    mirror('b.com', 'Biblical Anxiety Journal')
  ]);

  assert.equal(clusters.length, 2);
});

test('usa o checkout como identidade quando disponível', () => {
  const withCheckout = (domain, headline) => ({
    ...mirror(domain, headline),
    upsellIntelligence: {
      discoveredFunnelElements: [{ url: 'https://pay.kiwify.com.br/abc123', title: 'Checkout' }]
    }
  });

  const clusters = clusterOffers([
    withCheckout('a.com', 'Oferta X'),
    withCheckout('b.com', 'Oferta X')
  ]);

  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].size, 2);
});

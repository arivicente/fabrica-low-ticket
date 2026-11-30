import test from 'node:test';
import assert from 'node:assert/strict';
import { mapSimilarwebItem } from '../src/analytics/traffic_intelligence.js';

// Item "vazio" estilo dominio pequeno (ex.: inflamacionstop.com real):
const zeroItem = {
  domain: 'inflamacionstop.com',
  engagments: { visits: '0', bounceRate: '0', pagePerVisit: '0', timeOnSite: '0', month: '10', year: '2026' }, // sic 'engagments'
  estimatedMonthlyVisits: { '2026-08-01': 0, '2026-09-01': 0, '2026-10-01': 0 },
  globalRank: { rank: null },
  countryRank: { country: null, countryCode: null, rank: null },
  categoryRank: { rank: null, category: null },
  topCountryShares: [],
  trafficSources: { socialOrganic: 0, socialPaid: 0, mail: 0, referrals: 0, searchOrganic: 0, searchPaid: 0, direct: 0, genAi: 0, affiliate: 0, displayAds: 0 },
  isSmall: true,
  isDataFromGa: false,
  category: '',
};

test('mapSimilarwebItem: zeros/nulls -> n/d, NUNCA inventa trafego nem "Alto em Paid Social"', () => {
  const r = mapSimilarwebItem(zeroItem, 'inflamacionstop.com');
  assert.equal(r.available, false);
  assert.equal(r.monthlyVisits, null);            // "0" (string truthy!) -> null
  assert.equal(r.estimatedMonthlyVisitsLatest, null); // 0 -> n/d
  assert.equal(r.globalRank, null);
  assert.equal(r.countryRank.rank, null);
  assert.equal(r.scope, 'domain');                // nao per-URL
  assert.equal(r.trafficSources.socialPaid, 0);   // numero real 0 preservado, mas...
  assert.equal(r.trafficSources.searchPaid, 0);   // ...nao vira 'Alto em Paid Social'
  assert.equal(r.paidShare, undefined);           // campo inventado removido
  assert.equal(r.isSmall, true);
  assert.deepEqual(r.topCountryShares, []);
});

test('mapSimilarwebItem: item rico real (controle) mapeia chaves REAIS', () => {
  const rich = {
    domain: 'google.com',
    engagments: { visits: '88440771425', bounceRate: '0.28', pagePerVisit: '8.7', timeOnSite: '599.5' },
    estimatedMonthlyVisits: { '2026-08-01': 86589884275, '2026-09-01': 85153236883, '2026-10-01': 88440771425 },
    globalRank: { rank: 1 },
    countryRank: { country: 840, countryCode: 'US', rank: 1 },
    categoryRank: { rank: null, category: null },
    topCountryShares: [{ country: 840, countryCode: 'US', value: 0.24 }],
    trafficSources: { socialOrganic: 0.028, socialPaid: 0.0013, mail: 0.009, referrals: 0.018, searchOrganic: 0.0069, searchPaid: 0.00025, direct: 0.92, genAi: 0.006, affiliate: 0.0002, displayAds: 0.0067 },
    isSmall: false, isDataFromGa: false, category: '',
  };
  const r = mapSimilarwebItem(rich, 'google.com');
  assert.equal(r.available, true);
  assert.equal(r.monthlyVisits, 88440771425);
  assert.equal(r.estimatedMonthlyVisitsLatest, 88440771425); // chave mais recente
  assert.equal(r.globalRank, 1);
  assert.equal(r.countryRank.countryCode, 'US');
  assert.equal(r.trafficSources.searchPaid, 0.00025);        // chave real (NAO paidSearch)
  assert.equal(r.trafficSources.socialPaid, 0.0013);
  assert.equal(r.trafficSources.paidSearch, undefined);
  assert.equal(r.topCountryShares.length, 1);
});

test('mapSimilarwebItem: tolera "engagement" correto + ausencia de campos', () => {
  const r = mapSimilarwebItem({ domain: 'x.com', engagement: { visits: '5' } }, 'x.com');
  // chave oficial do ator e 'engagments' (sic); 'engagement' aqui nao existe -> n/d honesto
  assert.equal(r.monthlyVisits, null);
  assert.equal(r.available, false);
  const r2 = mapSimilarwebItem({ domain: 'x.com', engagements: { visits: '5' } }, 'x.com');
  assert.equal(r2.monthlyVisits, 5); // tolera versao sem typo se vier
  const empty = mapSimilarwebItem({}, 'x.com');
  assert.equal(empty.available, false);
  assert.deepEqual(empty.trafficSources.socialPaid, null);
});

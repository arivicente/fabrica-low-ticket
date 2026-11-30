/**
 * S05.3_MAKER_CHECKER_AUDIT.
 *
 * Roda page + ads + checkout checkers. Se falhar, reencaminha S05.2.
 * Nao publica, nao faz push, nao ativa Stripe/traffic.
 */

import { checkPage } from './page/index.js';
import { checkAds } from './ads/index.js';
import { checkCheckout } from './checkout/index.js';

function firstArtifact(...values) {
  return values.find((v) => v !== undefined && v !== null) ?? {};
}

export async function makerCheckerAudit(result = {}, context = {}) {
  const outputs = context.outputs ?? {};
  const artifact = firstArtifact(
    result.output,
    result.artifact,
    result,
    outputs.S05_2,
    outputs['S05.2'],
    outputs['S05.2_MODEL_ASSETS']
  );
  const s052 = firstArtifact(outputs.S05_2, outputs['S05.2'], outputs['S05.2_MODEL_ASSETS'], artifact);

  const page = firstArtifact(artifact.page, artifact.pageArtifact, artifact.public, s052.page, s052.pageArtifact, s052.public, s052.page?.artifact, {});
  const ads = firstArtifact(artifact.ads, artifact.criativos, artifact.adsArtifact, s052.ads, s052.criativos, s052.adsArtifact, s052.ads?.artifact, artifact.ads?.ads ? artifact.ads : null, {});
  const checkout = firstArtifact(artifact.checkout, artifact.checkoutArtifact, s052.checkout, s052.checkoutArtifact, s052.checkout?.artifact, {});

  // `ads` pode ser array direto ou {ads:[...]}.
  const adsArtifact = Array.isArray(ads) ? { ads } : ads;

  const [pageCheck, adsCheck, checkoutCheck] = await Promise.all([
    checkPage(page, context),
    checkAds(adsArtifact, context),
    checkCheckout(checkout, context)
  ]);

  const checks = [
    ...(pageCheck.checks ?? []).map((c) => ({ kind: 'page', ...c })),
    ...(adsCheck.checks ?? []).map((c) => ({ kind: 'ads', ...c })),
    ...(checkoutCheck.checks ?? []).map((c) => ({ kind: 'checkout', ...c }))
  ];
  const ok = pageCheck.ok === true && adsCheck.ok === true && checkoutCheck.ok === true;

  return {
    ok,
    checks,
    page: pageCheck,
    ads: adsCheck,
    checkout: checkoutCheck,
    artifact: { page, ads: adsArtifact, checkout },
    reason: ok ? null : 'S05.3_MAKER_CHECKER_AUDIT reprovou; reencaminhar S05.2',
    rewind_to: ok ? null : 'S05.2'
  };
}

export default makerCheckerAudit;

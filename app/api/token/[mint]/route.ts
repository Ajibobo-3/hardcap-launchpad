import { PublicKey } from '@solana/web3.js'
import { findPool, pk, readMeta } from '@/lib/server/chain'
import { getJson, launchRow, marketToken, prices } from '@/lib/server/market'
import { QUOTES } from '@/lib/config'
import { cdn, guard, json } from '@/lib/server/http'
export const dynamic = 'force-dynamic'
export const maxDuration = 30
export const GET = (_: Request, { params }: { params: Promise<{ mint: string }> }) => guard(async () => {
  const mint = pk((await params).mint, 'token address').toBase58()
  const [quotes, p] = await Promise.all([prices(), findPool(mint).catch(() => null)])
  if (!p) {
    const row = await marketToken(mint)
    return row ? json({ row, quotes }, cdn(20)) : json({ error: 'No token found at that address.' }, undefined, 404)
  }
  const unit = 10 ** QUOTES[p.quote].decimals
  const [meta, pairs] = await Promise.all([
    readMeta(new PublicKey(mint), p.launch.hash).catch(() => null),
    getJson(`https://api.dexscreener.com/tokens/v1/solana/${mint}`, 20),
  ])
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const best = (pairs ?? []).sort((a: any, b: any) => (b.volume?.h24 ?? 0) - (a.volume?.h24 ?? 0))[0]
  const row = launchRow(p, quotes, best)
  if (p.state.isMigrated && best?.pairAddress) row.pool = best.pairAddress
  return json({
    row, quotes,
    about: meta && { description: meta.description, website: meta.website, twitter: meta.twitter, telegram: meta.telegram },
    curve: {
      raised: Number(p.state.quoteReserve) / unit, target: Number(p.config.migrationQuoteThreshold) / unit,
      feePct: Number(p.config.poolFees.baseFee.cliffFeeNumerator) / 1e7, creator: p.state.creator.toBase58(),
      creatorShare: p.config.creatorTradingFeePercentage, full: Number(p.state.quoteReserve) >= Number(p.config.migrationQuoteThreshold),
    },
  }, cdn(3, 10))
})

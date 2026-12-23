import { NextResponse } from 'next/server'
import { UserError } from './chain'

export const json = (d: unknown, cache?: string, status = 200) =>
  NextResponse.json(d, { status, headers: {
    // The CDN may serve stale; browsers must always ask it, so a fresh launch shows up at once.
    'cache-control': !cache || cache === 'no-store' ? 'no-store' : cache.includes('immutable') ? cache : 'public, max-age=0, must-revalidate',
    ...(cache && cache !== 'no-store' && { 'cdn-cache-control': cache }),
  } })

export const cdn = (s: number, swr = s * 10) => `public, s-maxage=${s}, stale-while-revalidate=${swr}`

export async function guard(fn: () => Promise<Response>) {
  try { return await fn() } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, undefined, 400)
    console.error(e)
    return json({ error: friendly(e) }, undefined, 502)
  }
}

export function friendly(e: unknown) {
  const m = e instanceof Error ? e.message : String(e)
  if (/insufficient (lamports|funds)|debit an account|0x1\b|InsufficientFundsForRent/i.test(m)) return 'Not enough balance for this transaction. Check your SOL and your ZEC or WBTC.'
  if (/slippage|0x1773\b/i.test(m)) return 'The price moved past your slippage limit. Try again or raise it.'
  if (/blockhash not found|expired/i.test(m)) return 'The transaction expired before it landed. Try again.'
  if (/simulation failed/i.test(m)) return 'Solana rejected this transaction in simulation. Nothing was charged.'
  return 'Solana is not responding right now. Try again in a moment.'
}

// Written into every token's on-chain metadata link, so it must be an address that stays up.
export const siteUrl = () => {
  const s = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
  return s ? (s.startsWith('http') ? s : `https://${s}`).replace(/\/$/, '') : null
}
export const origin = (req: Request) => siteUrl() ?? new URL(req.url).origin

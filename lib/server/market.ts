import { Price, Prices, QUOTES, QUOTE_IDS, QuoteId, Row, SUPPLY, quoteByMint } from '../config'
import { listLaunches, poolsFor, priceIn, progressOf } from './chain'

const GT = 'https://api.geckoterminal.com/api/v2'
const DS = 'https://api.dexscreener.com'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const num = (v: unknown) => { const n = Number(v); return v == null || !Number.isFinite(n) ? null : n }

export async function getJson(url: string, revalidate: number): Promise<Any | null> {
  try {
    const r = await fetch(url, { headers: { accept: 'application/json' }, next: { revalidate }, signal: AbortSignal.timeout(8000) })
    return r.ok ? await r.json() : null
  } catch { return null }
}

const pairsOf = async (mint: string): Promise<Any[]> => (await getJson(`${DS}/token-pairs/v1/solana/${mint}`, 30)) ?? []
async function quoteUsd(q: QuoteId): Promise<Price> {
  const { mint } = QUOTES[q]
  const best = (await pairsOf(mint)).filter((p) => p.baseToken?.address === mint).sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0]
  if (best) return { price: num(best.priceUsd), change: num(best.priceChange?.h24) }
  const g = await getJson(`${GT}/simple/networks/solana/token_price/${mint}`, 60)
  return { price: num(g?.data?.attributes?.token_prices?.[mint]), change: null }
}
export async function prices(): Promise<Prices> {
  const v = await Promise.all(QUOTE_IDS.map(quoteUsd))
  return Object.fromEntries(QUOTE_IDS.map((q, i) => [q, v[i]])) as Prices
}

// Majors, stablecoins and staking tokens that trade against ZEC or WBTC but were never launched as paired tokens.
const NOT_LAUNCHES = new Set([
  'So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', '3ZLekZYq2qkZiSpnSvabjit34tUkjSwD1JFuW9as9wBG',
  '98sMhvDwXj1RQi5c5Mndm3vPe9cBqPrbLaufMXFNMh5g', 'xorcaYqbXUNz3474ubUMJAdu2xgPsew3rUCe5ughT3N', ...QUOTE_IDS.map((q) => QUOTES[q].mint as string),
])
const MAJORS = /^(W?SOL|USD\w{0,3}|[A-Z]{1,3}USD\w?|[A-Z]{0,3}BTC|BTC\w{0,2}|[A-Z]{0,2}ETH|W?ZEC|JITOSOL|MSOL|BSOL|JUPSOL|INF|JLP|JUP|JTO|RAY|ORCA|MET|HYPE|NEAR|WNEAR|XZEC|EZEC|XMR|EURC|PUMP|BONK|WIF|TRUMP|XAUT\d?|PAXG|GLDX?)$/i

const dexName = (id: string) => id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

const skip = (mint: string, symbol: string, price: number | null) =>
  NOT_LAUNCHES.has(mint) || !/[^\s\u3164\u115f\u1160\u200b-\u200f\u2800]/.test(symbol)
  // A ticker like BTC on a fraction-of-a-cent coin is a memecoin, not the major it is named after.
  || (MAJORS.test(symbol) && !(price !== null && price < 0.05 && /BTC|ZEC/i.test(symbol)))

/** Live pools across Solana that are paired with one of our assets. */
const lastGood: Partial<Record<QuoteId, Row[]>> = {}
async function pairedRows(q: QuoteId): Promise<Row[]> {
  const qm = QUOTES[q].mint
  const [ds, ...pages] = await Promise.all([pairsOf(qm), ...[1, 2, 3, 4, 5].map((p) =>
    getJson(`${GT}/networks/solana/tokens/${qm}/pools?page=${p}&include=base_token,quote_token,dex`, 300))])
  const rows = new Map<string, Row>()
  const put = (row: Row) => {
    if (skip(row.mint, row.symbol, row.priceUsd)) return
    const old = rows.get(row.mint)
    if (!old || (row.liqUsd ?? 0) > (old.liqUsd ?? 0)) rows.set(row.mint, { ...row, image: row.image ?? old?.image ?? null })
  }
  const blank = { quote: q, source: 'market' as const, mcapUsd: null, change24: null, progress: null, graduated: false }
  for (const p of ds) {
    if (p.quoteToken?.address !== qm) continue
    put({ ...blank, mint: p.baseToken.address, symbol: String(p.baseToken.symbol), name: String(p.baseToken.name), image: null, dex: dexName(p.dexId ?? ''), pool: p.pairAddress,
      priceUsd: num(p.priceUsd), vol24: num(p.volume?.h24), liqUsd: num(p.liquidity?.usd), createdAt: p.pairCreatedAt ? p.pairCreatedAt / 1000 : null })
  }
  for (const j of pages) {
    const inc = new Map<string, Any>((j?.included ?? []).map((i: Any) => [i.id, i.attributes]))
    for (const p of j?.data ?? []) {
      const base = p.relationships?.base_token?.data?.id as string, quote = p.relationships?.quote_token?.data?.id as string
      const us = `solana_${qm}`
      if (!base || !quote || (base !== us && quote !== us)) continue
      const flipped = base === us, id = flipped ? quote : base // venues order pairs either way round
      const t = inc.get(id) ?? {}, a = p.attributes
      // This endpoint reports cap and change for the token queried, not the paired one: withStats fills them in.
      put({ ...blank, mint: id.replace('solana_', ''), symbol: String(t.symbol ?? a.name?.split(' / ')[flipped ? 1 : 0] ?? '?'), name: String(t.name ?? ''),
        image: typeof t.image_url === 'string' && t.image_url.startsWith('https') ? t.image_url : null, dex: dexName(p.relationships?.dex?.data?.id ?? ''), pool: a.address,
        priceUsd: num(flipped ? a.quote_token_price_usd : a.base_token_price_usd), vol24: num(a.volume_usd?.h24),
        liqUsd: num(a.reserve_in_usd), createdAt: a.pool_created_at ? Date.parse(a.pool_created_at) / 1000 : null })
    }
  }
  // If the providers refuse us, keep the pools we already know and refresh only their prices.
  if (rows.size) lastGood[q] = [...rows.values()]
  return lastGood[q] ?? []
}
async function marketRows(): Promise<Row[]> {
  const all = new Map<string, Row>()
  for (const r of (await Promise.all(QUOTE_IDS.map(pairedRows))).flat())
    if (!all.has(r.mint) || (r.liqUsd ?? 0) > (all.get(r.mint)!.liqUsd ?? 0)) all.set(r.mint, r)
  const found = [...all.values()], stats = await dexStats(found.map((r) => r.mint))
  // A large cap on almost no liquidity is a broken or spoofed price, not a market.
  // So is a huge cap that nobody trades, however much liquidity its own token pretends to be worth.
  return found.map((r) => withStats(r, stats.get(r.mint))).filter((r) => {
    const cap = r.mcapUsd ?? 0
    return cap <= 1e6 || ((r.liqUsd ?? 0) >= cap / 1000 && (r.vol24 ?? 0) >= cap / 1e5)
  })
}

function withStats(r: Row, d?: Any): Row {
  if (!d) return r
  return {
    ...r, priceUsd: num(d.priceUsd) ?? r.priceUsd, mcapUsd: num(d.marketCap) ?? num(d.fdv) ?? r.mcapUsd,
    change24: num(d.priceChange?.h24) ?? r.change24, vol24: num(d.volume?.h24) ?? r.vol24, liqUsd: num(d.liquidity?.usd) ?? r.liqUsd,
    image: r.image ?? (typeof d.info?.imageUrl === 'string' && d.info.imageUrl.startsWith('https') ? d.info.imageUrl : null),
  }
}

const depth = (p: Any) => (p.liquidity?.usd ?? 0) * 1e6 + (p.volume?.h24 ?? 0)
export async function dexStats(mints: string[]) {
  const out = new Map<string, Any>()
  const groups = Array.from({ length: Math.ceil(mints.length / 30) }, (_, i) => mints.slice(i * 30, i * 30 + 30))
  for (const pairs of await Promise.all(groups.map((g) => getJson(`${DS}/tokens/v1/solana/${g.join(',')}`, 30))))
    for (const p of pairs ?? []) {
      const m = p.baseToken?.address
      // Deepest pool wins: thin pools carry stale or manipulated prices.
      if (m && (!out.has(m) || depth(p) > depth(out.get(m)))) out.set(m, p)
    }
  return out
}

export function launchRow(p: Awaited<ReturnType<typeof poolsFor>>[number], all: Prices, d?: Any): Row {
  const usd = all[p.quote].price
  const migrated = !!p.state.isMigrated
  const price = migrated ? num(d?.priceUsd) : usd ? priceIn(p.quote, p.state.sqrtPrice) * usd : null
  return {
    mint: p.launch.mint, symbol: p.launch.symbol, name: p.launch.name, image: `/api/img/${p.launch.mint}?h=${p.launch.hash}`,
    quote: p.quote, source: 'hardcap', dex: migrated ? 'Meteora' : 'Hardcap curve', pool: p.pool, mcapUsd: price ? price * SUPPLY : null, priceUsd: price,
    vol24: num(d?.volume?.h24), change24: num(d?.priceChange?.h24), liqUsd: num(d?.liquidity?.usd),
    createdAt: p.launch.createdAt || null, progress: progressOf(p.state, p.config), graduated: migrated,
  }
}

export async function board() {
  const [quotes, market, launched] = await Promise.all([
    prices(), marketRows(),
    listLaunches().then((l) => poolsFor(l.slice(0, 300))).catch((e) => { console.error('registry', e); return null }),
  ])
  const stats = launched?.length ? await dexStats(launched.map((l) => l.launch.mint)) : new Map()
  const ours = (launched ?? []).map((p) => launchRow(p, quotes, stats.get(p.launch.mint)))
  const mine = new Set(ours.map((r) => r.mint))
  return { quotes, rows: [...ours, ...market.filter((r) => !mine.has(r.mint))], partial: launched === null }
}

export async function marketToken(mint: string): Promise<Row | null> {
  const d = (await dexStats([mint])).get(mint)
  // GeckoTerminal has a tight rate limit, so it is only asked when DexScreener does not know the token.
  const j = d ? null : await getJson(`${GT}/networks/solana/tokens/${mint}?include=top_pools`, 120)
  const a = j?.data?.attributes ?? (d && { symbol: d.baseToken.symbol, name: d.baseToken.name })
  if (!a) return null
  const p = (j?.included ?? [])[0]
  const qm = [d?.quoteToken?.address, ...['base_token', 'quote_token'].map((k) => p?.relationships?.[k]?.data?.id?.replace('solana_', ''))]
  return withStats({
    quote: qm.map((m) => (m && m !== mint ? quoteByMint(m) : null)).find(Boolean) ?? null,
    mint, symbol: a.symbol || '?', name: a.name || a.symbol || 'Unnamed token', image: a.image_url?.startsWith('https') ? a.image_url : null, source: 'market',
    dex: dexName(p?.relationships?.dex?.data?.id ?? d?.dexId ?? ''), pool: p?.attributes?.address ?? d?.pairAddress ?? '', mcapUsd: num(a.market_cap_usd) ?? num(a.fdv_usd),
    priceUsd: num(a.price_usd), vol24: num(a.volume_usd?.h24), change24: null,
    liqUsd: num(a.total_reserve_in_usd), createdAt: p?.attributes?.pool_created_at ? Date.parse(p.attributes.pool_created_at) / 1000 : d?.pairCreatedAt ? d.pairCreatedAt / 1000 : null,
    progress: null, graduated: false,
  }, d)
}

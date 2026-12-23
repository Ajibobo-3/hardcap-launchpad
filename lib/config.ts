// Shared constants. Safe to import from both server and client code.
export const BRAND = 'Hardcap'
export const TOKEN_DECIMALS = 6
export const SUPPLY = 1_000_000_000
export const NAME_MAX = 32
export const SYMBOL_MAX = 10
export const DESC_MAX = 240
export const IMAGE_BYTES_MAX = 2600
export const SOL_MINT = 'So11111111111111111111111111111111111111112'

// Both assets have 8 decimals on Solana. Curve sizes are set in the asset itself and are close in dollar terms.
export const QUOTES = {
  ZEC: {
    id: 'ZEC', name: 'Zcash', mint: 'A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS', decimals: 8, via: 'OmniBridge',
    curves: { light: { start: 5, end: 50 }, standard: { start: 10, end: 100 }, heavy: { start: 30, end: 300 } },
    quick: ['0.01', '0.05', '0.1', '0.5'],
  },
  WBTC: {
    id: 'WBTC', name: 'Bitcoin', mint: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', decimals: 8, via: 'Wormhole',
    curves: { light: { start: 0.075, end: 0.75 }, standard: { start: 0.15, end: 1.5 }, heavy: { start: 0.45, end: 4.5 } },
    quick: ['0.0001', '0.0005', '0.001', '0.005'],
  },
} as const
export type QuoteId = keyof typeof QUOTES
export const QUOTE_IDS = Object.keys(QUOTES) as QuoteId[]
export const quoteByMint = (mint: string) => QUOTE_IDS.find((q) => QUOTES[q].mint === mint) ?? null
export const isQuote = (q: unknown): q is QuoteId => typeof q === 'string' && Object.hasOwn(QUOTES, q)

export const CURVES = {
  light: { label: 'Light', note: 'Graduates fastest' },
  standard: { label: 'Standard', note: 'Balanced depth' },
  heavy: { label: 'Heavy', note: 'Deepest pool' },
} as const
export type CurveId = keyof typeof CURVES
export const FEES = [1, 2] as const
export type FeePct = (typeof FEES)[number]

// One shape for price history, whether our server or the visitor's browser fetched it.
export const CHART_TF: Record<string, string> = { '5m': 'minute?aggregate=5', '1h': 'hour?aggregate=1', '1d': 'day?aggregate=1' }
export type Bar = { time: number; open: number; high: number; low: number; close: number }
export const chartUrl = (pool: string, mint: string, tf: string) =>
  `https://api.geckoterminal.com/api/v2/networks/solana/pools/${pool}/ohlcv/${CHART_TF[tf]}&limit=300&currency=usd&token=${mint}`
export function toBars(j: unknown): Bar[] {
  const list = (j as { data?: { attributes?: { ohlcv_list?: number[][] } } } | null)?.data?.attributes?.ohlcv_list ?? []
  const seen = new Set<number>()
  return list.filter((b) => b.length >= 5 && !seen.has(b[0]) && seen.add(b[0])).sort((a, b) => a[0] - b[0])
    .map(([time, open, high, low, close]) => ({ time, open, high, low, close }))
}

export type Price = { price: number | null; change: number | null }
export type Prices = Record<QuoteId, Price>
export type Row = {
  mint: string
  symbol: string
  name: string
  image: string | null
  quote: QuoteId | null // null when the token is not paired with either asset
  source: 'hardcap' | 'market'
  dex: string
  pool: string
  mcapUsd: number | null
  priceUsd: number | null
  vol24: number | null
  change24: number | null
  liqUsd: number | null
  createdAt: number | null
  progress: number | null // 0..1 along the bonding curve, null when already on an open pool
  graduated: boolean
}

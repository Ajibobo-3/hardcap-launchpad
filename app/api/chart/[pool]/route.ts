import { pk } from '@/lib/server/chain'
import { getJson } from '@/lib/server/market'
import { cdn, guard, json } from '@/lib/server/http'
const TF: Record<string, string> = { '5m': 'minute?aggregate=5', '1h': 'hour?aggregate=1', '1d': 'day?aggregate=1' }
export const dynamic = 'force-dynamic'
export const GET = (req: Request, { params }: { params: Promise<{ pool: string }> }) => guard(async () => {
  const pool = pk((await params).pool).toBase58(), q = new URL(req.url).searchParams
  const tf = TF[q.get('tf') ?? '1h'] ?? TF['1h'], token = pk(q.get('mint') ?? '').toBase58()
  const url = `https://api.geckoterminal.com/api/v2/networks/solana/pools/${pool}/ohlcv/${tf}&limit=300&currency=usd&token=${token}`
  let j = await getJson(url, 120)
  if (!j) { await new Promise((r) => setTimeout(r, 1500)); j = await getJson(url, 120) } // usually a brief rate limit
  const list: number[][] = j?.data?.attributes?.ohlcv_list ?? []
  const seen = new Set<number>()
  const bars = list.filter((b) => b.length >= 5 && !seen.has(b[0]) && seen.add(b[0])).sort((a, b) => a[0] - b[0])
    .map(([time, open, high, low, close]) => ({ time, open, high, low, close }))
  return json({ bars }, bars.length ? cdn(60) : cdn(5, 5))
})

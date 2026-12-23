import { pk } from '@/lib/server/chain'
import { getJson } from '@/lib/server/market'
import { cdn, guard, json } from '@/lib/server/http'
import { CHART_TF, chartUrl, toBars } from '@/lib/config'
export const dynamic = 'force-dynamic'
export const GET = (req: Request, { params }: { params: Promise<{ pool: string }> }) => guard(async () => {
  const pool = pk((await params).pool).toBase58(), q = new URL(req.url).searchParams
  const want = q.get('tf') ?? '1h', tf = Object.hasOwn(CHART_TF, want) ? want : '1h'
  // null means the provider refused us, usually a rate limit: the browser then asks it directly.
  const j = await getJson(chartUrl(pool, pk(q.get('mint') ?? '').toBase58(), tf), 120)
  const bars = toBars(j)
  return json({ bars, busy: !j }, bars.length ? cdn(60) : 'no-store')
})

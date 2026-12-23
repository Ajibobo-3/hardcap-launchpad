import { listLaunches, pk, poolsFor } from '@/lib/server/chain'
import { launchRow, prices } from '@/lib/server/market'
import { QUOTES } from '@/lib/config'
import { guard, json } from '@/lib/server/http'
export const dynamic = 'force-dynamic'
export const maxDuration = 30
export const GET = (req: Request) => guard(async () => {
  const who = pk(new URL(req.url).searchParams.get('owner') ?? '', 'wallet')
  const [quotes, pools] = await Promise.all([prices(), listLaunches(true).then(poolsFor)])
  return json({
    quotes,
    items: pools.filter((p) => p.state.creator.equals(who)).map((p) => ({ row: launchRow(p, quotes), claimable: Number(p.state.creatorQuoteFee) / 10 ** QUOTES[p.quote].decimals })),
  })
})

import { listLaunches, pk, readMeta } from '@/lib/server/chain'
import { guard } from '@/lib/server/http'
import { art } from '@/lib/server/art'
export const dynamic = 'force-dynamic'
export const GET = (req: Request, { params }: { params: Promise<{ mint: string }> }) => guard(async () => {
  const mint = pk((await params).mint), h = new URL(req.url).searchParams.get('h') ?? undefined
  const m = await readMeta(mint, h).catch(() => null)
  const head = (type: string, sure: boolean) => ({
    'content-type': type, 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
    'cache-control': sure ? 'public, max-age=86400, s-maxage=31536000, immutable' : 'public, s-maxage=20',
  })
  const x = m && /^data:(image\/(?:webp|jpeg|png));base64,(.+)$/.exec(m.image)
  if (x) return new Response(new Uint8Array(Buffer.from(x[2], 'base64')), { headers: head(x[1], !!h) })
  if (m?.image.startsWith('https')) return new Response(null, { status: 302, headers: { location: m.image, 'cache-control': 'public, s-maxage=86400' } })
  const sym = m?.symbol ?? (await listLaunches().catch(() => [])).find((l) => l.mint === mint.toBase58())?.symbol ?? 'Z'
  return new Response(art(sym, mint.toBase58()), { headers: head('image/svg+xml', !!m && !!h) })
})

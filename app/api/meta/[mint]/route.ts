import { pk, readMeta } from '@/lib/server/chain'
import { guard, json, origin } from '@/lib/server/http'
export const dynamic = 'force-dynamic'
export const GET = (req: Request, { params }: { params: Promise<{ mint: string }> }) => guard(async () => {
  const mint = pk((await params).mint), h = new URL(req.url).searchParams.get('h') ?? undefined
  const m = await readMeta(mint, h)
  if (!m) return json({ error: 'Metadata not found' }, undefined, 404)
  const base = origin(req), image = m.image.startsWith('https') ? m.image : `${base}/api/img/${mint.toBase58()}${h ? `?h=${h}` : ''}`
  const res = json({
    name: m.name, symbol: m.symbol, description: m.description, image, external_url: m.website || `${base}/token/${mint.toBase58()}`,
    ...(m.twitter && { twitter: m.twitter }), ...(m.telegram && { telegram: m.telegram }), ...(m.website && { website: m.website }),
    extensions: { website: m.website || undefined, twitter: m.twitter || undefined, telegram: m.telegram || undefined },
  }, h ? 'public, max-age=3600, s-maxage=31536000, immutable' : 'public, s-maxage=60')
  res.headers.set('access-control-allow-origin', '*')
  return res
})

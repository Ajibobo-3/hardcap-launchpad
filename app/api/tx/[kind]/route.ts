import { buildClaim, buildGraduate, buildLaunch, buildSwap, UserError } from '@/lib/server/chain'
import { guard, json, origin } from '@/lib/server/http'
export const maxDuration = 30
export const POST = (req: Request, { params }: { params: Promise<{ kind: string }> }) => guard(async () => {
  const { kind } = await params, b = await req.json()
  if (kind === 'launch') return json(await buildLaunch(b, origin(req)))
  if (kind === 'swap') return json({ tx: await buildSwap(String(b.mint), String(b.side), String(b.amount), Number(b.slippageBps), String(b.owner)) })
  if (kind === 'claim') return json({ tx: await buildClaim(String(b.mint), String(b.owner)) })
  if (kind === 'graduate') return json(await buildGraduate(String(b.mint), String(b.owner)))
  throw new UserError('Unknown transaction type.')
})

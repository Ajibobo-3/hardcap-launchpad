import { UserError, pk } from '@/lib/server/chain'
import { connection } from '@/lib/server/rpc'
import { guard, json } from '@/lib/server/http'
import { QUOTES, isQuote } from '@/lib/config'
export const dynamic = 'force-dynamic'
export const GET = (req: Request) => guard(async () => {
  const q = new URL(req.url).searchParams, owner = pk(q.get('owner') ?? '', 'wallet'), mint = q.get('mint'), quote = q.get('quote')
  if (!isQuote(quote)) throw new UserError('Pick ZEC or WBTC.')
  const bal = async (m: string) => {
    const r = await connection().getParsedTokenAccountsByOwner(owner, { mint: pk(m) })
    return r.value.reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount), 0n).toString()
  }
  const [sol, bal2, token] = await Promise.all([connection().getBalance(owner), bal(QUOTES[quote].mint), mint ? bal(mint) : '0'])
  return json({ sol: String(sol), quote: bal2, token })
})

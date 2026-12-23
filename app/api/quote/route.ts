import { getQuote } from '@/lib/server/chain'
import { guard, json } from '@/lib/server/http'
export const POST = (req: Request) => guard(async () => { const b = await req.json(); return json(await getQuote(String(b.mint), String(b.side), String(b.amount), Number(b.slippageBps))) })

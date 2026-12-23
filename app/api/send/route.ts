import { UserError } from '@/lib/server/chain'
import { connection } from '@/lib/server/rpc'
import { guard, json } from '@/lib/server/http'
export const POST = (req: Request) => guard(async () => {
  const { tx, again } = await req.json()
  if (typeof tx !== 'string' || tx.length > 1700) throw new UserError('Invalid transaction.')
  return json({ sig: await connection().sendRawTransaction(Buffer.from(tx, 'base64'), { skipPreflight: !!again, preflightCommitment: 'confirmed', maxRetries: 3 }) })
})

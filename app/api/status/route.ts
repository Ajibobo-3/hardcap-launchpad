import { connection } from '@/lib/server/rpc'
import { guard, json } from '@/lib/server/http'
export const POST = (req: Request) => guard(async () => {
  const { sigs } = await req.json()
  const r = await connection().getSignatureStatuses((sigs as string[]).slice(0, 20))
  return json({ s: r.value.map((v) => (!v ? 'pending' : v.err ? 'failed' : v.confirmationStatus === 'processed' ? 'pending' : 'ok')) })
})

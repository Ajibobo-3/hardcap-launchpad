import { board } from '@/lib/server/market'
import { cdn, guard, json } from '@/lib/server/http'
export const dynamic = 'force-dynamic'
export const maxDuration = 30
export const GET = () => guard(async () => { const b = await board(); return json(b, b.rows.length ? cdn(15, 120) : 'no-store') })

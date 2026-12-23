import { Connection } from '@solana/web3.js'

// SOLANA_RPC_URL is tried first when set; the public endpoints are the fallback.
export const RPCS = [
  process.env.SOLANA_RPC_URL,
  'https://api.mainnet-beta.solana.com',
  'https://solana-rpc.publicnode.com',
].filter((u): u is string => !!u)

// One fetch that walks the endpoint list, so a rate-limited node never surfaces to the user.
async function rpcFetch(_url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  let last: Response | null = null
  let err: unknown = null
  for (const url of RPCS) {
    try {
      const res = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(9000) })
      if (res.ok) {
        const text = await res.text()
        // Node-level refusals (method disabled, rate limits) move on; real RPC errors are returned.
        if (/"code":\s*(-32601|-32005|-32010|-32052|-32701|-32011|-32600|403|429)\b/.test(text.slice(0, 400))) {
          last = new Response(text, { status: 200, headers: { 'content-type': 'application/json' } })
          continue
        }
        return new Response(text, { status: 200, headers: { 'content-type': 'application/json' } })
      }
      last = new Response(await res.text(), { status: res.status })
    } catch (e) {
      err = e
    }
  }
  if (last) return last
  throw err ?? new Error('Solana RPC unavailable')
}

let conn: Connection | null = null
export function connection() {
  conn ??= new Connection(RPCS[0], {
    commitment: 'confirmed',
    fetch: rpcFetch as never,
    disableRetryOnRateLimit: true,
  })
  return conn
}

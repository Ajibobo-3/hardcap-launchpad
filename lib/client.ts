'use client'
import { Transaction, type Signer } from '@solana/web3.js'

export async function api<T>(path: string, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  } catch { throw new Error('You appear to be offline. Check your connection and try again.') }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong. Try again.')
  return j as T
}

const b64 = (u: Uint8Array) => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s) }
export const toTx = (s: string) => Transaction.from(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)))

/** Wallet signatures come first: some wallets add guard instructions, which would void earlier ones. */
export function seal(t: Transaction, extra: Signer[] = []) {
  const need = new Set(t.signatures.filter((s) => !s.signature).map((s) => s.publicKey.toBase58()))
  const use = extra.filter((k) => need.has(k.publicKey.toBase58()))
  if (use.length) t.partialSign(...use)
  return b64(t.serialize())
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
export async function land(raws: string[]): Promise<string[]> {
  const sigs = await Promise.all(raws.map((tx) => api<{ sig: string }>('/api/send', { tx }).then((r) => r.sig)))
  for (let i = 0; i < 45; i++) {
    await wait(i < 4 ? 900 : 1800)
    const s = await api<{ s: string[] }>('/api/status', { sigs }).then((r) => r.s).catch(() => null)
    if (!s) continue
    if (s.includes('failed')) throw new Error('The transaction failed on-chain. Check it in your wallet history.')
    if (s.every((x) => x === 'ok')) return sigs
    if (i % 3 === 2) s.forEach((x, k) => { if (x === 'pending') api('/api/send', { tx: raws[k], again: true }).catch(() => {}) })
  }
  throw new Error('Solana did not confirm in time. Check your wallet history before you try again.')
}

export const walletError = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e)
  return /reject|denied|cancel|declin/i.test(m) ? 'You declined the request in your wallet.' : m || 'Your wallet returned an error.'
}

export function units(v: string, dec: number): bigint | null {
  if (!/^\d*\.?\d*$/.test(v) || !/\d/.test(v)) return null
  const [a, b = ''] = v.split('.')
  if (b.length > dec) return null
  return BigInt(a || '0') * 10n ** BigInt(dec) + BigInt(b.padEnd(dec, '0') || '0')
}
export const fromUnits = (v: string | bigint, dec: number) => Number(v) / 10 ** dec

export const usd = (n: number | null | undefined) => {
  if (n == null) return '–'
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`
  if (n >= 1) return `$${n.toFixed(2)}`
  if (n === 0) return '$0'
  return `$${n.toLocaleString('en-US', { maximumSignificantDigits: 4, maximumFractionDigits: 14 })}`
}
export const amt = (n: number, d = 4) => n.toLocaleString('en-US', n && Math.abs(n) < 1 ? { maximumSignificantDigits: d } : { maximumFractionDigits: n > 10000 ? 0 : d })
export const pct = (n: number | null | undefined) => (n == null ? '' : `${n >= 0 ? '+' : ''}${Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-US') : n.toFixed(1)}%`)
export const ago = (t: number | null) => {
  if (!t) return ''
  const s = Math.max(1, Date.now() / 1000 - t)
  return s < 60 ? 'just now' : s < 3600 ? `${(s / 60) | 0}m` : s < 86400 ? `${(s / 3600) | 0}h` : `${(s / 86400) | 0}d`
}
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

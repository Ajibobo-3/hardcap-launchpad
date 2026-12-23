'use client'
import Link from 'next/link'
import { useState } from 'react'
import type { QuoteId, Row } from '@/lib/config'
import { ago, pct, usd } from '@/lib/client'

export function Logo({ src, symbol, size = 44 }: { src: string | null; symbol: string; size?: number | string }) {
  const [bad, setBad] = useState(false)
  if (!src || bad) return <span className="logo-fallback" style={{ width: size, height: size }} aria-hidden>{[...symbol][0]?.toUpperCase()}</span>
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="lg" src={src} alt="" style={{ width: size, height: size }} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />
}
export const Pair = ({ q }: { q: QuoteId | null }) => q ? <span className={`pair ${q}`}>{q}</span> : null
export const Change = ({ v }: { v: number | null }) => <span className={v === null ? 'dim' : v >= 0 ? 'up' : 'down'}>{pct(v) || '–'}</span>
const Bar = ({ p }: { p: number }) => <span className="bar" role="img" aria-label={`${Math.floor(p * 100)}% of the curve filled`}><i style={{ width: `${p * 100}%` }} /></span>

export function Line({ row, n }: { row: Row; n: number }) {
  const bonding = row.source === 'hardcap' && !row.graduated
  return <li><Link href={`/token/${row.mint}`} className="line" prefetch={false}>
    <span className="n">{n}</span><Logo src={row.image} symbol={row.symbol} />
    <span className="who"><b>{row.symbol}</b><span>{row.name || row.symbol}</span></span>
    <span className="pr"><Pair q={row.quote} />{row.source === 'hardcap' && <span className="here">Launched here</span>}</span>
    <span className="cap"><b>{usd(row.mcapUsd)}</b><Change v={row.change24} /></span>
    <span className="vol">{bonding && !row.vol24 ? <><Bar p={row.progress ?? 0} /><span>{Math.floor((row.progress ?? 0) * 100)}% filled</span></> : <>{usd(row.vol24)}<span>24h volume</span></>}</span>
    <span className="age">{ago(row.createdAt)}</span>
  </Link></li>
}
export function Card({ row }: { row: Row }) {
  return <Link href={`/token/${row.mint}`} className={`card ${row.quote}`} prefetch={false}>
    <Logo src={row.image} symbol={row.symbol} size="100%" />
    <b>{row.symbol}</b><span className="dim">Paired with {row.quote}</span>
    <span className="cap"><b>{usd(row.mcapUsd)}</b><Change v={row.change24} /></span>
  </Link>
}

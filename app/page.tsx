'use client'
import Link from 'next/link'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Card, Line } from '@/components/Tile'
import { QUOTES, QUOTE_IDS, SOL_MINT, type Prices, type QuoteId, type Row } from '@/lib/config'
import { api, pct, usd } from '@/lib/client'

type Board = { quotes: Prices; rows: Row[]; partial: boolean }
const PAIRS = { all: 'All', ZEC: 'ZEC', WBTC: 'WBTC' } as const
const FROM = { all: 'Everywhere', hardcap: 'Launched here' } as const
const SORTS = { mcap: 'Market cap', vol: '24h volume', gain: '24h change', new: 'Newest' } as const
const PAGE = 25

export default function Home() {
  const [data, setData] = useState<Board | null>(null)
  const [err, setErr] = useState('')
  const [pair, setPair] = useState<keyof typeof PAIRS>('all')
  const [from, setFrom] = useState<keyof typeof FROM>('all')
  const [sort, setSort] = useState<keyof typeof SORTS>('mcap')
  const [q, setQ] = useState('')
  const [count, setCount] = useState(PAGE)
  const dq = useDeferredValue(q.trim().toLowerCase().replace(/^\$/, ''))
  const box = useRef<HTMLInputElement>(null)
  const load = useCallback(() => api<Board>('/api/tokens').then((d) => { setData(d); setErr('') }).catch((e) => setErr(e.message)), [])
  useEffect(() => {
    load()
    const t = setInterval(() => { if (!document.hidden) load() }, 30000)
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); box.current?.focus() } }
    addEventListener('keydown', key)
    return () => { clearInterval(t); removeEventListener('keydown', key) }
  }, [load])
  useEffect(() => setCount(PAGE), [pair, from, sort, dq])
  const rows = useMemo(() => {
    const by = { mcap: (r: Row) => r.mcapUsd ?? 0, new: (r: Row) => r.createdAt ?? 0, vol: (r: Row) => r.vol24 ?? 0, gain: (r: Row) => r.change24 ?? -1e9 }[sort]
    return (data?.rows ?? []).filter((r) => (pair === 'all' || r.quote === pair) && (from === 'all' || r.source === from) && (!dq || `${r.symbol} ${r.name} ${r.mint}`.toLowerCase().includes(dq))).sort((a, b) => by(b) - by(a))
  }, [data, sort, pair, from, dq])
  const hot = useMemo(() => (data?.rows ?? []).filter((r) => (r.mcapUsd ?? 0) > 20000 && (r.liqUsd ?? 0) > 3000 && r.image).sort((a, b) => (b.vol24 ?? 0) - (a.vol24 ?? 0)).slice(0, 5), [data])
  const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q.trim())
  const seg = <T extends string>(label: string, o: Record<T, string>, v: T, set: (x: T) => void) =>
    <div className="seg" role="group" aria-label={label}>{(Object.keys(o) as T[]).map((k) => <button key={k} aria-pressed={v === k} onClick={() => set(k)}>{o[k]}</button>)}</div>
  return <>
    <section className="hero">
      <div className="pitch">
        <h1>Launch coins paired with hard money</h1>
        <p>Buyers pay in ZEC or WBTC. Your trading fees arrive in the same asset, and liquidity locks for good.</p>
        <div className="row"><Link href="/launch" className="btn main">Launch a coin</Link><a href="#board" className="btn">Browse coins</a></div>
      </div>
      {QUOTE_IDS.map((k: QuoteId) => <article key={k} className={`slab ${k}`}>
        <div><span>{QUOTES[k].name} on Solana</span><span className="slab-p">{data ? usd(data.quotes[k].price) : '\u00a0'} <em>{pct(data?.quotes[k].change)}</em></span></div>
        <strong>{k}</strong>
        <div className="slab-a"><Link href={`/launch?pair=${k}`}>Launch with {k}</Link><a href={`https://jup.ag/swap?sell=${SOL_MINT}&buy=${QUOTES[k].mint}`} target="_blank" rel="noopener noreferrer">Get {k}</a></div>
      </article>)}
    </section>
    {(!data || hot.length >= 3) && !err && <section aria-labelledby="th"><h2 id="th">Trending</h2>
      <div className="cards" aria-busy={!data}>{data ? hot.map((r) => <Card key={r.mint} row={r} />) : Array.from({ length: 5 }, (_, i) => <div key={i} className="card wait" />)}</div></section>}
    <section id="board" aria-labelledby="bh">
      <div className="board-h"><h2 id="bh">All coins</h2>{data && <span className="dim">{rows.length.toLocaleString('en-US')} {rows.length === 1 ? 'coin' : 'coins'}</span>}
        <input ref={box} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ticker or address" aria-label="Search coins" /></div>
      <div className="tools">{seg('Paired with', PAIRS, pair, setPair)}{seg('Launched on', FROM, from, setFrom)}
        <label className="sort"><span>Sort by</span><select value={sort} onChange={(e) => setSort(e.target.value as never)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
      {data?.partial && <p className="note">Hardcap launches could not be loaded just now. Open-market coins are still current.</p>}
      {!data && !err && <div className="lines" aria-busy="true" aria-label="Loading coins">{Array.from({ length: 10 }, (_, i) => <div key={i} className="line wait" />)}</div>}
      {!data && err && <div className="empty"><p>{err}</p><button className="btn" onClick={load}>Try again</button></div>}
      {!!rows.length && <ol className="lines">{rows.slice(0, count).map((r, i) => <Line key={r.mint} row={r} n={i + 1} />)}</ol>}
      {data && !rows.length && <div className="empty">
        {isMint ? <><p>That address is not on the board.</p><Link className="btn" href={`/token/${q.trim()}`}>Look it up</Link></>
          : dq ? <p>Nothing matches “{q.trim()}”.</p>
            : from === 'hardcap' ? <><p>{pair === 'all' ? 'Nothing has launched here yet.' : `No ${pair} coin has launched here yet.`} Yours would be the first.</p><Link className="btn main" href={pair === 'all' ? '/launch' : `/launch?pair=${pair}`}>Launch a coin</Link></>
              : <><p>Market data is not available right now.</p><button className="btn" onClick={load}>Try again</button></>}
      </div>}
      {rows.length > count && <button className="btn more" onClick={() => setCount(count + PAGE)}>Show more</button>}
    </section>
  </>
}

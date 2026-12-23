'use client'
import { useWallet } from '@solana/wallet-adapter-react'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import Chart from '@/components/Chart'
import { useConnect } from '@/components/Shell'
import { Keypair } from '@solana/web3.js'
import { Logo, Pair } from '@/components/Tile'
import { QUOTES, SOL_MINT, TOKEN_DECIMALS, type QuoteId, type Row } from '@/lib/config'
import { ago, amt, api, fromUnits, land, pct, seal, short, toTx, units, usd, walletError } from '@/lib/client'

type Detail = { row: Row; about?: { description: string; website: string; twitter: string; telegram: string } | null; curve?: { raised: number; target: number; feePct: number; creator: string; creatorShare: number; full: boolean } }

export default function Token() {
  const { mint } = useParams<{ mint: string }>()
  const [d, setD] = useState<Detail | null>(null)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const load = useCallback(() => api<Detail>(`/api/token/${mint}`).then((x) => { setD(x); setErr('') }).catch((e) => setErr(e.message)), [mint])
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load() }, 10000); return () => clearInterval(t) }, [load])
  if (!d) return <section className="page narrow">{err ? <div className="empty"><p>{err}</p><button className="btn" onClick={load}>Try again</button></div> : <p aria-busy="true">Loading token</p>}</section>
  const { row, curve, about } = d
  const copy = () => navigator.clipboard.writeText(mint).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }).catch(() => {})
  return <section className="page token">
    <div className="tk-h"><Logo src={row.image} symbol={row.symbol} size={64} />
      <div><h1>{row.symbol}</h1><p>{row.name}{row.createdAt ? ` · launched ${ago(row.createdAt)}${ago(row.createdAt) === 'just now' ? '' : ' ago'}` : ''}</p></div>
      <Pair q={row.quote} /><button className="btn small" onClick={copy}>{copied ? 'Copied' : short(mint)}</button></div>
    <dl className="stats">
      <div><dt>Market cap</dt><dd>{usd(row.mcapUsd)}</dd></div><div><dt>24h</dt><dd className={(row.change24 ?? 0) >= 0 ? 'up' : 'down'}>{pct(row.change24) || '–'}</dd></div>
      <div><dt>Price</dt><dd>{usd(row.priceUsd)}</dd></div><div><dt>24h volume</dt><dd>{usd(row.vol24)}</dd></div>
    </dl>
    <div className="tk-g">
      <div>
        {row.pool && <Chart pool={row.pool} mint={mint} />}
        {about?.description && <p className="desc">{about.description}</p>}
        <div className="row links">
          {about?.website && <a href={about.website} target="_blank" rel="noopener noreferrer nofollow">Website</a>}
          {about?.twitter && <a href={about.twitter} target="_blank" rel="noopener noreferrer nofollow">X</a>}
          {about?.telegram && <a href={about.telegram} target="_blank" rel="noopener noreferrer nofollow">Telegram</a>}
          <a href={`https://solscan.io/token/${mint}`} target="_blank" rel="noopener noreferrer">Solscan</a>
          {row.pool && <a href={`https://dexscreener.com/solana/${row.pool}`} target="_blank" rel="noopener noreferrer">DexScreener</a>}
        </div>
        {!curve && <p className="note">This coin was not launched on Hardcap. Its details come from public market data, and Hardcap has not checked them.</p>}
      </div>
      <aside>
        {curve && !row.graduated && <div className="grad"><div className="t-line"><b>{amt(curve.raised, 3)} of {amt(curve.target, 3)} {row.quote}</b><span>{Math.floor((row.progress ?? 0) * 100)}%</span></div>
          <span className="bar"><i style={{ width: `${(row.progress ?? 0) * 100}%` }} /></span><p className="hint">{curve.full ? 'The curve has sold out. Open the Meteora pool to start trading again. Anyone can do it, for about 0.03 SOL in network rent.' : `When the curve fills, its ${row.quote} moves to a Meteora pool with liquidity locked.`}</p>
          {curve.full && <Graduate mint={mint} after={load} />}</div>}
        {curve && !row.graduated ? !curve.full && row.quote && <Trade mint={mint} quote={row.quote} symbol={row.symbol} feePct={curve.feePct} after={load} />
          : <div className="trade"><p>{row.symbol} trades on {row.dex || 'the open market'}.</p>
            <a className="btn main wide" target="_blank" rel="noopener noreferrer" href={`https://jup.ag/swap?sell=${row.quote ? QUOTES[row.quote].mint : SOL_MINT}&buy=${mint}`}>Trade with {row.quote ?? 'SOL'} on Jupiter</a></div>}
        {curve && <dl className="facts"><div><dt>Creator</dt><dd><a href={`https://solscan.io/account/${curve.creator}`} target="_blank" rel="noopener noreferrer">{short(curve.creator)}</a></dd></div>
          <div><dt>Trading fee</dt><dd>{curve.feePct}%</dd></div><div><dt>Mint authority</dt><dd>None</dd></div></dl>}
      </aside>
    </div>
  </section>
}

function Graduate({ mint, after }: { mint: string; after: () => void }) {
  const { publicKey, signTransaction } = useWallet(), connect = useConnect()
  const [busy, setBusy] = useState(''), [msg, setMsg] = useState<{ bad?: boolean; t: string } | null>(null)
  async function go() {
    if (!publicKey) return connect()
    if (!signTransaction) return setMsg({ bad: true, t: 'This wallet cannot sign transactions here.' })
    setMsg(null)
    try {
      setBusy('Preparing'); const r = await api<{ tx: string; keys: string[] }>('/api/tx/graduate', { mint, owner: publicKey.toBase58() })
      setBusy('Approve in your wallet'); const s = await signTransaction(toTx(r.tx))
      setBusy('Opening the pool'); await land([seal(s, r.keys.map((k) => Keypair.fromSecretKey(Uint8Array.from(atob(k), (c) => c.charCodeAt(0)))))])
      setMsg({ t: 'The pool is open on Meteora.' }); after()
    } catch (e) { setMsg({ bad: true, t: walletError(e) }) } finally { setBusy('') }
  }
  return <><button className="btn main wide" disabled={!!busy} onClick={go}>{busy || (publicKey ? 'Open the pool' : 'Connect wallet')}</button>{msg && <p className={msg.bad ? 'err' : 'ok'} role="status">{msg.t}</p>}</>
}

function Trade({ mint, quote, symbol, feePct, after }: { mint: string; quote: QuoteId; symbol: string; feePct: number; after: () => void }) {
  const { publicKey, signTransaction } = useWallet()
  const connect = useConnect()
  const owner = publicKey?.toBase58()
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [v, setV] = useState('')
  const [slip, setSlip] = useState(200)
  const [q, setQ] = useState<{ out: string; min: string; impact: number } | null>(null)
  const [bal, setBal] = useState<{ sol: string; quote: string; token: string } | null>(null)
  const [msg, setMsg] = useState<{ bad?: boolean; t: string } | null>(null)
  const [busy, setBusy] = useState('')
  const inDec = side === 'buy' ? QUOTES[quote].decimals : TOKEN_DECIMALS, outDec = side === 'buy' ? TOKEN_DECIMALS : QUOTES[quote].decimals
  const amount = units(v, inDec), have = bal ? BigInt(side === 'buy' ? bal.quote : bal.token) : null
  const over = have !== null && amount !== null && amount > have
  const refresh = useCallback(() => { if (owner) api<typeof bal>(`/api/balance?owner=${owner}&mint=${mint}&quote=${quote}`).then(setBal).catch(() => {}); else setBal(null) }, [owner, mint, quote])
  useEffect(refresh, [refresh])
  const key = amount && amount > 0n ? String(amount) : ''
  useEffect(() => {
    setQ(null)
    if (!key) return
    let dead = false
    const t = setTimeout(() => api<typeof q>('/api/quote', { mint, side, amount: key, slippageBps: slip }).then((r) => { if (!dead) { setQ(r); setMsg(null) } }).catch((e) => !dead && setMsg({ bad: true, t: e.message })), 300)
    return () => { dead = true; clearTimeout(t) }
  }, [key, side, slip, mint])
  const plain = (n: bigint) => { const s = n.toString().padStart(inDec + 1, '0'); return `${s.slice(0, -inDec)}.${s.slice(-inDec)}`.replace(/\.?0+$/, '') || '0' }
  async function go() {
    if (!owner) return connect()
    if (!signTransaction || !key) return
    setMsg(null)
    try {
      setBusy('Preparing'); const { tx } = await api<{ tx: string }>('/api/tx/swap', { mint, side, amount: key, slippageBps: slip, owner })
      setBusy('Approve in your wallet'); const s = await signTransaction(toTx(tx))
      setBusy('Confirming'); await land([seal(s)])
      setMsg({ t: side === 'buy' ? `Bought ${symbol}.` : `Sold ${symbol}.` }); setV(''); refresh(); after()
    } catch (e) { setMsg({ bad: true, t: walletError(e) }) } finally { setBusy('') }
  }
  return <div className="trade">
    <div className="seg two" role="group" aria-label="Side"><button aria-pressed={side === 'buy'} onClick={() => { setSide('buy'); setV('') }}>Buy</button><button aria-pressed={side === 'sell'} onClick={() => { setSide('sell'); setV('') }}>Sell</button></div>
    <label>You pay, in {side === 'buy' ? quote : symbol}<input inputMode="decimal" value={v} placeholder="0" onChange={(e) => setV(e.target.value.replace(',', '.'))} /></label>
    <div className="quick">{side === 'buy' ? QUOTES[quote].quick.map((x) => <button key={x} onClick={() => setV(x)}>{x}</button>)
      : [25, 50, 75, 100].map((p) => <button key={p} disabled={!have} onClick={() => have && setV(plain((have * BigInt(p)) / 100n))}>{p}%</button>)}</div>
    <dl className="facts">
      <div><dt>You receive</dt><dd>{q ? `${amt(fromUnits(q.out, outDec))} ${side === 'buy' ? symbol : quote}` : '–'}</dd></div>
      <div><dt>Price impact</dt><dd className={q && q.impact > 0.1 ? 'down' : ''}>{q ? `${(q.impact * 100).toFixed(2)}%` : '–'}</dd></div>
      <div><dt>Fee</dt><dd>{feePct}%</dd></div>
      <div><dt><label htmlFor="slip">Max slippage</label></dt><dd><select id="slip" value={slip} onChange={(e) => setSlip(+e.target.value)}>{[50, 100, 200, 500, 1000].map((s) => <option key={s} value={s}>{s / 100}%</option>)}</select></dd></div>
      {have !== null && <div><dt>Balance</dt><dd>{amt(fromUnits(have, inDec))} {side === 'buy' ? quote : symbol}</dd></div>}
    </dl>
    {over && <p className="err">That is more than you hold.{side === 'buy' && <> <a href={`https://jup.ag/swap?sell=${SOL_MINT}&buy=${QUOTES[quote].mint}`} target="_blank" rel="noopener noreferrer">Get {quote}</a></>}</p>}
    {msg && <p className={msg.bad ? 'err' : 'ok'} role="status">{msg.t}</p>}
    <button className="btn main wide" disabled={!!busy || (!!owner && (!key || over || !q))} onClick={go}>{busy || (!owner ? 'Connect wallet' : side === 'buy' ? `Buy ${symbol}` : `Sell ${symbol}`)}</button>
  </div>
}

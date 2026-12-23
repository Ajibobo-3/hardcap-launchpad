'use client'
import { Keypair } from '@solana/web3.js'
import { useWallet } from '@solana/wallet-adapter-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Logo, Pair } from '@/components/Tile'
import { useConnect } from '@/components/Shell'
import { CURVES, CurveId, DESC_MAX, FEES, FeePct, IMAGE_BYTES_MAX, NAME_MAX, QUOTES, QUOTE_IDS, SOL_MINT, SYMBOL_MAX, isQuote, type Prices, type QuoteId } from '@/lib/config'
import { amt, api, fromUnits, land, seal, toTx, units, usd, walletError } from '@/lib/client'

/** Square-crop and shrink until the logo is small enough to live on-chain. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('That file could not be read as an image.')); img.src = url })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    if (!side) throw new Error('That file could not be read as an image.')
    for (const px of [128, 112, 96, 80, 64, 48]) {
      const c = document.createElement('canvas'); c.width = c.height = px
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'; g.fillRect(0, 0, px, px); g.imageSmoothingQuality = 'high'
      g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, px, px)
      for (const q of [0.8, 0.65, 0.5, 0.35]) for (const t of ['image/webp', 'image/jpeg']) {
        const d = c.toDataURL(t, q)
        if (d.startsWith(`data:${t}`) && (d.length - d.indexOf(',') - 1) * 0.75 <= IMAGE_BYTES_MAX) return d
      }
    }
    throw new Error('That image is too detailed to store on-chain. Try a simpler one.')
  } finally { URL.revokeObjectURL(url) }
}

export default function Launch() {
  const { publicKey, signAllTransactions } = useWallet()
  const connect = useConnect()
  const [f, setF] = useState({ name: '', symbol: '', description: '', website: '', twitter: '', telegram: '' })
  const [image, setImage] = useState('')
  const [quote, setQuote] = useState<QuoteId>('ZEC')
  const [curve, setCurve] = useState<CurveId>('standard')
  const [fee, setFee] = useState<FeePct>(1)
  const [buy, setBuy] = useState('')
  const [prices, setPrices] = useState<Prices | null>(null)
  const [bal, setBal] = useState<{ sol: string; quote: string } | null>(null)
  const [step, setStep] = useState('')
  const [err, setErr] = useState('')
  const [done, setDone] = useState('')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  useEffect(() => {
    const p = new URLSearchParams(location.search).get('pair'); if (isQuote(p)) setQuote(p)
    api<{ quotes: Prices }>('/api/tokens').then((d) => setPrices(d.quotes)).catch(() => {})
  }, [])
  const owner = publicKey?.toBase58()
  useEffect(() => {
    setBal(null); if (!owner) return
    let dead = false
    api<typeof bal>(`/api/balance?owner=${owner}&quote=${quote}`).then((b) => { if (!dead) setBal(b) }).catch(() => {})
    return () => { dead = true }
  }, [owner, quote])
  const Q = QUOTES[quote], rate = prices?.[quote].price
  const inUsd = (n: number) => (rate ? usd(n * rate) : `${n} ${quote}`)

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (!publicKey) return connect()
    if (!signAllTransactions) return setErr('This wallet cannot sign a launch. Try Phantom, Solflare or Backpack.')
    const amount = buy ? units(buy, Q.decimals) : 0n
    if (amount === null) return setErr('Enter the first buy as a number, such as 0.25.')
    if (bal && amount > BigInt(bal.quote)) return setErr(`Your first buy is larger than your ${quote} balance.`)
    if (bal && Number(bal.sol) < 0.04e9) return setErr('You need about 0.04 SOL to cover network costs.')
    try {
      setStep('Preparing your launch')
      const mint = Keypair.generate(), config = Keypair.generate()
      const r = await api<{ txs: { kind: string; tx: string }[] }>('/api/tx/launch', {
        creator: owner, mint: mint.publicKey.toBase58(), config: config.publicKey.toBase58(), quote, curve, fee, buy: buy || 0, meta: { ...f, image },
      })
      setStep('Approve in your wallet')
      const signed = await signAllTransactions(r.txs.map((t) => toTx(t.tx)))
      const raw = signed.map((t, i) => ({ kind: r.txs[i].kind, tx: seal(t, [mint, config]) }))
      const of = (k: string) => raw.filter((x) => x.kind === k).map((x) => x.tx)
      if (of('config').length) { setStep('Setting up the curve'); await land(of('config')) }
      setStep('Storing the logo and details on-chain'); await land(of('meta'))
      setStep('Creating the token'); await land(of('pool'))
      setDone(mint.publicKey.toBase58())
    } catch (x) { setErr(walletError(x)) } finally { setStep('') }
  }

  if (done) return <section className="page narrow done">
    <h1>${f.symbol.toUpperCase()} is live</h1><p>It is trading on its bonding curve now. Your fees collect in {quote} on the Earnings page.</p>
    <p className="mono">{done}</p>
    <div className="row"><Link className="btn main" href={`/token/${done}`}>Open coin page</Link><Link className="btn" href="/earnings">Go to Earnings</Link></div>
  </section>

  const c = Q.curves[curve]
  return <section className="page">
    <h1>Launch a coin</h1>
    <form className="launch" onSubmit={submit}>
      <div className="fields">
        <fieldset><legend>Pair with</legend><div className="opts two">{QUOTE_IDS.map((k) => (
          <label key={k} className={`opt q ${k}`}><input type="radio" name="quote" checked={quote === k} disabled={!!step} onChange={() => { setQuote(k); setBuy(''); setErr('') }} /><b>{k}</b><span>{QUOTES[k].name}{prices?.[k].price ? `, ${usd(prices[k].price)}` : ''}</span></label>))}</div></fieldset>
        <div className="id">
          <label className="pic">{image ? <>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={image} alt="Your logo as it will appear" /></> : <span>Add logo</span>}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { const x = e.target.files?.[0]; if (x) shrink(x).then((d) => { setImage(d); setErr('') }).catch((y) => setErr(y.message)) }} /></label>
          <div>
            <label>Name<input required maxLength={NAME_MAX} value={f.name} onChange={set('name')} autoComplete="off" /></label>
            <label>Ticker<input required maxLength={SYMBOL_MAX} pattern="[A-Za-z0-9]+" title="Letters and numbers only" value={f.symbol} onChange={set('symbol')} autoComplete="off" autoCapitalize="characters" style={{ textTransform: 'uppercase' }} /></label>
          </div>
        </div>
        <p className="hint">The logo is resized to fit and stored on Solana, so it needs no image host. Leave it empty for a generated one.</p>
        <label>Description <small>optional</small><textarea rows={3} maxLength={DESC_MAX} value={f.description} onChange={set('description')} /></label>
        <details><summary>Links</summary>
          <label>Website<input inputMode="url" value={f.website} onChange={set('website')} placeholder="example.com" /></label>
          <label>X<input inputMode="url" value={f.twitter} onChange={set('twitter')} placeholder="x.com/yourtoken" /></label>
          <label>Telegram<input inputMode="url" value={f.telegram} onChange={set('telegram')} placeholder="t.me/yourtoken" /></label>
        </details>
        <fieldset><legend>Curve</legend><div className="opts">{(Object.keys(CURVES) as CurveId[]).map((k) => (
          <label key={k} className="opt"><input type="radio" name="curve" checked={curve === k} onChange={() => setCurve(k)} /><b>{CURVES[k].label}</b><span>{inUsd(Q.curves[k].start)} to {inUsd(Q.curves[k].end)}</span><small>{CURVES[k].note}</small></label>))}</div></fieldset>
        <fieldset><legend>Trading fee</legend><div className="opts two">{FEES.map((k) => (
          <label key={k} className="opt"><input type="radio" name="fee" checked={fee === k} onChange={() => setFee(k)} /><b>{k}%</b><span>on every buy and sell, paid in {quote}</span></label>))}</div></fieldset>
        <label>Your first buy, in {quote} <small>optional</small><input inputMode="decimal" value={buy} onChange={(e) => setBuy(e.target.value.replace(',', '.'))} placeholder="0" /></label>
        <p className="hint">It goes through in the same transaction as creation, so no one can buy ahead of you.{bal && ` You have ${amt(fromUnits(bal.quote, Q.decimals), 8)} ${quote}.`} <a href={`https://jup.ag/swap?sell=${SOL_MINT}&buy=${Q.mint}`} target="_blank" rel="noopener noreferrer">Get {quote}</a></p>
      </div>
      <aside className="sum">
        <div className="prev"><Logo src={image || null} symbol={f.symbol || '?'} size={64} /><div><b>{f.symbol.toUpperCase() || 'TICKER'}</b><span className="dim">{f.name || 'Coin name'}</span></div><Pair q={quote} /></div>
        <dl>
          <div><dt>Supply</dt><dd>1 billion, fixed</dd></div>
          <div><dt>Starting market cap</dt><dd>{c.start} {quote}</dd></div>
          <div><dt>Graduates at</dt><dd>{c.end} {quote}</dd></div>
          <div><dt>Liquidity</dt><dd>Locked permanently</dd></div>
          <div><dt>Network cost</dt><dd>about 0.03 SOL</dd></div>
        </dl>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn main wide" disabled={!!step}>{step || (publicKey ? `Launch with ${quote}` : 'Connect wallet')}</button>
        <p className="hint">Name, ticker, logo and terms cannot be changed after launch.</p>
      </aside>
    </form>
  </section>
}

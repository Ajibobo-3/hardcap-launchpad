'use client'
import { useWallet } from '@solana/wallet-adapter-react'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { useConnect } from '@/components/Shell'
import { Logo, Pair } from '@/components/Tile'
import type { Prices, Row } from '@/lib/config'
import { amt, api, land, seal, toTx, usd, walletError } from '@/lib/client'
type E = { quotes: Prices; items: { row: Row; claimable: number }[] }
export default function Earnings() {
  const { publicKey, signTransaction } = useWallet(), owner = publicKey?.toBase58(), connect = useConnect()
  const [d, setD] = useState<E | null>(null), [msg, setMsg] = useState<{ bad?: boolean; t: string } | null>(null), [busy, setBusy] = useState('')
  const load = useCallback(() => { if (owner) api<E>(`/api/earnings?owner=${owner}`).then(setD).catch((e) => setMsg({ bad: true, t: e.message })) }, [owner])
  useEffect(() => { setD(null); setMsg(null); load() }, [load])
  async function claim({ mint, symbol: sym, quote }: Row) {
    if (!signTransaction) return
    setBusy(mint); setMsg(null)
    try {
      const { tx } = await api<{ tx: string }>('/api/tx/claim', { mint, owner })
      await land([seal(await signTransaction(toTx(tx)))]); setMsg({ t: `Claimed your ${sym} fees in ${quote}.` }); load()
    } catch (e) { setMsg({ bad: true, t: walletError(e) }) } finally { setBusy('') }
  }
  const total = d?.items.reduce((s, i) => s + i.claimable * (d.quotes[i.row.quote!].price ?? 0), 0) ?? 0
  return <section className="page narrow"><h1>Earnings</h1>
    {!owner ? <><p>Connect the wallet you launched with to see and claim your trading fees.</p><button className="btn main" onClick={connect}>Connect wallet</button></>
      : !d ? (!msg && <p aria-busy="true">Loading your launches</p>)
        : !d.items.length ? <div className="empty"><p>This wallet has not launched a coin on Hardcap.</p><Link className="btn main" href="/launch">Launch a coin</Link></div>
          : <><p className="total"><b>{usd(total)}</b> ready to claim, paid in ZEC and WBTC</p>
            <ul className="claims">{d.items.map(({ row, claimable }) => <li key={row.mint}><Logo src={row.image} symbol={row.symbol} /><Link href={`/token/${row.mint}`}><b>{row.symbol}</b><span>{amt(claimable)} {row.quote}</span></Link><Pair q={row.quote} />
              <button className="btn small" disabled={!claimable || !!busy} onClick={() => claim(row)}>{busy === row.mint ? 'Claiming' : 'Claim'}</button></li>)}</ul>
            <p className="hint">Fees earned after graduation come from your locked position on Meteora, and are claimed there.</p></>}
    {msg && <p className={msg.bad ? 'err' : 'ok'} role="status">{msg.t}</p>}
  </section>
}

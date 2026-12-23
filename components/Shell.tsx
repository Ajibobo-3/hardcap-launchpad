'use client'
import { ConnectionProvider, WalletProvider, useWallet } from '@solana/wallet-adapter-react'
import { WalletReadyState } from '@solana/wallet-adapter-base'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { short } from '@/lib/client'

const Ctx = createContext<() => void>(() => {})
export const useConnect = () => useContext(Ctx)

export default function Shell({ children }: { children: React.ReactNode }) {
  const wallets = useMemo(() => [], []) // Phantom, Solflare, Backpack and others register themselves
  return (
    <ConnectionProvider endpoint="https://api.mainnet-beta.solana.com">
      <WalletProvider wallets={wallets} autoConnect><Frame>{children}</Frame></WalletProvider>
    </ConnectionProvider>
  )
}

function Frame({ children }: { children: React.ReactNode }) {
  const dlg = useRef<HTMLDialogElement>(null)
  const { wallets, select, publicKey, connected, connecting, disconnect } = useWallet()
  const [here, setHere] = useState('')
  const [mounted, setMounted] = useState(false) // wallet state only exists in the browser
  useEffect(() => { setMounted(true); setPhone(matchMedia('(pointer: coarse)').matches) }, [])
  const [phone, setPhone] = useState(false)
  const path = usePathname()
  const open = () => { setHere(location.href); dlg.current?.showModal() }
  useEffect(() => { if (connected) dlg.current?.close() }, [connected])
  const ready = (mounted ? wallets : []).filter((w) => w.readyState === WalletReadyState.Installed)
  const link = (h: string, t: string) => <Link href={h} aria-current={path === h ? 'page' : undefined}>{t}</Link>
  return (
    <Ctx.Provider value={open}>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <Link href="/" className="logo" aria-label="Hardcap home"><svg viewBox="0 0 40 36" width="32" height="29" aria-hidden><path d="M0 0h40v7H0z" fill="#F1EEE2"/><path d="M0 13h17v23H0z" fill="#F4B728"/><path d="M23 13h17v23H23z" fill="#FF8A1F"/></svg><span>Hardcap</span></Link>
        <nav aria-label="Main">{link('/launch', 'Launch')}{link('/earnings', 'Earnings')}{link('/how', 'How it works')}</nav>
        <button className="btn small" onClick={open}>{!mounted ? 'Connect' : publicKey ? short(publicKey.toBase58()) : connecting ? 'Connecting' : 'Connect'}</button>
      </header>
      <main id="main">{children}</main>
      <footer>
        <p>Hardcap is an independent interface to Meteora’s bonding curve program on Solana. It never holds your funds. It is not affiliated with Zcash, Bitcoin or WBTC. Most new coins lose all of their value.</p>
        <nav aria-label="Footer">{link('/', 'Coins')}{link('/launch', 'Launch')}{link('/earnings', 'Earnings')}{link('/how', 'How it works')}</nav>
      </footer>
      <dialog ref={dlg} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close() }} aria-labelledby="wt">
        <div className="sheet">
          <h2 id="wt">{mounted && publicKey ? "Your wallet" : "Connect a wallet"}</h2>
          {mounted && publicKey ? <>
            <p className="mono">{publicKey.toBase58()}</p>
            <button className="btn wide" onClick={() => { disconnect(); dlg.current?.close() }}>Disconnect</button>
          </> : ready.length ? ready.map((w) => (
            <button key={w.adapter.name} className="wallet" onClick={() => select(w.adapter.name)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={w.adapter.icon} alt="" width={28} height={28} />{w.adapter.name}
            </button>
          )) : !phone ? <>
            <p>No Solana wallet was found in this browser. Install one, then reload this page.</p>
            <a className="wallet" href="https://phantom.com/download" target="_blank" rel="noopener noreferrer">Get Phantom</a>
            <a className="wallet" href="https://solflare.com/download" target="_blank" rel="noopener noreferrer">Get Solflare</a>
          </> : <>
            <p>No Solana wallet was found in this browser. Open Hardcap inside your wallet’s browser:</p>
            <a className="wallet" href={`https://phantom.app/ul/browse/${encodeURIComponent(here)}?ref=${encodeURIComponent(here)}`}>Open in Phantom</a>
            <a className="wallet" href={`https://solflare.com/ul/v1/browse/${encodeURIComponent(here)}?ref=${encodeURIComponent(here)}`}>Open in Solflare</a>
          </>}
          <button className="btn ghost wide" onClick={() => dlg.current?.close()}>Close</button>
        </div>
      </dialog>
    </Ctx.Provider>
  )
}

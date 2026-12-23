import type { Metadata } from 'next'
import { CURVES, QUOTES, QUOTE_IDS, type CurveId } from '@/lib/config'
export const metadata: Metadata = { title: 'How it works' }
export default function How() {
  const cut = !!process.env.PLATFORM_FEE_WALLET
  return <article className="page narrow prose"><h1>How it works</h1>
    <h2>Two pairs, both on Solana</h2><p>Every coin here trades against one asset: ZEC or WBTC. The creator picks at launch and it cannot be changed. ZEC is Zcash bridged through OmniBridge. WBTC is Wrapped Bitcoin bridged through Wormhole. Both are ordinary Solana tokens, so balances and trades are public, without Zcash’s shielding.</p>
    <div className="scroll"><table><thead><tr><th>Asset</th><th>Solana address</th></tr></thead><tbody>{QUOTE_IDS.map((q) => <tr key={q}><td>{q}</td><td><a className="mono" href={`https://solscan.io/token/${QUOTES[q].mint}`} target="_blank" rel="noopener noreferrer">{QUOTES[q].mint}</a></td></tr>)}</tbody></table></div>
    <h2>Launching</h2><p>You create a coin with a fixed supply of 1 billion. All of it goes to a bonding curve, and no one can mint more. The price rises as people buy and falls as they sell.</p>
    <table><thead><tr><th>Curve</th>{QUOTE_IDS.map((q) => <th key={q}>Market cap in {q}</th>)}</tr></thead><tbody>{(Object.keys(CURVES) as CurveId[]).map((c) => <tr key={c}><td>{CURVES[c].label}</td>{QUOTE_IDS.map((q) => <td key={q}>{QUOTES[q].curves[c].start} to {QUOTES[q].curves[c].end}</td>)}</tr>)}</tbody></table>
    <h2>Graduating</h2><p>When the curve sells out, trading pauses until its ZEC or WBTC and the remaining coins move to a Meteora pool. That liquidity is locked permanently. Anyone can open the pool with one button on the coin’s page and pays only the network rent, about 0.03 SOL.</p>
    <h2>Fees</h2><p>Each trade pays the 1% or 2% fee its creator chose, in the paired asset. The creator receives {cut ? '40%' : '80%'} of it. {cut && 'Hardcap receives 40%, and '}Meteora’s protocol takes 20%.</p>
    <h2>Logos and details</h2><p>Your logo, description and links are written to Solana in memo transactions, and the coin points to a fingerprint of them. They cannot be swapped out later.</p>
    <h2>Risks</h2><p>Most new coins lose all of their value. Bridges, custodians and smart contracts can fail. Anyone can launch a coin here, using any name, so check the address before you buy. Nothing on this site is financial advice.</p>
  </article>
}

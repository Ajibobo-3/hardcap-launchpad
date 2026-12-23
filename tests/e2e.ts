import assert from 'node:assert/strict'
import { Keypair, PublicKey, Transaction } from '@solana/web3.js'
import { start } from './localnet'
import * as ch from '../lib/server/chain'
import { connection } from '../lib/server/rpc'
import { CURVES, QUOTES, QUOTE_IDS, type QuoteId } from '../lib/config'

const net = start()
const send = async (b64: string, ...signers: Keypair[]) => {
  const t = Transaction.from(Buffer.from(b64, 'base64'))
  const need = new Set(t.signatures.map((s) => s.publicKey.toBase58()))
  t.partialSign(...signers.filter((s) => need.has(s.publicKey.toBase58())))
  const raw = t.serialize(); assert(raw.length <= 1232, 'tx too big ' + raw.length)
  return connection().sendRawTransaction(raw)
}
const image = 'data:image/webp;base64,' + Buffer.alloc(2600, 7).toString('base64')
const NAME = 'Hardcap Tést Coin Longest Name!'
async function launch(creator: Keypair, quote: QuoteId, curve: string, fee: number, buy: number) {
  const mint = Keypair.generate(), config = Keypair.generate()
  const r = await ch.buildLaunch({ creator: creator.publicKey.toBase58(), mint: mint.publicKey.toBase58(), config: config.publicKey.toBase58(), quote, curve, fee, buy,
    meta: { name: NAME, symbol: 'hardtest12', description: 'é'.repeat(200), image, website: 'example.com', twitter: 'https://x.com/a', telegram: '' } }, 'https://hardcap-launchpad-long-preview-name.vercel.app')
  for (const t of r.txs) await send(t.tx, creator, mint, config)
  await ch.listLaunches(true)
  return { mint: mint.publicKey.toBase58(), r }
}
const near = (a: number, b: number, what: string) => assert(Math.abs(a / b - 1) < 0.01, `${what}: ${a} vs ${b}`)

async function flow(q: QuoteId) {
  const a = Keypair.generate(), b = Keypair.generate(), c = Keypair.generate()
  for (const k of [a, b, c]) net.fund(k.publicKey, 2000)
  const A = a.publicKey.toBase58(), cv = QUOTES[q].curves
  for (const k of Object.keys(CURVES) as (keyof typeof CURVES)[]) for (const f of [1, 2]) {
    const x = await launch(a, q, k, f, 0); assert(x.r.needsConfig, `${q} ${k} ${f} must not reuse another pair's config`)
    const p = (await ch.findPool(x.mint))!; assert.equal(p.quote, q); near(ch.priceIn(q, p.state.sqrtPrice) * 1e9, cv[k].start, 'start cap')
  }
  for (const fee of [1, 2]) {
    const one = await launch(b, q, 'standard', fee, cv.standard.start / 100)
    assert(!one.r.needsConfig, 'later launches reuse the config')
    let p = (await ch.findPool(one.mint))!
    const meta = await ch.readMeta(new PublicKey(one.mint), p.launch.hash)
    assert.equal(meta?.image, image); assert.equal(meta?.name, NAME); assert.equal(meta?.symbol, 'HARDTEST12')
    const amount = String(Math.round(cv.standard.start * 1e8 / 10))
    const quote = await ch.getQuote(one.mint, 'buy', amount, 100)
    const bal = async (m: string) => (await connection().getParsedTokenAccountsByOwner(a.publicKey, { mint: new PublicKey(m) })).value.reduce((s, x) => s + BigInt(x.account.data.parsed.info.tokenAmount.amount), 0n)
    await send(await ch.buildSwap(one.mint, 'buy', amount, 100, A), a)
    assert.equal(String(await bal(one.mint)), quote.out, 'the quote is what lands')
    await assert.rejects(ch.buildGraduate(one.mint, A), /not sold out/)
    await send(await ch.buildSwap(one.mint, 'sell', String(BigInt(quote.out)), 100, A), a)
    assert.equal(await bal(one.mint), 0n, 'can sell everything')
    await assert.rejects(ch.buildClaim(one.mint, A), /Only the creator/)
    await send(await ch.buildClaim(one.mint, b.publicKey.toBase58()), b)
    p = (await ch.findPool(one.mint))!; assert(p.state.creatorQuoteFee.isZero(), 'fees claimed')
    const before = await bal(QUOTES[q].mint)
    await send(await ch.buildSwap(one.mint, 'buy', '90000000000', 100, A), a) // oversized last buy
    const spent = Number(before - await bal(QUOTES[q].mint)) / 1e8
    p = (await ch.findPool(one.mint))!; assert.equal(ch.progressOf(p.state, p.config), 1)
    assert(spent < cv.standard.end, 'last buy only takes what the curve needs')
    near(ch.priceIn(q, p.state.sqrtPrice) * 1e9, cv.standard.end, 'graduation cap')
    await assert.rejects(ch.getQuote(one.mint, 'buy', '1000', 100), /graduated/)
    const sol = await connection().getBalance(c.publicKey)
    const g = await ch.buildGraduate(one.mint, c.publicKey.toBase58())
    await send(g.tx, c, ...g.keys.map((k) => Keypair.fromSecretKey(Buffer.from(k, 'base64'))))
    p = (await ch.findPool(one.mint))!; assert(p.state.isMigrated, 'graduated')
    await assert.rejects(ch.buildGraduate(one.mint, A), /already graduated/)
    console.log(`${q} ${fee}%: raised ${Number(p.config.migrationQuoteThreshold) / 1e8} ${q}, graduation cost ${(sol - await connection().getBalance(c.publicKey)) / 1e9} SOL`)
  }
}
async function main() {
  for (const q of QUOTE_IDS) await flow(q)
  const all = await ch.poolsFor(await ch.listLaunches(true))
  assert.equal(all.length, 16); assert.equal(all.filter((p) => p.quote === 'WBTC').length, 8)
  await assert.rejects(ch.buildLaunch({ creator: ch.VAULT.toBase58(), mint: ch.VAULT.toBase58(), config: ch.VAULT.toBase58(), quote: 'SOL' }, 'https://x.y'), /ZEC or WBTC/)
  console.log('ALL PASSED'); process.exit(0)
}
main().catch((e) => { console.error(e); process.exit(1) })

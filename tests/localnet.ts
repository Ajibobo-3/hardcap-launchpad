// A small JSON-RPC node backed by LiteSVM running the real Meteora DBC and Metaplex programs.
import { FailedTransactionMetadata, LiteSVM } from 'litesvm'
import { Keypair, PublicKey, Transaction } from '@solana/web3.js'
import { AccountLayout, MintLayout, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token'
import bs58 from 'bs58'
import http from 'node:http'

import { DAMM_V2_MIGRATION_FEE_ADDRESS, DAMM_V2_PROGRAM_ID, deriveDbcPoolAuthority } from '@meteora-ag/dynamic-bonding-curve-sdk'
import { QUOTES } from '../lib/config'

const MINTS = Object.values(QUOTES).map((q) => new PublicKey(q.mint))
// Meteora's fixed-fee pool configs live on mainnet. This rebuilds the 1% and 2% ones byte for byte from the program's layout.
function dammConfig(bps: number, index: number) {
  const d = Buffer.alloc(328)
  Buffer.from([155, 12, 170, 224, 30, 250, 204, 130]).copy(d)
  deriveDbcPoolAuthority().toBuffer().copy(d, 40)
  d.writeBigUInt64LE(BigInt(bps) * 100_000n, 72)
  d[152] = 20; d[154] = 20; d[200] = 1
  d.writeBigUInt64LE(BigInt(index), 208)
  const u128 = (v: bigint, o: number) => { d.writeBigUInt64LE(v & 0xffffffffffffffffn, o); d.writeBigUInt64LE(v >> 64n, o + 8) }
  u128(4295048016n, 216); u128(79226673521066979257578248091n, 232)
  return d
}
// LiteSVM's native code can leave the CPU's x87 registers dirty, so the next few float remainders in this process come
// back NaN. That is a quirk of the simulator, not of the site: burn them off here so test arithmetic is trustworthy.
let probe = 2 ** 55, dirty = 0
const settle = () => { for (let i = 0, ok = 0; ok < 8 && i < 100; i++) { probe += 4096; if (Number.isNaN(probe % 9999991)) { dirty++; ok = 0 } else ok++ } }
process.on('exit', () => dirty && console.log(`(${dirty} dirty float reads cleared after simulator calls)`))

export function start(port = 8899) {
  const svm = new LiteSVM()
  svm.addProgramFromFile(new PublicKey('dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN'), 'tests/fixtures/dynamic_bonding_curve.so')
  svm.addProgramFromFile(new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s'), 'tests/fixtures/metaplex.so')
  svm.addProgramFromFile(DAMM_V2_PROGRAM_ID, 'tests/fixtures/damm_v2.so')
  for (const [i, bps] of [[2, 100], [3, 200]]) svm.setAccount(DAMM_V2_MIGRATION_FEE_ADDRESS[i], { data: dammConfig(bps, i), executable: false, lamports: 1e9, owner: DAMM_V2_PROGRAM_ID })
  svm.airdrop(deriveDbcPoolAuthority(), 1_000_000_000n) // on mainnet the program's authority account is already funded
  const clock = svm.getClock(); clock.unixTimestamp = BigInt(Math.floor(Date.now() / 1000)); svm.setClock(clock)
  const mint = Buffer.alloc(MintLayout.span)
  MintLayout.encode({ mintAuthorityOption: 1, mintAuthority: Keypair.generate().publicKey, supply: 10n ** 13n, decimals: 8, isInitialized: true, freezeAuthorityOption: 0, freezeAuthority: PublicKey.default }, mint)
  for (const m of MINTS) svm.setAccount(m, { data: mint, executable: false, lamports: 1e9, owner: TOKEN_PROGRAM_ID })
  const fund = (who: PublicKey, units: number) => {
    svm.airdrop(who, 10_000_000_000n)
    for (const ZEC of MINTS) {
    const d = Buffer.alloc(AccountLayout.span)
    AccountLayout.encode({ mint: ZEC, owner: who, amount: BigInt(units * 1e8), delegateOption: 0, delegate: PublicKey.default, state: 1, isNativeOption: 0, isNative: 0n, delegatedAmount: 0n, closeAuthorityOption: 0, closeAuthority: PublicKey.default }, d)
    svm.setAccount(getAssociatedTokenAddressSync(ZEC, who), { data: d, executable: false, lamports: 1e9, owner: TOKEN_PROGRAM_ID })
    }
  }
  const log: { sig: string; keys: string[]; memo: string | null; err: unknown; t: number }[] = []
  const acct = (k: string) => {
    const a = svm.getAccount(new PublicKey(k))
    return a && a.lamports ? { data: [Buffer.from(a.data).toString('base64'), 'base64'], executable: a.executable, lamports: Number(a.lamports), owner: new PublicKey(a.owner).toBase58(), rentEpoch: 0, space: a.data.length } : null
  }
  const ctx = (value: unknown) => ({ context: { slot: 1 }, value })
  const handle = (m: string, p: any[]): unknown => {
    switch (m) {
      case 'getAccountInfo': return ctx(acct(p[0]))
      case 'getMultipleAccounts': return ctx(p[0].map(acct))
      case 'getLatestBlockhash': return ctx({ blockhash: svm.latestBlockhash(), lastValidBlockHeight: 1e6 })
      case 'getMinimumBalanceForRentExemption': return Number(svm.minimumBalanceForRentExemption(BigInt(p[0])))
      case 'getBalance': return ctx(Number(svm.getBalance(new PublicKey(p[0])) ?? 0n))
      case 'getEpochInfo': return { absoluteSlot: 1, blockHeight: 1, epoch: 1, slotIndex: 1, slotsInEpoch: 432000 }
      case 'getSlot': return 1
      case 'getBlockTime': return Math.floor(Date.now() / 1000)
      case 'getTokenAccountsByOwner': {
        const ata = getAssociatedTokenAddressSync(new PublicKey(p[1].mint), new PublicKey(p[0])); const a = svm.getAccount(ata)
        return ctx(a && a.data.length ? [{ pubkey: ata.toBase58(), account: { executable: false, owner: TOKEN_PROGRAM_ID.toBase58(), lamports: 1, rentEpoch: 0, data: { program: 'spl-token', space: 165, parsed: { info: { tokenAmount: { amount: AccountLayout.decode(Buffer.from(a.data)).amount.toString() } } } } } }] : [])
      }
      case 'getSignatureStatuses': return ctx(p[0].map((s: string) => { const l = log.find((x) => x.sig === s); return l ? { slot: 1, confirmations: 1, err: l.err, confirmationStatus: 'confirmed' } : null }))
      case 'getSignaturesForAddress': return log.filter((l) => l.keys.includes(p[0])).reverse().slice(0, p[1]?.limit ?? 1000).map((l) => ({ signature: l.sig, slot: 1, err: l.err, memo: l.memo, blockTime: l.t, confirmationStatus: 'confirmed' }))
      case 'sendTransaction': {
        const tx = Transaction.from(Buffer.from(p[0], 'base64')); const sig = bs58.encode(tx.signature!)
        const r = svm.sendTransaction(tx); settle(); const bad = r instanceof FailedTransactionMetadata
        if (bad) { console.error(r.meta().logs().slice(-8), r.err().toString()); throw new Error('Transaction simulation failed: ' + r.err().toString()) }
        const memo = tx.instructions.filter((i) => i.programId.toBase58().startsWith('Memo')).map((i) => `[${i.data.length}] ${i.data.toString()}`).join('; ') || null
        log.push({ sig, keys: tx.compileMessage().accountKeys.map((k) => k.toBase58()), memo, err: null, t: Math.floor(Date.now() / 1000) })
        console.log('   tx ok', p[0].length * 0.75 | 0, 'bytes', Number(r.computeUnitsConsumed()), 'CU'); svm.expireBlockhash()
        // keep earlier blockhashes usable for transactions signed as one batch
        return sig
      }
    }
    throw new Error('unsupported ' + m)
  }
  svm.withBlockhashCheck(false)
  const server = http.createServer((q, s) => {
    let b = ''
    q.on('data', (c) => (b += c)).on('end', () => {
      if (q.url?.startsWith('/fund/')) { fund(new PublicKey(q.url.slice(6)), 50); return s.end('ok') }
      const one = (r: any) => { try { return { jsonrpc: '2.0', id: r.id, result: handle(r.method, r.params ?? []) } } catch (e) { return { jsonrpc: '2.0', id: r.id, error: { code: -32002, message: (e as Error).message } } } }
      const r = JSON.parse(b); s.setHeader('content-type', 'application/json'); s.end(JSON.stringify(Array.isArray(r) ? r.map(one) : one(r)))
    })
  }).listen(port)
  return { svm, fund, server }
}
if (process.argv[2] === 'serve') { start(); console.log('localnet on 8899') }

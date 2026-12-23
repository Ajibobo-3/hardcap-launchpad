import {
  ActivationType, BaseFeeMode, CollectFeeMode, DynamicBondingCurveClient,
  MigrationFeeOption, MigrationOption, SwapMode, TokenAuthorityOption,
  TokenDecimal, TokenType, buildCurveWithMarketCap, createDbcProgram, deriveDbcPoolAddress,
  getCurrentPoint, getPriceFromSqrtPrice, getSwapQuoteTransferFees,
} from '@meteora-ag/dynamic-bonding-curve-sdk'
import {
  ComputeBudgetProgram, Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction,
} from '@solana/web3.js'
import BN from 'bn.js'
import { createHash } from 'node:crypto'
import {
  CURVES, CurveId, DESC_MAX, FEES, FeePct, IMAGE_BYTES_MAX, NAME_MAX, SUPPLY, SYMBOL_MAX,
  QUOTES, QuoteId, TOKEN_DECIMALS, isQuote, quoteByMint,
} from '../config'
import { connection } from './rpc'

const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
const SYS = SystemProgram.programId

// Addresses nobody holds a key for. REGISTRY indexes launches; VAULT marks Hardcap configs and
// receives rounding leftovers, which are therefore out of circulation for good.
export const REGISTRY = PublicKey.findProgramAddressSync([Buffer.from('hardcap-registry-v1')], SYS)[0]
export const VAULT = PublicKey.findProgramAddressSync([Buffer.from('hardcap-vault-v1')], SYS)[0]
const metaKey = (mint: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from('hardcap-meta-v1'), mint.toBuffer()], SYS)[0]

export class UserError extends Error {}

export const client = (c: Connection = connection()) => new DynamicBondingCurveClient(c, 'confirmed')

const platformWallet = () => {
  const w = process.env.PLATFORM_FEE_WALLET?.trim()
  return w ? new PublicKey(w) : null
}

export function curveConfig(quote: QuoteId, curve: CurveId, fee: FeePct) {
  const c = QUOTES[quote].curves[curve]
  const share = platformWallet() ? 50 : 100 // creator's share of trading fees
  const bps = fee * 100
  const params = buildCurveWithMarketCap({
    token: {
      tokenType: TokenType.SPLToken,
      tokenBaseDecimal: TOKEN_DECIMALS as TokenDecimal,
      tokenQuoteDecimal: QUOTES[quote].decimals as TokenDecimal,
      tokenAuthorityOption: TokenAuthorityOption.Immutable,
      totalTokenSupply: SUPPLY,
      leftover: 0,
    },
    fee: {
      baseFeeParams: {
        baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
        feeSchedulerParam: { startingFeeBps: bps, endingFeeBps: bps, numberOfPeriod: 0, totalDuration: 0 },
      },
      dynamicFeeEnabled: false,
      collectFeeMode: CollectFeeMode.QuoteToken,
      creatorTradingFeePercentage: share,
      poolCreationFee: 0,
      enableFirstSwapWithMinFee: false,
    },
    migration: {
      migrationOption: MigrationOption.MET_DAMM_V2,
      migrationFeeOption: fee === 1 ? MigrationFeeOption.FixedBps100 : MigrationFeeOption.FixedBps200,
      migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
    },
    // All graduated liquidity is locked forever. Only its fees can be claimed.
    liquidityDistribution: {
      partnerLiquidityPercentage: 0,
      partnerPermanentLockedLiquidityPercentage: 100 - share,
      creatorLiquidityPercentage: 0,
      creatorPermanentLockedLiquidityPercentage: share,
    },
    lockedVesting: {
      totalLockedVestingAmount: 0, numberOfVestingPeriod: 0, cliffUnlockAmount: 0,
      totalVestingDuration: 0, cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
    initialMarketCap: c.start,
    migrationMarketCap: c.end,
  })
  return { params, feeClaimer: platformWallet() ?? VAULT, share }
}

/* ---------- metadata carried in memo instructions ---------- */

export type Meta = {
  name: string; symbol: string; description: string
  image: string // data URI, https URL or ''
  website: string; twitter: string; telegram: string
}

const CHUNK = 760
const ascii = (s: string) =>
  s.replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16)

function url(v: unknown, field: string, hosts?: string[]) {
  const s = String(v ?? '').trim()
  if (!s) return ''
  let u: URL
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`) } catch { throw new UserError(`${field} is not a valid link.`) }
  if (u.protocol !== 'https:') throw new UserError(`${field} must be an https link.`)
  if (hosts && !hosts.includes(u.hostname.replace(/^www\./, ''))) throw new UserError(`${field} must be a ${hosts[0]} link.`)
  if (u.href.length > 160) throw new UserError(`${field} link is too long.`)
  return u.href
}

export function cleanMeta(m: Record<string, unknown>): Meta {
  const strip = (v: unknown) => String(v ?? '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim()
  const name = strip(m.name), symbol = strip(m.symbol).replace(/^\$/, '').toUpperCase(), description = strip(m.description)
  if (!name) throw new UserError('Give your token a name.')
  if (Buffer.byteLength(name) > NAME_MAX) throw new UserError(`Name is longer than ${NAME_MAX} characters.`)
  if (!/^[A-Z0-9]+$/.test(symbol) || symbol.length > SYMBOL_MAX) throw new UserError(`Ticker must be 1 to ${SYMBOL_MAX} letters or numbers.`)
  if (description.length > DESC_MAX) throw new UserError(`Description is longer than ${DESC_MAX} characters.`)
  const raw = String(m.image ?? '')
  let image = ''
  if (raw.startsWith('data:')) {
    const x = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/]+=*)$/.exec(raw)
    if (!x) throw new UserError('That image format is not supported.')
    if (x[2].length * 0.75 > IMAGE_BYTES_MAX + 4) throw new UserError('That image is too large to store on-chain.')
    image = raw
  } else if (raw) image = url(raw, 'Image')
  return {
    name, symbol, description, image,
    website: url(m.website, 'Website'),
    twitter: url(m.twitter, 'X', ['x.com', 'twitter.com']),
    telegram: url(m.telegram, 'Telegram', ['t.me', 'telegram.me']),
  }
}

const memoIx = (text: string) => new TransactionInstruction({ programId: MEMO, keys: [], data: Buffer.from(text, 'utf8') })
// Zero-lamport transfer: its only job is to make the transaction findable under `to`.
const tag = (from: PublicKey, to: PublicKey) => SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 0 })
const budget = (units: number) => [
  ComputeBudgetProgram.setComputeUnitLimit({ units }),
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports: Number(process.env.PRIORITY_MICROLAMPORTS ?? 80_000) }),
]

export function encodeMeta(meta: Meta) {
  const body = ascii(JSON.stringify(meta))
  const h = hash(body)
  const chunks: string[] = []
  for (let i = 0; i < body.length; i += CHUNK) chunks.push(body.slice(i, i + CHUNK))
  return { h, memos: chunks.map((c, i) => `hm:${h}:${i}:${chunks.length}:${c}`) }
}

// RPC returns memos as "[len] text", joined by "; " when there are several.
const memoText = (m: string | null) => (m ? m.replace(/^\[\d+\] /, '') : '')

export async function readMeta(mint: PublicKey, wantHash?: string): Promise<Meta | null> {
  const sigs = await connection().getSignaturesForAddress(metaKey(mint), { limit: 100 })
  const sets = new Map<string, Map<number, { n: number; d: string }>>()
  for (const s of sigs.reverse()) { // oldest first, so a later copycat memo cannot replace a chunk
    if (s.err) continue
    const x = /^hm:([0-9a-f]{16}):(\d+):(\d+):([\s\S]*)$/.exec(memoText(s.memo))
    if (!x || (wantHash && x[1] !== wantHash)) continue
    const set = sets.get(x[1]) ?? new Map()
    if (!set.has(+x[2])) set.set(+x[2], { n: +x[3], d: x[4] })
    sets.set(x[1], set)
  }
  for (const [h, set] of sets) {
    const n = set.get(0)?.n
    if (!n || set.size < n) continue
    const body = Array.from({ length: n }, (_, i) => set.get(i)?.d ?? '').join('')
    if (hash(body) === h) return JSON.parse(body)
  }
  return null
}

/* ---------- registry ---------- */

export type Launch = { mint: string; config: string; symbol: string; name: string; hash: string; createdAt: number }

let launchCache: { at: number; v: Launch[] } | null = null
export async function listLaunches(fresh = false): Promise<Launch[]> {
  if (!fresh && launchCache && Date.now() - launchCache.at < 10_000) return launchCache.v
  const sigs = await connection().getSignaturesForAddress(REGISTRY, { limit: 1000 })
  const seen = new Map<string, Launch>()
  for (const s of sigs.reverse()) {
    if (s.err) continue
    const p = memoText(s.memo).split('|')
    if (p[0] !== 'hc1' || p.length < 6 || seen.has(p[1])) continue
    seen.set(p[1], { mint: p[1], config: p[2], hash: p[3], symbol: p[4], name: p.slice(5).join('|'), createdAt: s.blockTime ?? 0 })
  }
  const v = [...seen.values()].reverse()
  launchCache = { at: Date.now(), v }
  return v
}

const pk = (s: string, what = 'address') => {
  try { return new PublicKey(s) } catch { throw new UserError(`That ${what} is not valid.`) }
}
export { pk }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const coder = () => {
  const p = createDbcProgram(connection()) as Any
  return (p.program ?? p).coder.accounts
}

async function many(keys: PublicKey[]) {
  const out: (Buffer | null)[] = []
  for (let i = 0; i < keys.length; i += 100) {
    const r = await connection().getMultipleAccountsInfo(keys.slice(i, i + 100))
    out.push(...r.map((a) => (a ? Buffer.from(a.data) : null)))
  }
  return out
}
const decode = (name: 'poolConfig' | 'virtualPool', d: Buffer | null): Any => {
  if (!d) return null
  const c = coder()
  try { return c.decode(name, d) } catch { return null }
}
export const quoteOf = (cfg: Any): QuoteId => quoteByMint(cfg.quoteMint.toBase58())!
// Anyone can write to the registry, so a launch is only listed as ours when its on-chain terms are ones we offer.
const isOurs = (c: Any) => {
  if (!c || !quoteByMint(c.quoteMint.toBase58()) || !c.leftoverReceiver.equals(VAULT)) return false
  const b = c.poolFees.baseFee, v = c.lockedVestingConfig, bps = Number(b.cliffFeeNumerator) / 1e5
  return (bps === 100 || bps === 200)
    && [b.firstFactor, b.secondFactor, b.thirdFactor, v.amountPerPeriod, v.cliffUnlockAmount, c.poolCreationFee, c.migrationFeePercentage, c.transferFeeFlag].every((x: Any) => Number(x) === 0)
    && Number(c.tokenUpdateAuthority) === TokenAuthorityOption.Immutable
    && Number(c.migrationOption) === MigrationOption.MET_DAMM_V2
    && Number(c.partnerPermanentLockedLiquidityPercentage) + Number(c.creatorPermanentLockedLiquidityPercentage) === 100
}

export async function poolsFor(launches: Launch[]) {
  const ok = launches.flatMap((l) => {
    try { return [{ l, mint: new PublicKey(l.mint), config: new PublicKey(l.config) }] } catch { return [] }
  })
  const cfgKeys = [...new Set(ok.map((o) => o.config.toBase58()))]
  const cfgs = new Map((await many(cfgKeys.map((k) => new PublicKey(k)))).map((d, i) => [cfgKeys[i], decode('poolConfig', d)]))
  const live = ok.filter((o) => isOurs(cfgs.get(o.config.toBase58())))
  const addr = live.map((o) => deriveDbcPoolAddress(cfgs.get(o.config.toBase58()).quoteMint, o.mint, o.config))
  const pools = await many(addr)
  return live.flatMap((o, i) => {
    const vp = decode('virtualPool', pools[i])
    return vp ? [{ launch: o.l, pool: addr[i].toBase58(), state: vp.poolState, config: cfgs.get(o.config.toBase58()), quote: quoteOf(cfgs.get(o.config.toBase58())) }] : []
  })
}

export const priceIn = (q: QuoteId, sqrt: BN) => Number(getPriceFromSqrtPrice(sqrt, TOKEN_DECIMALS as TokenDecimal, QUOTES[q].decimals))
export const progressOf = (state: Any, config: Any) =>
  state.isMigrated ? 1 : Math.min(1, Number(state.quoteReserve) / Number(config.migrationQuoteThreshold))

export async function findPool(mint: string) {
  const l = (await listLaunches()).find((x) => x.mint === mint) ?? (await listLaunches(true)).find((x) => x.mint === mint)
  return l ? (await poolsFor([l]))[0] ?? null : null
}

/* ---------- transactions ---------- */

async function finish(txs: Transaction[], payer: PublicKey) {
  const { blockhash, lastValidBlockHeight } = await connection().getLatestBlockhash('confirmed')
  return txs.map((t) => {
    t.feePayer = payer
    t.recentBlockhash = blockhash
    t.lastValidBlockHeight = lastValidBlockHeight
    return t.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64')
  })
}

/** Reuse a config an earlier launch created, but only if every economic term matches ours. */
async function reusableConfig(quote: QuoteId, params: Any, feeClaimer: PublicKey) {
  const keys = [...new Set((await listLaunches()).map((l) => l.config))].slice(0, 100)
    .flatMap((k) => { try { return [new PublicKey(k)] } catch { return [] } })
  if (!keys.length) return null
  const data = await many(keys)
  for (let i = 0; i < keys.length; i++) {
    const c = decode('poolConfig', data[i])
    if (isOurs(c) && quoteOf(c) === quote && sameTerms(c, params, feeClaimer)) return keys[i]
  }
  return null
}

export function sameTerms(c: Any, p: Any, feeClaimer: PublicKey) {
  const nums = [
    'collectFeeMode', 'migrationOption', 'activationType', 'tokenDecimal', 'tokenType', 'partnerLiquidityPercentage',
    'partnerPermanentLockedLiquidityPercentage', 'creatorLiquidityPercentage', 'creatorPermanentLockedLiquidityPercentage',
    'migrationFeeOption', 'creatorTradingFeePercentage', 'tokenUpdateAuthority',
  ]
  const base = c.poolFees.baseFee, pb = p.poolFees.baseFee
  const vest = ['amountPerPeriod', 'cliffDurationFromMigrationTime', 'frequency', 'numberOfPeriod', 'cliffUnlockAmount']
  const curve = c.curve.filter((x: Any) => !x.sqrtPrice.isZero())
  return c.feeClaimer.equals(feeClaimer)
    && nums.every((k) => Number(c[k]) === Number(p[k]))
    && c.migrationQuoteThreshold.eq(p.migrationQuoteThreshold)
    && c.sqrtStartPrice.eq(p.sqrtStartPrice)
    && base.cliffFeeNumerator.eq(pb.cliffFeeNumerator)
    && Number(base.firstFactor) === 0 && Number(base.secondFactor) === 0 && Number(base.thirdFactor) === 0
    && !c.poolFees.dynamicFee.initialized
    && c.transferFeeFlag === 0 && c.poolCreationFee.isZero() && c.migrationFeePercentage === 0
    && vest.every((k) => c.lockedVestingConfig[k].isZero())
    && curve.length === p.curve.length
    && curve.every((x: Any, i: number) => x.sqrtPrice.eq(p.curve[i].sqrtPrice) && x.liquidity.eq(p.curve[i].liquidity))
}

export async function buildLaunch(b: Record<string, unknown>, origin: string) {
  const creator = pk(String(b.creator), 'wallet'), mint = pk(String(b.mint), 'mint'), newConfig = pk(String(b.config), 'config')
  const quote = b.quote
  if (!isQuote(quote)) throw new UserError('Pick ZEC or WBTC.')
  const curve = b.curve as CurveId, fee = Number(b.fee) as FeePct
  if (!Object.hasOwn(CURVES, curve)) throw new UserError('Pick a curve.')
  if (!FEES.includes(fee)) throw new UserError('Pick a fee.')
  const buy = Number(b.buy || 0)
  if (!Number.isFinite(buy) || buy < 0 || buy > QUOTES[quote].curves[curve].end) throw new UserError('Enter a valid first buy.')
  const meta = cleanMeta((b.meta ?? {}) as Record<string, unknown>)
  const { h, memos } = encodeMeta(meta)
  const uri = `${origin}/api/meta/${mint.toBase58()}?h=${h}`
  if (uri.length > 200) throw new UserError('The site address is too long to store in token metadata.')

  const { params, feeClaimer } = curveConfig(quote, curve, fee)
  const existing = await reusableConfig(quote, params, feeClaimer)
  const config = existing ?? newConfig
  const buyAmount = new BN(Math.round(buy * 10 ** QUOTES[quote].decimals))
  const firstBuyParam = buyAmount.isZero() ? undefined : {
    buyer: creator, buyAmount, minimumAmountOut: new BN(1), referralTokenAccount: null, // atomic with creation: nothing can trade first
  }
  const c = client()
  const pool = { baseMint: mint, name: meta.name, symbol: meta.symbol, uri, poolCreator: creator }

  let configTx: Transaction | null = null, poolTx: Transaction
  if (existing) {
    poolTx = await c.creator.createPoolWithFirstBuy({ createPoolParam: { ...pool, config, payer: creator }, firstBuyParam })
  } else {
    const r = await c.partner.createConfigAndPoolWithFirstBuy({
      ...params, payer: creator, config, feeClaimer, leftoverReceiver: VAULT, quoteMint: new PublicKey(QUOTES[quote].mint),
      preCreatePoolParam: pool, firstBuyParam,
    } as never)
    configTx = r.createConfigTx
    poolTx = r.createPoolWithFirstBuyTx
  }

  const regMemo = ['hc1', mint.toBase58(), config.toBase58(), h, meta.symbol, meta.name].join('|')
  const metaTxs = [
    new Transaction().add(...budget(120_000), tag(creator, REGISTRY), memoIx(regMemo)),
    ...memos.map((m) => new Transaction().add(...budget(400_000), tag(creator, metaKey(mint)), memoIx(m))),
  ]
  const prep = (t: Transaction, units: number) => {
    t.instructions = [...budget(units), ...t.instructions.filter((i) => !i.programId.equals(ComputeBudgetProgram.programId))]
    return t
  }
  const list = [
    ...(configTx ? [{ kind: 'config', tx: prep(configTx, 150_000) }] : []),
    ...metaTxs.map((tx) => ({ kind: 'meta', tx })),
    { kind: 'pool', tx: prep(poolTx, 450_000) },
  ]
  const ser = await finish(list.map((l) => l.tx), creator)
  return { txs: list.map((l, i) => ({ kind: l.kind, tx: ser[i] })), needsConfig: !existing }
}

async function quoteFor(mint: string, side: string, amount: string, slippageBps: number) {
  if (!/^\d{1,20}$/.test(amount) || amount === '0') throw new UserError('Enter an amount.')
  if (!(slippageBps >= 10 && slippageBps <= 5000)) throw new UserError('Slippage must be between 0.1% and 50%.')
  const p = await findPool(mint)
  if (!p) throw new UserError('This token does not trade on a Hardcap curve.')
  if (p.state.isMigrated || progressOf(p.state, p.config) >= 1) throw new UserError('This token has graduated. Trade it on the open market.')
  const c = client()
  const sell = side === 'sell'
  const amountIn = new BN(amount)
  const quote = c.pool.swapQuote2({
    virtualPool: { poolState: p.state } as never, config: p.config, swapBaseForQuote: sell, amountIn, slippageBps,
    currentPoint: await getCurrentPoint(connection(), p.config.activationType),
    swapMode: sell ? SwapMode.ExactIn : SwapMode.PartialFill, // the last buy on a curve only takes what it needs
    ...(await getSwapQuoteTransferFees(connection(), p.config)),
  } as never) as Any
  return { p, c, sell, amountIn, quote }
}

export async function getQuote(mint: string, side: string, amount: string, slippageBps: number) {
  const { quote, p } = await quoteFor(mint, side, amount, slippageBps)
  const before = priceIn(p.quote, p.state.sqrtPrice), after = priceIn(p.quote, quote.nextSqrtPrice)
  return {
    out: quote.outputAmount.toString(), min: quote.minimumAmountOut.toString(),
    fee: quote.tradingFee.add(quote.protocolFee).toString(), impact: before ? Math.abs(after / before - 1) : 0,
  }
}

export async function buildSwap(mint: string, side: string, amount: string, slippageBps: number, owner: string) {
  const { p, c, sell, amountIn, quote } = await quoteFor(mint, side, amount, slippageBps)
  const tx = await c.pool.swap2({
    owner: pk(owner, 'wallet'), pool: new PublicKey(p.pool), swapBaseForQuote: sell, referralTokenAccount: null,
    swapMode: sell ? SwapMode.ExactIn : SwapMode.PartialFill, amountIn, minimumAmountOut: quote.minimumAmountOut,
  } as never)
  tx.instructions = [...budget(300_000), ...tx.instructions.filter((i) => !i.programId.equals(ComputeBudgetProgram.programId))]
  return (await finish([tx], pk(owner)))[0]
}

export async function buildClaim(mint: string, creator: string) {
  const p = await findPool(mint)
  if (!p) throw new UserError('Token not found.')
  const who = pk(creator, 'wallet')
  if (!p.state.creator.equals(who)) throw new UserError('Only the creator can claim these fees.')
  if (p.state.creatorQuoteFee.isZero()) throw new UserError('Nothing to claim yet.')
  const tx = await client().creator.claimCreatorTradingFee({
    creator: who, payer: who, pool: new PublicKey(p.pool), maxBaseAmount: new BN(0), maxQuoteAmount: p.state.creatorQuoteFee,
  })
  tx.instructions = [...budget(200_000), ...tx.instructions]
  return (await finish([tx], who))[0]
}

/** Move a sold-out curve to its permanent Meteora pool. Anyone may send this; it takes nothing but network rent from them. */
export async function buildGraduate(mint: string, payer: string) {
  await listLaunches()
  const p = await findPool(mint)
  if (!p) throw new UserError('Token not found.')
  if (p.state.isMigrated) throw new UserError('This token has already graduated.')
  if (progressOf(p.state, p.config) < 1) throw new UserError('The curve has not sold out yet.')
  const who = pk(payer, 'wallet')
  const r = await client().migration.migrateToDammV2({ pool: new PublicKey(p.pool), payer: who })
  r.transaction.instructions = [...budget(600_000), ...r.transaction.instructions.filter((i) => !i.programId.equals(ComputeBudgetProgram.programId))]
  // One-time keys for the two position receipts. They hold no authority once the transaction lands.
  const keys = [r.firstPositionNftKeypair, r.secondPositionNftKeypair].map((k) => Buffer.from(k.secretKey).toString('base64'))
  return { tx: (await finish([r.transaction], who))[0], keys }
}

'use client'
import { CandlestickSeries, createChart, type UTCTimestamp } from 'lightweight-charts'
import { useEffect, useRef, useState } from 'react'
import { CHART_TF, chartUrl, toBars, type Bar } from '@/lib/config'
import { api } from '@/lib/client'

type Got = { bars: Bar[]; busy: boolean }
async function history(pool: string, mint: string, tf: string): Promise<Got> {
  const ours = await api<Got>(`/api/chart/${pool}?tf=${tf}&mint=${mint}`).catch(() => ({ bars: [], busy: true }))
  if (!ours.busy) return ours
  try {
    const r = await fetch(chartUrl(pool, mint, tf), { signal: AbortSignal.timeout(8000) })
    return r.ok ? { bars: toBars(await r.json()), busy: false } : { bars: [], busy: r.status !== 404 }
  } catch { return { bars: [], busy: true } }
}

export default function Chart({ pool, mint }: { pool: string; mint: string }) {
  const el = useRef<HTMLDivElement>(null)
  const [tf, setTf] = useState('1h')
  const [state, setState] = useState<'load' | 'ok' | 'none' | 'busy'>('load')
  useEffect(() => {
    if (!el.current) return
    let dead = false, timer: ReturnType<typeof setTimeout>, tries = 0
    const chart = createChart(el.current, {
      autoSize: true, layout: { background: { color: 'transparent' }, textColor: '#A9A796', fontFamily: 'Hanken Grotesk Variable, sans-serif' },
      grid: { vertLines: { visible: false }, horzLines: { color: '#2B2D25' } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: tf !== '1d' },
    })
    const s = chart.addSeries(CandlestickSeries, { upColor: '#7FD18B', downColor: '#FF7D68', wickUpColor: '#7FD18B', wickDownColor: '#FF7D68', borderVisible: false })
    const load = async () => {
      const { bars, busy } = await history(pool, mint, tf)
      if (dead) return
      if (bars.length) {
        const p = bars.at(-1)!.close, digits = Math.min(14, Math.max(2, 3 - Math.floor(Math.log10(p || 1))))
        s.applyOptions({ priceFormat: { type: 'price', precision: digits, minMove: 10 ** -digits } })
        s.setData(bars.map((b) => ({ ...b, time: b.time as UTCTimestamp }))); chart.timeScale().fitContent(); return setState('ok')
      }
      setState(busy ? 'busy' : 'none')
      if (busy && tries++ < 4) timer = setTimeout(load, 12000)
    }
    setState('load'); load()
    return () => { dead = true; clearTimeout(timer); chart.remove() }
  }, [pool, mint, tf])
  return <div className="chart"><div className="seg" role="group" aria-label="Chart interval">{Object.keys(CHART_TF).map((t) => <button key={t} aria-pressed={t === tf} onClick={() => setTf(t)}>{t}</button>)}</div>
    <div className="plot" ref={el} />{state !== 'ok' && <p className="plot-msg" role="status">{state === 'load' ? 'Loading chart' : state === 'busy' ? 'The chart provider is busy. Trying again shortly.' : 'No price history for this interval yet.'}</p>}</div>
}

'use client'
import { CandlestickSeries, createChart, type UTCTimestamp } from 'lightweight-charts'
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/client'
type Bar = { time: UTCTimestamp; open: number; high: number; low: number; close: number }
const TFS = ['5m', '1h', '1d']
export default function Chart({ pool, mint }: { pool: string; mint: string }) {
  const el = useRef<HTMLDivElement>(null)
  const [tf, setTf] = useState('1h')
  const [state, setState] = useState<'load' | 'ok' | 'none'>('load')
  useEffect(() => {
    if (!el.current) return
    let dead = false
    const chart = createChart(el.current, {
      autoSize: true, layout: { background: { color: 'transparent' }, textColor: '#A9A796', fontFamily: 'Hanken Grotesk Variable, sans-serif' },
      grid: { vertLines: { visible: false }, horzLines: { color: '#2B2D25' } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: tf !== '1d' },
    })
    const s = chart.addSeries(CandlestickSeries, { upColor: '#7FD18B', downColor: '#FF7D68', wickUpColor: '#7FD18B', wickDownColor: '#FF7D68', borderVisible: false })
    setState('load')
    api<{ bars: Bar[] }>(`/api/chart/${pool}?tf=${tf}&mint=${mint}`).then(({ bars }) => {
      if (dead) return
      if (!bars.length) return setState('none')
      const p = bars.at(-1)!.close, digits = Math.min(14, Math.max(2, 3 - Math.floor(Math.log10(p || 1))))
      s.applyOptions({ priceFormat: { type: 'price', precision: digits, minMove: 10 ** -digits } })
      s.setData(bars); chart.timeScale().fitContent(); setState('ok')
    }).catch(() => !dead && setState('none'))
    return () => { dead = true; chart.remove() }
  }, [pool, mint, tf])
  return <div className="chart"><div className="seg" role="group" aria-label="Chart interval">{TFS.map((t) => <button key={t} aria-pressed={t === tf} onClick={() => setTf(t)}>{t}</button>)}</div>
    <div className="plot" ref={el} />{state !== 'ok' && <p className="plot-msg">{state === 'load' ? 'Loading chart' : 'No price history for this interval yet.'}</p>}</div>
}

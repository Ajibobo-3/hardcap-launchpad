import { ImageResponse } from 'next/og'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = 'Hardcap: launch coins paired with ZEC or WBTC'
const slab = (t: string, bg: string) => <div style={{ width: 270, height: 420, background: bg, borderRadius: 28, display: 'flex', alignItems: 'flex-end', padding: 28, fontSize: 82, letterSpacing: -4, color: '#12130F' }}>{t}</div>
export default function Og() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', background: '#12130F', padding: 64, alignItems: 'center', justifyContent: 'space-between', color: '#F1EEE2' }}>
      <div style={{ display: 'flex', flexDirection: 'column', width: 480 }}>
        <div style={{ fontSize: 34, color: '#A9A796' }}>Hardcap</div>
        <div style={{ fontSize: 72, lineHeight: 1.04, letterSpacing: -3, marginTop: 20 }}>Launch coins paired with hard money</div>
      </div>
      <div style={{ display: 'flex', gap: 16 }}>{slab('ZEC', '#F4B728')}{slab('WBTC', '#FF8A1F')}</div>
    </div>, size)
}

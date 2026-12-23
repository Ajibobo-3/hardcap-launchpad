import '@fontsource-variable/hanken-grotesk'
import './globals.css'
import type { Metadata, Viewport } from 'next'
import { siteUrl } from '@/lib/server/http'
import Shell from '@/components/Shell'

const title = 'Hardcap: launch coins paired with ZEC or WBTC'
const description = 'Launch and trade Solana coins paired with ZEC or WBTC. Fixed supply, locked liquidity, and creator fees paid in the asset you pair with.'
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl() ?? 'http://localhost:3000'), title: { default: title, template: '%s · Hardcap' }, description,
  openGraph: { title, description, siteName: 'Hardcap', type: 'website' }, twitter: { card: 'summary_large_image' },
}
export const viewport: Viewport = { themeColor: '#12130F' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><Shell>{children}</Shell></body></html>
}

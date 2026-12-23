// Fallback logo: an element tile drawn from the ticker.
export function art(symbol: string, seed: string) {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const [bg, fg] = [['#F4B728', '#12130F'], ['#FF8A1F', '#12130F'], ['#2B2D25', '#F4B728'], ['#F1EEE2', '#12130F'], ['#2B2D25', '#FF8A1F']][h % 5]
  const s = symbol.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) || 'H'
  const t = s[0].toUpperCase() + s.slice(1).toLowerCase()
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="${bg}"/><text x="64" y="86" font-family="Arial,sans-serif" font-weight="700" font-size="66" text-anchor="middle" fill="${fg}">${t}</text></svg>`
}

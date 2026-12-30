export type PartnerCard = {
  id: 'bookkeeping' | 'marketing'
  title: string
  body: string
  href: string
}

function cleanUrl(value?: string | null): string | null {
  const raw = (value || '').trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.toString()
  } catch {
    return null
  }
}

export function partnerCards(env: Record<string, string | undefined> = process.env): PartnerCard[] {
  const cards: PartnerCard[] = []
  const bookkeeping = cleanUrl(env.PARTNER_BOOKKEEPING_URL)
  const marketing = cleanUrl(env.PARTNER_MARKETING_URL)
  if (bookkeeping) {
    cards.push({
      id: 'bookkeeping',
      title: 'Bookkeeping by Well Served Financial',
      body: 'Run by Servaia\'s founder. Opens their site. Your Servaia data is not shared.',
      href: bookkeeping,
    })
  }
  if (marketing) {
    cards.push({
      id: 'marketing',
      title: 'Websites and advice by Stay By Choice',
      body: 'Run by Servaia\'s founder. Opens their site. Your Servaia data is not shared.',
      href: marketing,
    })
  }
  return cards
}

'use client'

import { useEffect, useState } from 'react'

type Card = { id: string; title: string; body: string; href: string }

export default function PartnerHelp() {
  const [cards, setCards] = useState<Card[]>([])

  useEffect(() => {
    fetch('/api/partners')
      .then((res) => res.json())
      .then((data) => setCards(data.cards || []))
      .catch(() => setCards([]))
  }, [])

  if (cards.length === 0) return null

  return (
    <section className="sv-card space-y-3">
      <h2 className="font-semibold">Get help</h2>
      {cards.map((card) => (
        <a key={card.id} href={card.href} className="block rounded-xl border border-[var(--line)] p-4" rel="noreferrer">
          <p className="font-semibold">{card.title}</p>
          <p className="sv-muted text-sm mt-1">{card.body}</p>
        </a>
      ))}
    </section>
  )
}

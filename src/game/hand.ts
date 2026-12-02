import type { Card, Rank } from './cards'

export function rankValue(rank: Rank): number {
  if (rank === 'A') return 1
  if (rank === 'J' || rank === 'Q' || rank === 'K') return 10
  return Number(rank)
}

export interface HandValue {
  total: number
  /** True when an ace is currently counted as 11. */
  soft: boolean
}

export function handValue(cards: readonly Card[]): HandValue {
  let total = 0
  let hasAce = false
  for (const card of cards) {
    total += rankValue(card.rank)
    if (card.rank === 'A') hasAce = true
  }
  // At most one ace can ever count as 11 without busting.
  if (hasAce && total + 10 <= 21) return { total: total + 10, soft: true }
  return { total, soft: false }
}

export function isBlackjack(cards: readonly Card[]): boolean {
  return cards.length === 2 && handValue(cards).total === 21
}

export function isBust(cards: readonly Card[]): boolean {
  return handValue(cards).total > 21
}

/** Display string, e.g. "7 / 17" for a soft 17. */
export function formatHandValue(cards: readonly Card[]): string {
  const { total, soft } = handValue(cards)
  if (soft && total !== 21) return `${total - 10} / ${total}`
  return String(total)
}

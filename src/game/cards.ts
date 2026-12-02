export const SUITS = ['♠', '♥', '♦', '♣'] as const
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const

export type Suit = (typeof SUITS)[number]
export type Rank = (typeof RANKS)[number]

export interface Card {
  rank: Rank
  suit: Suit
  /** Unique within a shoe, used as a React key so each new card animates in. */
  id: string
}

export function isRed(card: Card): boolean {
  return card.suit === '♥' || card.suit === '♦'
}

/** An ordered (unshuffled) shoe of `decks` standard 52-card decks. */
export function createShoe(decks: number): Card[] {
  const shoe: Card[] = []
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        shoe.push({ rank, suit, id: `${d}-${rank}${suit}` })
      }
    }
  }
  return shoe
}

/** Seeded PRNG (mulberry32): keeps the game engine pure and every round reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Fisher–Yates shuffle. Returns a new array. */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]
}

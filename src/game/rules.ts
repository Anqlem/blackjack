export interface Rules {
  decks: number
  /** 1.5 = blackjack pays 3:2 */
  blackjackPayout: number
  /** false = dealer stands on soft 17 (S17) */
  dealerHitsSoft17: boolean
  /** Maximum number of player hands after splitting */
  maxHands: number
  minBet: number
  maxBet: number
  /** Reshuffle before a round when fewer cards than this remain (the cut card) */
  reshuffleAt: number
  startingBalance: number
}

export const DEFAULT_RULES: Rules = {
  decks: 6,
  blackjackPayout: 1.5,
  dealerHitsSoft17: false,
  maxHands: 4,
  minBet: 5,
  maxBet: 500,
  reshuffleAt: 78, // ~75% penetration of a 6-deck shoe
  startingBalance: 1000,
}

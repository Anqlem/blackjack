import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { RANKS, SUITS, createShoe, mulberry32, shuffle, type Card, type Rank } from './cards'
import { formatHandValue, handValue, isBlackjack, isBust, rankValue } from './hand'

const cards = (...ranks: Rank[]): Card[] => ranks.map((rank, i) => ({ rank, suit: '♠', id: `t${i}` }))

describe('handValue', () => {
  it.each([
    [['2', '3'], 5, false],
    [['K', 'Q'], 20, false],
    [['A', '6'], 17, true],
    [['A', '6', '10'], 17, false],
    [['A', 'A'], 12, true],
    [['A', 'A', '9'], 21, true],
    [['A', 'A', 'A', 'A', '7'], 21, true],
    [['K', '5', '9'], 24, false],
  ] as [Rank[], number, boolean][])('%j → %i (soft: %s)', (ranks, total, soft) => {
    expect(handValue(cards(...ranks))).toEqual({ total, soft })
  })

  it('recognises a natural blackjack only on two cards', () => {
    expect(isBlackjack(cards('A', 'K'))).toBe(true)
    expect(isBlackjack(cards('7', '7', '7'))).toBe(false)
  })

  it('formats soft totals', () => {
    expect(formatHandValue(cards('A', '6'))).toBe('7 / 17')
    expect(formatHandValue(cards('A', 'K'))).toBe('21')
    expect(formatHandValue(cards('10', '7'))).toBe('17')
  })

  const arbHand = fc.array(
    fc.record({ rank: fc.constantFrom(...RANKS), suit: fc.constantFrom(...SUITS), id: fc.constant('x') }),
    { minLength: 1, maxLength: 12 },
  )

  it('property: a soft hand is never bust and always contains an ace', () => {
    fc.assert(
      fc.property(arbHand, (hand) => {
        const { total, soft } = handValue(hand)
        if (soft) {
          expect(total).toBeLessThanOrEqual(21)
          expect(hand.some((c) => c.rank === 'A')).toBe(true)
        }
      }),
    )
  })

  it('property: total is the hard sum, or the hard sum + 10', () => {
    fc.assert(
      fc.property(arbHand, (hand) => {
        const hard = hand.reduce((sum, c) => sum + rankValue(c.rank), 0)
        const { total } = handValue(hand)
        expect([hard, hard + 10]).toContain(total)
        expect(isBust(hand)).toBe(hard > 21)
      }),
    )
  })
})

describe('shoe', () => {
  it('contains 52 unique cards per deck', () => {
    const shoe = createShoe(6)
    expect(shoe).toHaveLength(312)
    expect(new Set(shoe.map((c) => c.id)).size).toBe(312)
  })

  it('shuffles deterministically for the same seed, and keeps every card', () => {
    const shoe = createShoe(1)
    const a = shuffle(shoe, mulberry32(42))
    const b = shuffle(shoe, mulberry32(42))
    expect(a).toEqual(b)
    expect(a).not.toEqual(shoe)
    expect([...a].sort((x, y) => x.id.localeCompare(y.id))).toEqual(
      [...shoe].sort((x, y) => x.id.localeCompare(y.id)),
    )
  })
})

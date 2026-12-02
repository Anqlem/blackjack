import { describe, expect, it } from 'vitest'
import type { Card, Rank } from './cards'
import { availableActions, initialState, reduce, type Action, type GameState } from './engine'
import { handValue } from './hand'
import { DEFAULT_RULES, type Rules } from './rules'

const rules: Rules = { ...DEFAULT_RULES, reshuffleAt: 0 }

/**
 * A table with a rigged shoe. Cards are drawn in the order given:
 * player, dealer, player, dealer (hole card), then hits.
 */
function table(ranks: Rank[], balance = 1000): GameState {
  const shoe: Card[] = ranks.map((rank, i) => ({ rank, suit: '♣', id: `r${i}` }))
  return { ...initialState(1, rules), shoe, balance }
}

function play(state: GameState, ...actions: Action[]): GameState {
  return actions.reduce((s, a) => reduce(s, a, rules), state)
}

const bet = (amount: number): Action => ({ type: 'addChip', amount })

describe('dealing and naturals', () => {
  it('pays a player blackjack 3:2 and ends the round immediately', () => {
    const s = play(table(['A', '9', 'K', '7']), bet(100), { type: 'deal' })
    expect(s.phase).toBe('settled')
    expect(s.hands[0].outcome).toBe('blackjack')
    expect(s.balance).toBe(1000 - 100 + 250)
  })

  it('dealer blackjack beats a player 20 without the player acting', () => {
    const s = play(table(['K', 'A', 'Q', 'K']), bet(100), { type: 'deal' })
    expect(s.phase).toBe('settled')
    expect(s.hands[0].outcome).toBe('lose')
    expect(s.balance).toBe(900)
  })

  it('blackjack against blackjack is a push', () => {
    const s = play(table(['A', 'A', 'K', 'K']), bet(100), { type: 'deal' })
    expect(s.hands[0].outcome).toBe('push')
    expect(s.balance).toBe(1000)
  })
})

describe('player actions', () => {
  it('busting loses and the dealer does not draw', () => {
    const s = play(table(['10', '9', '6', '7', 'K', '5']), bet(50), { type: 'deal' }, { type: 'hit' })
    expect(s.phase).toBe('settled')
    expect(s.hands[0].outcome).toBe('lose')
    expect(s.dealer).toHaveLength(2)
    expect(s.balance).toBe(950)
  })

  it('dealer stands on soft 17 by default', () => {
    const s = play(table(['10', 'A', '9', '6', '5']), bet(100), { type: 'deal' }, { type: 'stand' })
    expect(handValue(s.dealer)).toEqual({ total: 17, soft: true })
    expect(s.hands[0].outcome).toBe('win')
    expect(s.balance).toBe(1100)
  })

  it('dealer hits soft 17 under H17 rules', () => {
    const h17 = { ...rules, dealerHitsSoft17: true }
    let s = table(['10', 'A', '9', '6', '3'])
    for (const a of [bet(100), { type: 'deal' }, { type: 'stand' }] as Action[]) s = reduce(s, a, h17)
    expect(handValue(s.dealer).total).toBe(20)
    expect(s.hands[0].outcome).toBe('lose')
  })

  it('double down doubles the stake and draws exactly one card', () => {
    const s = play(table(['5', '10', '6', '7', '10']), bet(100), { type: 'deal' }, { type: 'double' })
    expect(s.hands[0].cards).toHaveLength(3)
    expect(s.hands[0].bet).toBe(200)
    expect(s.hands[0].outcome).toBe('win')
    expect(s.balance).toBe(1000 - 200 + 400)
  })

  it('reaching 21 by hitting stands automatically', () => {
    const s = play(table(['5', '10', '6', '8', '10']), bet(10), { type: 'deal' }, { type: 'hit' })
    expect(s.phase).toBe('settled')
    expect(handValue(s.hands[0].cards).total).toBe(21)
  })

  it('cannot double after hitting', () => {
    const s = play(table(['2', '10', '3', '7', '4']), bet(10), { type: 'deal' }, { type: 'hit' })
    expect(availableActions(s, rules).double).toBe(false)
    expect(reduce(s, { type: 'double' }, rules)).toBe(s)
  })
})

describe('splitting', () => {
  it('splits a pair into two hands with separate stakes', () => {
    // P:8 D:10 P:8 D:6 | split → 3, 10 | hand 1 hits K | hand 2 stands | dealer draws 5
    let s = play(table(['8', '10', '8', '6', '3', '10', 'K', '5']), bet(100), { type: 'deal' })
    s = play(s, { type: 'split' })
    expect(s.hands).toHaveLength(2)
    expect(s.balance).toBe(800)
    expect(s.hands.map((h) => h.cards.map((c) => c.rank))).toEqual([
      ['8', '3'],
      ['8', '10'],
    ])
    s = play(s, { type: 'hit' }, { type: 'stand' })
    expect(s.phase).toBe('settled')
    // dealer 10+6+5 = 21: the 21 (8+3+K) pushes, the 18 loses
    expect(s.hands.map((h) => h.outcome)).toEqual(['push', 'lose'])
    expect(s.balance).toBe(900)
  })

  it('split aces get one card each and 21 pays 1:1, not 3:2', () => {
    const s = play(table(['A', '9', 'A', '8', 'K', '9']), bet(100), { type: 'deal' }, { type: 'split' })
    expect(s.phase).toBe('settled')
    expect(s.hands.map((h) => h.outcome)).toEqual(['win', 'win'])
    expect(s.balance).toBe(1000 - 200 + 400)
  })

  it('does not split when the balance cannot cover the second stake', () => {
    const s = play(table(['8', '10', '8', '6'], 150), bet(100), { type: 'deal' })
    expect(availableActions(s, rules).split).toBe(false)
  })
})

describe('betting and bankroll', () => {
  it('rejects bets above the balance or the table maximum', () => {
    const s = table(['2'], 40)
    expect(reduce(s, bet(50), rules)).toBe(s)
    expect(reduce(table(['2']), bet(rules.maxBet + 5), rules).bet).toBe(0)
  })

  it('does not deal below the minimum bet', () => {
    const s = table(['2', '3', '4', '5'])
    expect(reduce(s, { type: 'deal' }, rules)).toBe(s)
  })

  it('rebet repeats the last stake on a new round', () => {
    let s = play(table(['10', '9', '9', '8', '10', '7', '10', '8']), bet(25), { type: 'deal' }, { type: 'stand' })
    expect(s.phase).toBe('settled')
    s = play(s, { type: 'rebet' })
    expect(s.round).toBe(2)
    expect(s.hands[0].bet).toBe(25)
  })

  it('quick bet places the stake and deals in one action', () => {
    const s = play(table(['10', '9', '7', '8']), { type: 'quickBet', amount: 50 })
    expect(s.phase).toBe('player')
    expect(s.hands[0].bet).toBe(50)
    expect(s.balance).toBe(950)
  })

  it('quick bet starts the next round straight from a settled table', () => {
    let s = play(table(['10', '9', '9', '8', '10', '7', '10', '8']), bet(25), { type: 'deal' }, { type: 'stand' })
    s = play(s, { type: 'quickBet', amount: 100 })
    expect(s.round).toBe(2)
    expect(s.hands[0].bet).toBe(100)
  })

  it('quick bet is ignored when it exceeds the balance', () => {
    const s = table(['2', '3', '4', '5'], 40)
    expect(reduce(s, { type: 'quickBet', amount: 50 }, rules)).toBe(s)
  })

  it('refills a broke player', () => {
    const s = play(table(['2'], 3), { type: 'resetBankroll' })
    expect(s.balance).toBe(rules.startingBalance)
  })

  it('does not refill a player who can still afford the smallest stake', () => {
    const s = table(['2'], 7)
    expect(reduce(s, { type: 'resetBankroll' }, rules)).toBe(s)
    expect(reduce(s, { type: 'resetBankroll', minStake: 5 }, rules)).toBe(s)
  })

  it('refills when the smallest stake in the UI is above the table minimum', () => {
    // e.g. quick-bet presets start at 10, so a balance of 7 is stuck without a refill
    const s = play(table(['2'], 7), { type: 'resetBankroll', minStake: 10 })
    expect(s.balance).toBe(rules.startingBalance)
  })

  it('never refills in the middle of a round', () => {
    const s = play(table(['10', '9', '7', '8'], 10), bet(5), { type: 'deal' })
    expect(s.phase).toBe('player')
    expect(reduce(s, { type: 'resetBankroll', minStake: 1000 }, rules)).toBe(s)
  })

  it('reshuffles when the shoe runs below the cut card', () => {
    const s = reduce(table(['2', '3']), bet(10), DEFAULT_RULES)
    const dealt = reduce(s, { type: 'deal' }, DEFAULT_RULES)
    expect(dealt.reshuffled).toBe(true)
    expect(dealt.shoe).toHaveLength(312 - 4)
  })

  it('never mutates the previous state', () => {
    const s = play(table(['8', '10', '8', '6', '3', '10']), bet(100), { type: 'deal' })
    const snapshot = structuredClone(s)
    reduce(s, { type: 'split' }, rules)
    expect(s).toEqual(snapshot)
  })
})

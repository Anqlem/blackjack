import { createShoe, mulberry32, shuffle, type Card } from './cards'
import { handValue, isBlackjack, isBust, rankValue } from './hand'
import { DEFAULT_RULES, type Rules } from './rules'

export type Phase = 'betting' | 'player' | 'settled'
export type Outcome = 'blackjack' | 'win' | 'push' | 'lose'

export interface PlayerHand {
  cards: Card[]
  bet: number
  doubled: boolean
  /** Hands created by a split can't be a natural blackjack. */
  fromSplit: boolean
  /** Split aces get exactly one card each and can't be played further. */
  splitAces: boolean
  done: boolean
  outcome?: Outcome
  /** Total returned to the balance (stake included). 0 on a loss. */
  payout?: number
}

export interface GameState {
  phase: Phase
  balance: number
  /** Stake placed on the table for the current/next round. */
  bet: number
  lastBet: number
  shoe: Card[]
  seed: number
  dealer: Card[]
  hands: PlayerHand[]
  active: number
  reshuffled: boolean
  round: number
}

export type Action =
  | { type: 'addChip'; amount: number }
  | { type: 'clearBet' }
  | { type: 'deal' }
  | { type: 'rebet' }
  /** One tap: replace the stake with `amount` and deal. */
  | { type: 'quickBet'; amount: number }
  | { type: 'hit' }
  | { type: 'stand' }
  | { type: 'double' }
  | { type: 'split' }
  /**
   * Refill the balance when the player can no longer afford a bet.
   * `minStake` is the smallest stake the current UI offers (defaults to the table minimum).
   */
  | { type: 'resetBankroll'; minStake?: number }

export function initialState(seed: number, rules: Rules = DEFAULT_RULES): GameState {
  const state: GameState = {
    phase: 'betting',
    balance: rules.startingBalance,
    bet: 0,
    lastBet: 0,
    shoe: [],
    seed,
    dealer: [],
    hands: [],
    active: 0,
    reshuffled: false,
    round: 0,
  }
  reshuffle(state, rules)
  state.reshuffled = false
  return state
}

export interface AvailableActions {
  hit: boolean
  stand: boolean
  double: boolean
  split: boolean
}

export function availableActions(state: GameState, rules: Rules = DEFAULT_RULES): AvailableActions {
  const none = { hit: false, stand: false, double: false, split: false }
  if (state.phase !== 'player') return none
  const hand = state.hands[state.active]
  if (!hand || hand.done) return none
  const twoCards = hand.cards.length === 2
  return {
    hit: true,
    stand: true,
    double: twoCards && state.balance >= hand.bet,
    split:
      twoCards &&
      rankValue(hand.cards[0].rank) === rankValue(hand.cards[1].rank) &&
      state.hands.length < rules.maxHands &&
      state.balance >= hand.bet,
  }
}

/**
 * Pure reducer: returns a new state and never mutates the input.
 * Invalid actions return the input state unchanged.
 */
export function reduce(state: GameState, action: Action, rules: Rules = DEFAULT_RULES): GameState {
  const s = structuredClone(state)

  // Betting actions after a finished round start the next one.
  if (s.phase === 'settled' && ['addChip', 'clearBet', 'deal', 'rebet', 'quickBet'].includes(action.type)) {
    clearTable(s)
  }

  switch (action.type) {
    case 'addChip': {
      if (s.phase !== 'betting' || action.amount <= 0) return state
      const next = s.bet + action.amount
      if (next > rules.maxBet || next > s.balance) return state
      s.bet = next
      return s
    }
    case 'clearBet':
      if (s.phase !== 'betting') return state
      s.bet = 0
      return s
    case 'rebet':
      if (s.phase !== 'betting' || s.lastBet === 0) return state
      s.bet = Math.min(s.lastBet, rules.maxBet, s.balance)
      return deal(s, rules) ?? state
    case 'quickBet':
      if (s.phase !== 'betting') return state
      s.bet = action.amount
      return deal(s, rules) ?? state
    case 'deal':
      return deal(s, rules) ?? state
    case 'hit': {
      if (!availableActions(s, rules).hit) return state
      const hand = s.hands[s.active]
      hand.cards.push(draw(s, rules))
      if (handValue(hand.cards).total >= 21) hand.done = true
      advance(s, rules)
      return s
    }
    case 'stand': {
      if (!availableActions(s, rules).stand) return state
      s.hands[s.active].done = true
      advance(s, rules)
      return s
    }
    case 'double': {
      if (!availableActions(s, rules).double) return state
      const hand = s.hands[s.active]
      s.balance -= hand.bet
      hand.bet *= 2
      hand.doubled = true
      hand.cards.push(draw(s, rules))
      hand.done = true
      advance(s, rules)
      return s
    }
    case 'split': {
      if (!availableActions(s, rules).split) return state
      const hand = s.hands[s.active]
      const aces = hand.cards[0].rank === 'A'
      s.balance -= hand.bet
      const second: PlayerHand = {
        cards: [hand.cards.pop()!],
        bet: hand.bet,
        doubled: false,
        fromSplit: true,
        splitAces: aces,
        done: false,
      }
      hand.fromSplit = true
      hand.splitAces = aces
      hand.cards.push(draw(s, rules))
      second.cards.push(draw(s, rules))
      s.hands.splice(s.active + 1, 0, second)
      for (const h of [hand, second]) {
        if (aces || handValue(h.cards).total === 21) h.done = true
      }
      advance(s, rules)
      return s
    }
    case 'resetBankroll':
      if (s.phase === 'player' || s.balance >= Math.max(rules.minBet, action.minStake ?? 0)) return state
      clearTable(s)
      s.balance = rules.startingBalance
      s.lastBet = 0
      return s
  }
}

function deal(s: GameState, rules: Rules): GameState | null {
  if (s.phase !== 'betting') return null
  if (s.bet < rules.minBet || s.bet > rules.maxBet || s.bet > s.balance) return null

  s.reshuffled = false
  if (s.shoe.length < rules.reshuffleAt) reshuffle(s, rules)

  s.round += 1
  s.balance -= s.bet
  s.lastBet = s.bet
  s.hands = [{ cards: [], bet: s.bet, doubled: false, fromSplit: false, splitAces: false, done: false }]
  s.dealer = []
  s.active = 0
  s.phase = 'player'

  const hand = s.hands[0]
  hand.cards.push(draw(s, rules))
  s.dealer.push(draw(s, rules))
  hand.cards.push(draw(s, rules))
  s.dealer.push(draw(s, rules))

  // Dealer peeks for blackjack; a natural on either side ends the round at once.
  if (isBlackjack(s.dealer) || isBlackjack(hand.cards)) {
    hand.done = true
    settle(s, rules)
  }
  return s
}

/** Move to the next unfinished hand, or let the dealer play when all are done. */
function advance(s: GameState, rules: Rules): void {
  const next = s.hands.findIndex((h) => !h.done)
  if (next !== -1) {
    s.active = next
    return
  }
  if (s.hands.some((h) => !isBust(h.cards))) {
    while (dealerShouldHit(s.dealer, rules)) s.dealer.push(draw(s, rules))
  }
  settle(s, rules)
}

export function dealerShouldHit(cards: readonly Card[], rules: Rules): boolean {
  const { total, soft } = handValue(cards)
  return total < 17 || (total === 17 && soft && rules.dealerHitsSoft17)
}

function settle(s: GameState, rules: Rules): void {
  const dealerTotal = handValue(s.dealer).total
  const dealerBJ = isBlackjack(s.dealer)

  for (const hand of s.hands) {
    const total = handValue(hand.cards).total
    const natural = !hand.fromSplit && isBlackjack(hand.cards)
    let outcome: Outcome
    if (natural) outcome = dealerBJ ? 'push' : 'blackjack'
    else if (total > 21) outcome = 'lose'
    else if (dealerBJ) outcome = 'lose'
    else if (dealerTotal > 21 || total > dealerTotal) outcome = 'win'
    else if (total === dealerTotal) outcome = 'push'
    else outcome = 'lose'

    const payout =
      outcome === 'blackjack'
        ? hand.bet * (1 + rules.blackjackPayout)
        : outcome === 'win'
          ? hand.bet * 2
          : outcome === 'push'
            ? hand.bet
            : 0
    hand.outcome = outcome
    hand.payout = payout
    s.balance += payout
  }
  s.phase = 'settled'
}

function clearTable(s: GameState): void {
  s.phase = 'betting'
  s.bet = 0
  s.hands = []
  s.dealer = []
  s.active = 0
  s.reshuffled = false
}

function reshuffle(s: GameState, rules: Rules): void {
  const rng = mulberry32(s.seed)
  s.shoe = shuffle(createShoe(rules.decks), rng)
  s.seed = Math.floor(rng() * 2 ** 32)
  s.reshuffled = true
}

function draw(s: GameState, rules: Rules): Card {
  if (s.shoe.length === 0) reshuffle(s, rules)
  return s.shoe.shift()!
}

/** Net result of a settled round (positive = player won money). */
export function roundNet(state: GameState): number {
  return state.hands.reduce((sum, h) => sum + (h.payout ?? 0) - h.bet, 0)
}

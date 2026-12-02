import { randomSeed } from './game/cards'
import { initialState, type GameState } from './game/engine'

const KEY = 'blackjack:v1'

export function loadState(): GameState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as GameState
      if (typeof parsed.balance === 'number' && Array.isArray(parsed.shoe)) return parsed
    }
  } catch {
    // storage unavailable or corrupted: start fresh
  }
  return initialState(randomSeed())
}

export function saveState(state: GameState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // ignore quota / private mode errors
  }
}

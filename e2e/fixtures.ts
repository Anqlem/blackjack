import { test as base, expect, type Page } from '@playwright/test'
import type { Card, Rank } from '../src/game/cards'
import { initialState, type GameState } from '../src/game/engine'

const STORAGE_KEY = 'blackjack:v1'

/**
 * Starts the game with a rigged shoe so every test is deterministic.
 * Cards are drawn in order: player, dealer, player, dealer (hole card), then hits.
 * The rest of the shoe is filled with 5s so later draws are predictable too.
 */
export async function rigShoe(page: Page, ranks: Rank[], overrides: Partial<GameState> = {}) {
  const shoe: Card[] = [
    ...ranks.map((rank, i) => ({ rank, suit: i % 2 ? '♥' : '♠', id: `rig-${i}` }) as Card),
    ...Array.from({ length: 150 }, (_, i) => ({ rank: '5', suit: '♦', id: `fill-${i}` }) as Card),
  ]
  const state: GameState = { ...initialState(1), shoe, ...overrides }
  await page.addInitScript(
    ([key, value]) => {
      // Only seed the first load, so reload tests see what the game itself saved
      if (!sessionStorage.getItem('rigged')) {
        localStorage.setItem(key, value)
        sessionStorage.setItem('rigged', '1')
      }
    },
    [STORAGE_KEY, JSON.stringify(state)] as const,
  )
}

export function balance(page: Page) {
  return page.getByTestId('balance')
}

export async function placeBetAndDeal(page: Page, chips: number[]) {
  for (const chip of chips) await page.getByRole('button', { name: `Add ${chip}` }).click()
  await page.getByRole('button', { name: 'Deal', exact: true }).click()
}

export const test = base.extend({
  page: async ({ page }, provide) => {
    // The A/B variant is random for real players; tests start in control unless the URL forces one
    await page.addInitScript(() => {
      if (!localStorage.getItem('blackjack:exp:bet-presets')) localStorage.setItem('blackjack:exp:bet-presets', 'control')
    })
    await provide(page)
  },
})
export { expect }

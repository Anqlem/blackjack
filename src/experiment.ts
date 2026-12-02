export type Variant = 'control' | 'test'

/**
 * Assigns an A/B variant in the browser, instantly and without waiting for the network.
 * The choice is saved, so a returning player always sees the same variant.
 * `?exp-<flag>=control|test` in the URL forces a variant (for QA and e2e tests) without saving it.
 */
export function assignVariant(flag: string, random: () => number = Math.random): Variant {
  const forced = new URLSearchParams(window.location.search).get(`exp-${flag}`)
  if (forced === 'control' || forced === 'test') return forced

  const key = `blackjack:exp:${flag}`
  try {
    const saved = localStorage.getItem(key)
    if (saved === 'control' || saved === 'test') return saved
  } catch {
    // storage unavailable: assign for this visit only
  }
  const variant: Variant = random() < 0.5 ? 'control' : 'test'
  try {
    localStorage.setItem(key, variant)
  } catch {
    // storage unavailable: assign for this visit only
  }
  return variant
}

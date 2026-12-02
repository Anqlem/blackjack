/**
 * Thin analytics wrapper. For now it only logs in development;
 * later this is the single place to plug in PostHog (or similar).
 */
export function track(event: string, props: Record<string, unknown> = {}): void {
  if (import.meta.env.DEV) console.debug('[track]', event, props)
}

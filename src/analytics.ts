/**
 * Product analytics and experiments (PostHog).
 *
 * - The PostHog SDK is loaded lazily, so it never blocks the first render
 *   and stays out of the main bundle.
 * - Without VITE_POSTHOG_KEY (local dev, tests) nothing is sent: events are only logged.
 * - No cookies or localStorage: identity lives in memory for one page load,
 *   so no consent banner is needed. Trade-off: a "user" in PostHog is one visit.
 * - In production, requests go through our own nginx at /e/ (see nginx.conf),
 *   because ad blockers block *.posthog.com and would silently drop events.
 */
import type { PostHog } from 'posthog-js'

const KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined
const HOST =
  (import.meta.env.VITE_POSTHOG_HOST as string | undefined) ??
  (import.meta.env.DEV || typeof window === 'undefined' ? 'https://eu.i.posthog.com' : `${window.location.origin}/e`)

let client: PostHog | null = null
const pending: [string, Record<string, unknown>][] = []

const ready: Promise<PostHog | null> =
  KEY && typeof window !== 'undefined'
    ? import('posthog-js')
        .then(({ default: posthog }) => {
          posthog.init(KEY, {
            api_host: HOST,
            ui_host: 'https://eu.posthog.com',
            persistence: 'memory',
            person_profiles: 'identified_only',
            autocapture: false,
            capture_pageview: true,
            capture_pageleave: true,
            disable_session_recording: true,
            disable_surveys: true,
            capture_dead_clicks: false,
            respect_dnt: true,
          })
          client = posthog
          for (const [event, props] of pending.splice(0)) posthog.capture(event, props)
          return posthog
        })
        .catch(() => null) // blocked by an ad blocker or offline: the game must still work
    : Promise.resolve(null)

export function track(event: string, props: Record<string, unknown> = {}): void {
  if (import.meta.env.DEV) console.debug('[track]', event, props)
  if (client) client.capture(event, props)
  else if (KEY) pending.push([event, props])
}

/** Properties attached to every following event (e.g. the experiment variant). */
export function setSuperProperties(props: Record<string, unknown>): void {
  void ready.then((posthog) => posthog?.register(props))
}

export type Variant = 'control' | 'test'

/**
 * Resolves the variant of a PostHog experiment (multivariate flag with
 * "control" and "test" variants). Falls back to "control" when analytics is
 * off, blocked or slower than `timeoutMs`, so the UI never waits for long.
 *
 * `?exp-<flag>=test` in the URL forces a variant (for QA and e2e tests).
 */
export function getVariant(flag: string, timeoutMs = 1500): Promise<Variant> {
  const forced = new URLSearchParams(window.location.search).get(`exp-${flag}`)
  if (forced === 'control' || forced === 'test') return Promise.resolve(forced)

  const fromPostHog = ready.then(
    (posthog) =>
      new Promise<Variant>((resolve) => {
        if (!posthog) return resolve('control')
        posthog.onFeatureFlags(() => resolve(posthog.getFeatureFlag(flag) === 'test' ? 'test' : 'control'))
      }),
  )
  const timeout = new Promise<Variant>((resolve) => setTimeout(() => resolve('control'), timeoutMs))
  return Promise.race([fromPostHog, timeout])
}

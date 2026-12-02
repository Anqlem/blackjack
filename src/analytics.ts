/**
 * Product analytics and experiments (PostHog).
 *
 * - The PostHog SDK is loaded lazily, so it never blocks the first render
 *   and stays out of the main bundle. Nothing in the UI waits for it.
 * - Without VITE_POSTHOG_KEY (local dev, tests) nothing is sent: events are only logged.
 * - PostHog stores nothing in the browser (no cookies, no ID in localStorage): identity lives
 *   in memory for one page load. Trade-off: a "user" in PostHog is one visit.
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
const superProperties: Record<string, unknown> = {}

if (KEY && typeof window !== 'undefined') {
  import('posthog-js')
    .then(({ default: posthog }) => {
      posthog.init(KEY, {
        api_host: HOST,
        ui_host: 'https://eu.posthog.com',
        persistence: 'memory',
        person_profiles: 'identified_only',
        autocapture: false,
        // $pageview is sent by the app once the experiment variant is registered
        capture_pageview: false,
        capture_pageleave: true,
        // Variants are assigned in the browser (experiment.ts), so the UI never waits for /flags
        advanced_disable_feature_flags: true,
        disable_session_recording: true,
        disable_surveys: true,
        capture_dead_clicks: false,
        respect_dnt: true,
      })
      posthog.register(superProperties)
      client = posthog
      for (const [event, props] of pending.splice(0)) posthog.capture(event, props)
    })
    .catch(() => {}) // blocked by an ad blocker or offline: the game must still work
}

export function track(event: string, props: Record<string, unknown> = {}): void {
  if (import.meta.env.DEV) console.debug('[track]', event, props)
  if (client) client.capture(event, props)
  else if (KEY) pending.push([event, props])
}

/** Properties attached to every following event, including events queued before PostHog loaded. */
export function setSuperProperties(props: Record<string, unknown>): void {
  Object.assign(superProperties, props)
  client?.register(props)
}

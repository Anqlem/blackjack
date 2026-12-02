# Blackjack

Mobile-first blackjack built with React and TypeScript. Play money only.

**▶ Play: https://blackjack-mikhail.duckdns.org**

## Features

- 6-deck shoe with a cut card (~75% penetration), blackjack pays 3:2, dealer stands on soft 17
- Hit, stand, double down, split (up to 4 hands; split aces get one card each)
- Dealer peeks for blackjack, so naturals end the round immediately
- Card deal and flip animations on `transform`/`opacity` only; respects `prefers-reduced-motion`
- Thumb-zone controls, safe-area insets, works from 320px wide; keyboard shortcuts on desktop
  (`H` hit, `S` stand, `D` double, `P` split, `Enter` deal/rebet)
- Balance and round state are kept in `localStorage`

## Architecture

```
src/
  game/          pure game logic, no React
    cards.ts     shoe, seeded PRNG (mulberry32), Fisher–Yates shuffle
    hand.ts      hand values (soft/hard), blackjack and bust checks
    rules.ts     table rules as data (S17/H17, payout, limits)
    engine.ts    reducer: (state, action) → state
  components/    presentational components
  App.tsx        wires the reducer to the UI, timing of reveals
  analytics.ts   single entry point for event tracking
```

The engine is a pure reducer. It never mutates state, and randomness comes from a seed stored in
the state. Any round can therefore be replayed exactly, and tests can use a rigged shoe. React only
renders the state and times the animations.

## Running

```bash
npm install
npm run dev      # http://localhost:5173
npm test           # Vitest: unit + property-based tests (fast-check)
npm run test:e2e   # Playwright: end-to-end tests on mobile and desktop
npm run lighthouse # Lighthouse CI against the production build (run npm run build first)
npm run lint       # oxlint
npm run build      # type-check + production build
```

## Testing

| Layer | Tool | What it covers |
|---|---|---|
| Unit | Vitest + fast-check | Hand values, payouts, splits, doubles, dealer rules, reshuffling; property-based tests for soft/hard totals |
| End-to-end | Playwright | Full rounds in a real browser against the production build, on 412px and 320px phones and desktop |
| Performance | Lighthouse CI | Mobile profile, 3 runs; the build fails below the budgets in `lighthouserc.json` |

The e2e tests start the game with a **rigged shoe** written to `localStorage` before the page loads,
so every round is deterministic: a natural blackjack pays exactly 3:2, a split really produces two
hands, a double draws exactly one card. They also check things unit tests can't see: the dealer's
reveal holds the result back until the animation ends, progress survives a reload, the layout never
scrolls sideways on a 320px screen, and both variants of the A/B experiment render correctly.

**Lighthouse (mobile):** Performance 100, Accessibility 100, Best Practices 100, SEO 100 ·
LCP 0.8 s · CLS 0 · 78 kB transferred. PostHog is loaded lazily after the first render, so it does
not affect these numbers.

The Docker image is published only after unit tests, e2e tests and Lighthouse have all passed.

## Analytics and A/B testing

Events go to PostHog (EU cloud). The SDK is loaded lazily after the first render, in its own chunk,
so the main bundle grows by about 1 kB. In production all PostHog traffic goes through the site's own
nginx at `/e/` (a reverse proxy), because ad blockers block `*.posthog.com` and would silently drop
a large share of events. PostHog stores no cookies or IDs in the browser; the trade-off is that one
visit counts as one user. Analytics respects the player's privacy signals: with Do Not Track or
Global Privacy Control enabled, nothing is sent at all.

| Event | When | Key properties |
|---|---|---|
| `$pageview` | page load | |
| `round_started` | cards are dealt | `bet`, `method` (chips / rebet / preset), `rounds_this_visit`, `ms_to_first_round` |
| `player_action` | hit, stand, double, split | `action`, `hands` |
| `round_finished` | after the dealer reveal | `net`, `outcomes`, `doubled`, `balance` |
| `bankroll_reset` | player ran out of chips | |

Because the game engine is pure, the UI previews `reduce(state, action)` before dispatching and
tracks only what actually changed (a new round, a real move), never clicks that did nothing.

**Funnel:** visit → first round → second round → fifth round.

**Experiment `bet-presets`.** Hypothesis: one-tap stakes (10 / 25 / 50 / 100 that bet *and* deal)
get players into the first round faster and lead to more rounds per visit than chips + Deal.
- Control: chips, Clear, Deal, Rebet
- Test: four preset buttons
- Primary metric: `round_started` per visit. Secondary: `ms_to_first_round`.
- Guardrail: average `bet` must not drop.

The variant is assigned in the browser (50/50, saved so a returning player keeps it) and sent to
PostHog as `$feature/bet-presets` on every event, with `$pageview` as the exposure event. The UI never
waits for the network: an earlier version fetched the variant from PostHog feature flags, and the
betting controls stayed empty for over a second on slow connections. Force a variant for QA with
`?exp-bet-presets=test`.

Results: _to be added once there is enough traffic._

## Deployment

The app is a static build served by nginx in a small multi-stage Docker image
(Node builds and runs the tests, the final image contains only nginx and `dist/`).

```
git push ─▶ GitHub Actions: lint, tests, build
              └─▶ build image ─▶ ghcr.io/anqlem/blackjack:latest (+ :<commit sha>)
                                    ▲
homelab:  Watchtower polls GHCR every 60 s ─▶ pulls the new image, restarts the container
          Nginx Proxy Manager ─▶ HTTPS (Let's Encrypt) ─▶ blackjack:8090
```

Deployment is pull-based: the server is never exposed to CI and holds no deploy keys.
A commit that fails lint or tests never produces an image, so it never reaches the server.
Every image is also tagged with its commit SHA, so rolling back is one `docker run` away.

```bash
docker compose up -d                 # first start on the server
curl http://<server>:8090/healthz    # → ok
```

nginx caches hashed assets for a year (`immutable`) and always revalidates `index.html`,
so a new deploy is visible on the next page load.

## Roadmap

- [x] Docker image (nginx) deployed on a homelab server behind Nginx Proxy Manager (Let's Encrypt HTTPS)
- [x] Continuous deployment: GitHub Actions → GHCR → Watchtower
- [x] Product analytics (PostHog): event tracking, round funnel, A/B test on the betting UI
- [x] Playwright end-to-end tests on mobile and desktop viewports
- [x] Lighthouse CI performance budget
- [ ] Publish the A/B test results

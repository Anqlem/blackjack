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
npm test         # Vitest: unit + property-based tests (fast-check)
npm run lint     # oxlint
npm run build    # type-check + production build
```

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
- [ ] Kubernetes manifests
- [ ] Product analytics (PostHog): round funnel and an A/B test on the betting UI
- [ ] Playwright end-to-end tests on mobile and desktop viewports
- [ ] Lighthouse CI performance budget

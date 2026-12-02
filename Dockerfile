# --- Build stage: install dependencies, run tests, build static files ---
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Public PostHog project key, baked into the browser bundle at build time (empty = analytics off)
ARG VITE_POSTHOG_KEY=""
ENV VITE_POSTHOG_KEY=$VITE_POSTHOG_KEY
RUN npm test && npm run build

# --- Runtime stage: only nginx and the built files ---
FROM nginx:1.27-alpine

# CA bundle for verifying PostHog's TLS certificate in the /e/ reverse proxy
RUN apk add --no-cache ca-certificates

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz || exit 1

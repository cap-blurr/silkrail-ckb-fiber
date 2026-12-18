# SilkRail Express API Orchestrator (production container).
# Wallet keys (/app/fiber-nodes) and runtime state (/app/apps/api/data) are
# mounted at runtime — never baked into the image layer.
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable \
  && corepack prepare pnpm@10.28.0 --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY scripts/package.json scripts/package.json

RUN pnpm install --frozen-lockfile \
  --filter @silkrail/shared \
  --filter @silkrail/api \
  --filter @silkrail/scripts

COPY packages/shared packages/shared
COPY apps/api apps/api
COPY scripts scripts

ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV API_PORT=4000
ENV NODE_OPTIONS=--max-old-space-size=384

EXPOSE 4000

CMD ["pnpm", "--dir", "apps/api", "run", "start"]

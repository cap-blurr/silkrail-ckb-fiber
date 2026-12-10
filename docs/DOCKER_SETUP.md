# DOCKER_SETUP.md — Run SilkRail on any machine

Goal: the project runs identically on **Windows, macOS (Apple Silicon), and Linux (x86_64 or ARM)**. The only part that was ever machine-specific — the Fiber node — is now containerized, so no one needs a particular CPU, a committed binary, or WSL.

## Why this exists

Previously the Fiber cluster depended on three non-portable things:

1. A **single-architecture binary** committed at `tmp/fnn` (ARM/aarch64) — unrunnable on x86_64 or Windows.
2. A **PowerShell + WSL launcher** (`scripts/start-fiber-cluster.ps1`) that only worked on Windows.
3. **Hardcoded paths** like `/home/wwamb/.fiber/…`.

Docker removes all three. `docker/fiber.Dockerfile` downloads the **correct-architecture `fnn v0.10.1`** at build time and runs the proven 3-node localhost topology inside one container.

## Prerequisites (every machine)

- **Docker Desktop** (Windows/macOS) or Docker Engine + Compose v2 (Linux).
- **Node 20+ and pnpm 10+** — for the API and web app, which stay on the host (plain cross-platform JS; they don't need Docker).

## One-time secrets (per machine)

These are **gitignored on purpose** and are the only per-machine inputs:

| Secret | Path / var | What it is |
|---|---|---|
| Wallet keys | `fiber-nodes/merchant/ckb/key`, `fiber-nodes/hub/ckb/key`, `fiber-nodes/hk-desk/ckb/key` | The funded testnet wallet private keys. `fnn v0.10.1` **panics without them** and never generates one. |
| Key password | `FIBER_SECRET_KEY_PASSWORD` in `.env` | Password the three key files were encrypted with (default `silkrail-dev-testnet`). |

Get the keys one of two ways:

- **Copy from a teammate** who already funded the wallets — drop the three files into the matching `fiber-nodes/<role>/ckb/key` paths. The addresses/lock hashes stay the same, so the deployed sUSD mint, contracts, and any open channels keep working.
- **Fund fresh wallets yourself** (`pnpm --dir scripts run wallets:generate`, then fund via faucet) — ⚠️ this creates **new** addresses, so you must re-mint sUSD and re-anchor, because the on-chain identities change.

Copy `.env.example` to `.env` and fill in secrets you have (GLM key, Qadi key, wallet password). Anything left blank uses the transparent sandbox/deterministic fallback.

## Run it

```bash
# 1. Boot the Fiber cluster (builds the right-arch fnn on first run)
pnpm fiber:up          # == docker compose up -d
pnpm fiber:logs        # watch health; look for "[merchant] READY", etc.

# 2. (first time only) open the merchant<->hub<->hk-desk sUSD channels
pnpm fiber:channels    # == scripts/setup-fiber-channels.ts

# 3. Start the API + web on the host
pnpm dev

# 4. Stop the cluster when done
pnpm fiber:down
```

The cluster publishes its RPC on `127.0.0.1:8227` (merchant), `:8229` (hub), `:8231` (hk-desk) — the exact ports the API already expects, so nothing else changes.

## What runs where

| Piece | Where | Portable? |
|---|---|---|
| 3 × `fnn v0.10.1` nodes | Docker container (`silkrail/fiber:0.10.1`) | ✅ arch auto-selected at build |
| API orchestrator (`apps/api`) | Host, `pnpm dev` | ✅ Node is cross-platform |
| Web dashboard (`apps/web`) | Host, `pnpm dev` | ✅ Node is cross-platform |
| CKB L1 (contracts, sUSD, cells) | Public CKB testnet | ✅ already network-hosted |

## Notes

- **p2p vs RPC binding:** the three nodes talk to each other on `127.0.0.1` *inside* the container (co-located, as proven). The entrypoint rebinds only the JSON-RPC listener to `0.0.0.0` so Docker can forward it to the host. Host ports are bound to `127.0.0.1` only — not exposed to the LAN.
- **Biscuit auth:** per `AGENTS.md`, do not expose Fiber RPC on a public `0.0.0.0` interface without Biscuit bearer auth. The published ports here are loopback-only, which is fine for local dev; enable Biscuit before any remote exposure.
- **Containerizing the API too (optional):** add an `api` service to `docker-compose.yml` and set `FIBER_*_RPC=http://fiber:8227|8229|8231` so it reaches the cluster by service name instead of published ports.
- The old `tmp/fnn` ARM binary and `scripts/start-fiber-cluster.ps1` are no longer needed; the Docker path supersedes them.

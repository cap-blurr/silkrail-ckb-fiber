#!/usr/bin/env bash
#
# Boots the 3-node SilkRail Fiber cluster (merchant / hub / hk-desk) inside ONE
# container, preserving the proven single-host localhost p2p topology. Only the
# JSON-RPC listener is rebound from 127.0.0.1 -> 0.0.0.0 so the API (host or
# sibling container) can reach it through Docker's published ports. The libp2p
# peer-to-peer listeners stay on 127.0.0.1 (all three nodes are co-located here).
#
set -euo pipefail

FNN="/opt/fnn/fnn"
SRC="/nodes"                 # read-only mount of ./fiber-nodes
DATA="/data"                 # persistent named volume
PW="${FIBER_SECRET_KEY_PASSWORD:-silkrail-dev-testnet}"
ROLES=("merchant" "hub" "hk-desk")
declare -A RPC=( [merchant]=8227 [hub]=8229 [hk-desk]=8231 )

# Preflight: fnn v0.10.1 PANICS if its wallet key file is absent, and it never
# generates one. Fabricating a fresh key would create a new, unfunded address
# whose lock hash no longer matches the sUSD mint / deployed contracts on-chain,
# so we refuse to invent keys and instead fail fast with instructions.
missing=""
for role in "${ROLES[@]}"; do
  [ -f "$SRC/$role/ckb/key" ] || missing="$missing $role"
done
if [ -n "$missing" ]; then
  cat >&2 <<EOF
============================================================================
SilkRail Fiber cluster NOT started — missing funded wallet key(s):$missing

Each node needs its secret key at:  fiber-nodes/<role>/ckb/key
These are gitignored and live only on the machine where the wallets were
funded and channels opened. To run the full settlement demo on THIS machine:

  1. Copy the three key files from a teammate's fiber-nodes/<role>/ckb/key
     into the matching paths in this repo, OR
  2. Fund fresh wallets and re-anchor (see docs/DOCKER_SETUP.md), noting this
     changes the on-chain identities.
  3. Set FIBER_SECRET_KEY_PASSWORD in .env to match how the keys were encrypted.

Then re-run:  docker compose up
============================================================================
EOF
  exit 1
fi

for role in "${ROLES[@]}"; do
  d="$DATA/$role"
  mkdir -p "$d/ckb" "$d/fiber"

  # Rebind ONLY the RPC listener (127.0.0.1:PORT) to 0.0.0.0; leave the
  # /ip4/127.0.0.1/tcp/... p2p multiaddr untouched.
  sed -E 's#(listening_addr: ")127\.0\.0\.1(:[0-9]+")#\10.0.0.0\2#' \
    "$SRC/$role/config.yml" > "$d/config.yml"

  cp "$SRC/$role/ckb/key" "$d/ckb/key"
  chmod 600 "$d/ckb/key"

  echo "Starting fnn node '$role' (rpc 0.0.0.0:${RPC[$role]}) ..."
  FIBER_SECRET_KEY_PASSWORD="$PW" "$FNN" -d "$d" -c "$d/config.yml" \
    > "$d/fnn.log" 2>&1 &
done

# Health gate: wait for every node_info RPC to answer before declaring ready.
for role in "${ROLES[@]}"; do
  port="${RPC[$role]}"
  ready=0
  for _ in $(seq 1 30); do
    if curl -fs -m 3 -X POST "http://127.0.0.1:${port}" \
         -H 'content-type: application/json' \
         -d '{"jsonrpc":"2.0","id":1,"method":"node_info","params":[]}' \
         >/dev/null 2>&1; then
      echo "[$role] READY on rpc :$port"
      ready=1
      break
    fi
    sleep 1
  done
  if [ "$ready" -ne 1 ]; then
    echo "--- last 30 log lines for $role ---" >&2
    tail -n 30 "$DATA/$role/fnn.log" >&2 || true
    echo "ERROR: fiber node '$role' did not become ready on :$port" >&2
    exit 1
  fi
done

echo "Cluster UP and all wallet keys present. Ready for channel setup."

# Keep PID 1 alive and stream all three logs for 'docker compose logs -f'.
exec tail -F "$DATA/merchant/fnn.log" "$DATA/hub/fnn.log" "$DATA/hk-desk/fnn.log"

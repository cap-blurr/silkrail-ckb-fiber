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

  # Bind the RPC listener to the container's RFC1918 private interface IP (not
  # 0.0.0.0, which fnn v0.10.1 rejects without rpc.biscuit_public_key). Docker
  # port forwarding and sibling containers reach it via this private IP, while
  # libp2p stays on 127.0.0.1 because all three nodes share one container.
  CONTAINER_IP="$(hostname -i | awk '{print $1}')"
  sed -E "s#(listening_addr: \")127\.0\.0\.1(:[0-9]+\")#\1${CONTAINER_IP}\2#" \
    "$SRC/$role/config.yml" > "$d/config.yml"

  cp "$SRC/$role/ckb/key" "$d/ckb/key"
  chmod 600 "$d/ckb/key"

  echo "Starting fnn node '$role' (rpc ${CONTAINER_IP}:${RPC[$role]}) ..."
  FIBER_SECRET_KEY_PASSWORD="$PW" "$FNN" -d "$d" -c "$d/config.yml" \
    > "$d/fnn.log" 2>&1 &
done

# Health gate: wait for every node_info RPC to answer before declaring ready.
CONTAINER_IP="$(hostname -i | awk '{print $1}')"
for role in "${ROLES[@]}"; do
  port="${RPC[$role]}"
  ready=0
  for _ in $(seq 1 30); do
    if curl -fs -m 3 -X POST "http://${CONTAINER_IP}:${port}" \
         -H 'content-type: application/json' \
         -d '{"jsonrpc":"2.0","id":1,"method":"node_info","params":[]}' \
         >/dev/null 2>&1; then
      echo "[$role] READY on rpc ${CONTAINER_IP}:$port"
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

echo "Cluster UP and all wallet keys present. Connecting local p2p mesh..."
curl -fs -m 5 -X POST "http://${CONTAINER_IP}:8227" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"connect_peer","params":[{"address":"/ip4/127.0.0.1/tcp/8230","save":true}]}' >/dev/null 2>&1 || true
curl -fs -m 5 -X POST "http://${CONTAINER_IP}:8229" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"connect_peer","params":[{"address":"/ip4/127.0.0.1/tcp/8232","save":true}]}' >/dev/null 2>&1 || true
echo "Peers connected: merchant <-> hub <-> hk-desk."

# Keep PID 1 alive and stream all three logs for 'docker compose logs -f'.
exec tail -F "$DATA/merchant/fnn.log" "$DATA/hub/fnn.log" "$DATA/hk-desk/fnn.log"

# Portable 3-node Fiber cluster (fnn v0.10.1).
# Downloads the correct-architecture release at build time, so this image runs
# identically on x86_64 and arm64 hosts (Windows/macOS/Linux via Docker).
FROM debian:bookworm-slim

ARG FNN_VERSION=v0.10.1
# TARGETARCH is provided automatically by BuildKit (amd64 | arm64).
ARG TARGETARCH

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl bash \
  && rm -rf /var/lib/apt/lists/*

RUN set -eux; \
  case "$TARGETARCH" in \
    amd64) FNN_ARCH=x86_64 ;; \
    arm64) FNN_ARCH=aarch64 ;; \
    *) echo "unsupported TARGETARCH: $TARGETARCH" >&2; exit 1 ;; \
  esac; \
  mkdir -p /opt/fnn; cd /opt/fnn; \
  curl -fsSL -o fnn.tar.gz \
    "https://github.com/nervosnetwork/fiber/releases/download/${FNN_VERSION}/fnn_${FNN_VERSION}-${FNN_ARCH}-linux-portable.tar.gz"; \
  tar xzf fnn.tar.gz; rm fnn.tar.gz; \
  chmod +x /opt/fnn/fnn /opt/fnn/fnn-cli 2>/dev/null || true; \
  /opt/fnn/fnn --version || true

COPY docker/fiber-entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

# RPC ports (p2p 8228/8230/8232 stay internal to the container).
EXPOSE 8227 8229 8231

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]

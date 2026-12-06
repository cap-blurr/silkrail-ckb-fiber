param(
  [switch]$Stop,
  [switch]$Foreground
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$WinPathFwd = $RepoRoot.Path -replace '\\', '/'
$WslRepoRoot = (wsl -d Ubuntu -- wslpath -a $WinPathFwd).Trim()

if ($Stop) {
  Write-Host "Stopping WSL2 Fiber cluster..."
  wsl -d Ubuntu -- bash -lc "pkill -f '/home/wwamb/.fiber/fnn' || true; pkill -f 'silkrail-wsl-keepalive' || true"
  Write-Host "Stopped."
  exit 0
}

if (-not $Foreground) {
  Start-Process -FilePath "wsl.exe" -ArgumentList "-d", "Ubuntu", "--", "bash", "-c", "exec -a silkrail-wsl-keepalive sleep 86400" -WindowStyle Hidden
  Start-Sleep -Milliseconds 500
}

Write-Host "Starting 3-node fnn v0.10.1 Fiber cluster in WSL2 Ubuntu (repo=$WslRepoRoot)..."
$StartScript = @'
set -euo pipefail
REPO_ROOT="__REPO_ROOT__"
pkill -f '/home/wwamb/.fiber/fnn' || true
sleep 1
mkdir -p "$HOME/.fiber-cluster"
for role in merchant hub hk-desk; do
  mkdir -p "$HOME/.fiber-cluster/$role/ckb" "$HOME/.fiber-cluster/$role/fiber"
  cp "$REPO_ROOT/fiber-nodes/$role/config.yml" "$HOME/.fiber-cluster/$role/config.yml"
  cp "$REPO_ROOT/fiber-nodes/$role/ckb/key" "$HOME/.fiber-cluster/$role/ckb/key"
  chmod 600 "$HOME/.fiber-cluster/$role/ckb/key"
  FIBER_SECRET_KEY_PASSWORD="silkrail-dev-testnet" setsid /home/wwamb/.fiber/fnn -d "$HOME/.fiber-cluster/$role" -c "$HOME/.fiber-cluster/$role/config.yml" > "$HOME/.fiber-cluster/$role/fnn.log" 2>&1 < /dev/null &
done
sleep 2
pgrep -a fnn || true
'@

$Rendered = $StartScript.Replace("__REPO_ROOT__", $WslRepoRoot)
$Rendered | wsl -d Ubuntu -- sh -c "tr -d '\r' | bash -l"

$Nodes = @(
  @{ Name = "merchant"; Rpc = "http://127.0.0.1:8227" },
  @{ Name = "hub"; Rpc = "http://127.0.0.1:8229" },
  @{ Name = "hk-desk"; Rpc = "http://127.0.0.1:8231" }
)

foreach ($node in $Nodes) {
  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    try {
      $body = '{"jsonrpc":"2.0","id":1,"method":"node_info","params":[]}'
      $resp = Invoke-RestMethod -Uri $node.Rpc -Method Post -ContentType "application/json" -Body $body -TimeoutSec 3
      if ($resp.result -and ($resp.result.pubkey -or $resp.result.node_id)) {
        $id = if ($resp.result.pubkey) { $resp.result.pubkey } else { $resp.result.node_id }
        Write-Host ("[{0}] READY | pubkey={1} | addrs={2}" -f $node.Name, $id, ($resp.result.addresses -join ", "))
        $ready = $true
        break
      }
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  if (-not $ready) {
    Write-Host "--- Log tail for $($node.Name) ---"
    wsl -d Ubuntu -- bash -lc "tail -n 30 ~/.fiber-cluster/$($node.Name)/fnn.log || true"
    throw "Fiber node $($node.Name) failed to respond on $($node.Rpc)."
  }
}

if ($Foreground) {
  Write-Host "Cluster healthy. Holding WSL2 session open in foreground..."
  wsl -d Ubuntu -- bash -lc "exec -a silkrail-wsl-keepalive sleep 86400"
}

$ErrorActionPreference = 'Stop'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error 'Node.js 18+ is required. Install it from https://nodejs.org and re-run this script.'
  exit 1
}
$script = Join-Path $PSScriptRoot 'install.mjs'
& node $script @args
exit $LASTEXITCODE

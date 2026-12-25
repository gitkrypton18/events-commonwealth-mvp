param(
    [switch]$Lan,
    [int]$Port = 8000
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "== Amdavad 2030 Carbon OS Backend ==" -ForegroundColor Green
Write-Host "Ensuring database schema, demo users, and root Excel login sheet..." -ForegroundColor Cyan
python -m app.seed

$BindHost = if ($Lan) { "0.0.0.0" } else { "127.0.0.1" }
Write-Host "Starting FastAPI on http://${BindHost}:${Port} (docs: /docs)" -ForegroundColor Green
if ($Lan) {
    Write-Host "LAN mode enabled: share your local Wi-Fi IP on port ${Port} (trusted office network only)." -ForegroundColor Yellow
}
python -m uvicorn app.main:app --host $BindHost --port $Port --reload

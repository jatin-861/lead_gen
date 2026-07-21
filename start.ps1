# LeadForge - one command: starts backend + frontend together
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Set-Location $Root

if (-not (Test-Path "node_modules")) {
    Write-Host "[LeadForge] Installing dependencies..."
    npm run install:all
}

Write-Host "[LeadForge] Starting backend + frontend (npm run dev)..."
npm run dev

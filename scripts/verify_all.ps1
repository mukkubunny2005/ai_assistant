# Verify backend pytest and frontend build, lint, and Vitest suite locally
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")

Write-Host "=== Running Backend Pytest ==="
Push-Location (Join-Path $Root "backend")
& ".\.venv\Scripts\pytest.exe" -v
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Pop-Location

Write-Host "=== Running Frontend Build, Lint, and Tests ==="
Push-Location (Join-Path $Root "frontend")
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& npm.cmd run lint
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& npm.cmd test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Pop-Location

Write-Host "=== All Automated Checks Passed ==="

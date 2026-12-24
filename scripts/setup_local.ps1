# Initialize local .env files from .env.example without overwriting existing files
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

$BackendEnv = Join-Path $Root "backend\.env"
$BackendExample = Join-Path $Root "backend\.env.example"
$FrontendEnv = Join-Path $Root "frontend\.env"
$FrontendExample = Join-Path $Root "frontend\.env.example"

if (-not (Test-Path $BackendEnv)) {
    Copy-Item $BackendExample $BackendEnv
    $PythonExe = Join-Path $Root "backend\.venv\Scripts\python.exe"
    if (Test-Path $PythonExe) {
        $Key = & $PythonExe -c "import os, base64; print(base64.b64encode(os.urandom(32)).decode())"
        $Content = Get-Content $BackendEnv -Raw
        $Content = $Content.Replace("replace-with-32-byte-base64-key", $Key.Trim())
        Set-Content -Path $BackendEnv -Value $Content -Encoding UTF8
        Write-Host "Created backend\.env with generated CREDENTIALS_ENCRYPTION_MASTER_KEY."
    } else {
        Write-Host "Created backend\.env from example."
    }
} else {
    Write-Host "backend\.env already exists (preserved)."
}

if (-not (Test-Path $FrontendEnv)) {
    Copy-Item $FrontendExample $FrontendEnv
    Write-Host "Created frontend\.env from example."
} else {
    Write-Host "frontend\.env already exists (preserved)."
}

Write-Host "Next: replace [YOUR-DATABASE-PASSWORD] and Supabase keys in backend\.env and frontend\.env."

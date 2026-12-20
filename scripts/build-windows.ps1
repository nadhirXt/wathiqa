$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$OutDir = Join-Path $RootDir "releases\windows"

Set-Location $RootDir
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

foreach ($tool in @("node", "npm", "cargo")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-Error "Outil manquant : $tool. Installez Node.js LTS et Rust (rustup) puis relancez ce script."
    }
}

if (-not (Test-Path (Join-Path $RootDir "node_modules"))) {
    Write-Host "[1/4] Installation des dependances npm..."
    npm ci
}

Write-Host "[2/4] Build frontend (TypeScript + Vite)..."
npm run build

Write-Host "[3/4] Build Tauri Windows (.exe NSIS + .msi)..."
npx tauri build --bundles nsis,msi --ignore-version-mismatches

Write-Host "[4/4] Copie des installeurs dans $OutDir ..."
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $OutDir "*.exe"), (Join-Path $OutDir "*.msi")
Copy-Item -Force (Join-Path $RootDir "src-tauri\target\release\bundle\nsis\*.exe") $OutDir
Copy-Item -Force (Join-Path $RootDir "src-tauri\target\release\bundle\msi\*.msi") $OutDir

Write-Host ""
Write-Host "Installeurs Windows prets :"
Get-ChildItem $OutDir | Format-Table Name, Length

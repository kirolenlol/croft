# Per-user installer. Run from an extracted, trusted Croft release with Node and pnpm on PATH.
$ErrorActionPreference = "Stop"
$source = Split-Path -Parent $PSScriptRoot
$destination = Join-Path $env:LOCALAPPDATA "Croft\app"
if (Test-Path -LiteralPath $destination) { throw "An existing Croft installation was found. Keep it or choose a clean installation folder." }
Get-Command node,pnpm.cmd | Out-Null
New-Item -ItemType Directory -Path $destination | Out-Null
foreach ($relative in @("apps/server/src","apps/server/tests","apps/server/package.json","apps/web/src","apps/web/public","apps/web/package.json","apps/web/index.html","apps/web/vite.config.ts","packages/shared/src","packages/shared/package.json","package.json","tsconfig.json","pnpm-lock.yaml","pnpm-workspace.yaml","LICENSE","install/Start.cmd")) {
    $target = Join-Path $destination $relative
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
    Copy-Item -LiteralPath (Join-Path $source $relative) -Destination $target -Recurse
}
Push-Location $destination
try {
    pnpm.cmd install --frozen-lockfile
    if ($LASTEXITCODE) { throw "Dependency installation failed." }
    pnpm.cmd build
    if ($LASTEXITCODE) { throw "Build failed." }
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Programs")) "Croft.lnk"))
    $shortcut.TargetPath = Join-Path $destination "install\Start.cmd"
    $shortcut.WorkingDirectory = $destination
    $shortcut.Save()
    Write-Host "Croft is installed. Launch Croft from the Start menu."
} finally { Pop-Location }

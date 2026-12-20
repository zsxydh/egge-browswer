# Eggy dev helper (ASCII only: PowerShell 5.1 reads .ps1 as ANSI, keep this file English)
#   powershell -File tools/dev.ps1 restart
#   powershell -File tools/dev.ps1 shot   eggy://settings  debug-foo.png
#   powershell -File tools/dev.ps1 menu   eggy://newtab    debug-menu.png
#   powershell -File tools/dev.ps1 push   "commit message"
#   powershell -File tools/dev.ps1 check
param(
  [Parameter(Mandatory = $true, Position = 0)][string]$Cmd,
  [Parameter(Position = 1)][string]$A1,
  [Parameter(Position = 2)][string]$A2,
  [Parameter(Position = 3)][string]$A3
)

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$exe = Join-Path $root 'node_modules\electron\dist\electron.exe'

function Stop-App {
  Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force | Out-Null
  Start-Sleep -Milliseconds 900
}

function Start-App([string]$url) {
  Remove-Item Env:EGGY_* -ErrorAction SilentlyContinue
  $eargs = @('.')
  if ($url) { $eargs += $url }
  Start-Process -FilePath $exe -ArgumentList $eargs -WorkingDirectory $root
  Start-Sleep -Seconds 4
  (Get-Process electron -ErrorAction SilentlyContinue | Measure-Object).Count
}

switch ($Cmd) {
  'restart' { Stop-App; Start-App $A1 }
  'shot' {
    Stop-App
    $env:EGGY_DEBUG = '1'
    Remove-Item Env:EGGY_SHOT, Env:EGGY_SHOT_MENU, Env:EGGY_EXEC -ErrorAction SilentlyContinue
    if ($A2) { $env:EGGY_SHOT_PAGE = Join-Path $root $A2 } else { $env:EGGY_SHOT_PAGE = Join-Path $root 'debug-page.png' }
    if ($A3) { $env:EGGY_EXEC = $A3 }
    if (-not $A1) { $A1 = 'eggy://newtab' }
    & $exe . $A1 2>&1 | Select-String -Pattern '\[shot\]|\[exec\]|\[probe\]' | ForEach-Object { $_.Line }
    Remove-Item Env:EGGY_* -ErrorAction SilentlyContinue
  }
  'menu' {
    Stop-App
    $env:EGGY_DEBUG = '1'
    Remove-Item Env:EGGY_SHOT_PAGE, Env:EGGY_EXEC -ErrorAction SilentlyContinue
    $env:EGGY_SHOT = Join-Path $root 'debug-shell.png'
    if ($A2) { $env:EGGY_SHOT_MENU = Join-Path $root $A2 } else { $env:EGGY_SHOT_MENU = Join-Path $root 'debug-menu.png' }
    if (-not $A1) { $A1 = 'eggy://newtab' }
    & $exe . $A1 2>&1 | Select-String -Pattern '\[shot\]' | ForEach-Object { $_.Line }
    Remove-Item Env:EGGY_* -ErrorAction SilentlyContinue
  }
  'push' {
    if (-not $A1) { $A1 = 'chore: update' }
    git add -A
    git -c user.name=zsxydh -c user.email=zsxydh@users.noreply.github.com commit -m $A1 | Select-Object -Last 2
    git -c http.curloptResolve='github.com:443:140.82.113.3' push origin main 2>&1 | Select-Object -Last 2
  }
  'check' {
    Get-ChildItem src\main -Filter *.js -Recurse | ForEach-Object {
      node --check $_.FullName
      if ($LASTEXITCODE -eq 0) { "ok  $($_.Name)" } else { "ERR $($_.Name)" }
    }
  }
  default { "unknown command: $Cmd (restart / shot / menu / push / check)" }
}

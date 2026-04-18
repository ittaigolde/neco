param(
  [ValidateSet('relaxed', 'never', 'danger')]
  [string] $Mode = 'relaxed',

  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]] $CodexArgs
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

Write-Host "Starting Codex in $Mode mode for:" -ForegroundColor Cyan
Write-Host "  $repoRoot"
Write-Host ""

if ($Mode -eq 'relaxed') {
  Write-Host "Mode: sandboxed, fewer prompts. Codex asks mainly if sandboxed execution fails." -ForegroundColor Yellow
  & codex --cd $repoRoot --sandbox workspace-write --ask-for-approval on-failure @CodexArgs
  exit $LASTEXITCODE
}

if ($Mode -eq 'never') {
  Write-Host "Mode: sandboxed, no approval prompts. Blocked commands fail instead of asking." -ForegroundColor Yellow
  & codex --cd $repoRoot --sandbox workspace-write --ask-for-approval never @CodexArgs
  exit $LASTEXITCODE
}

Write-Host "Mode: no approvals and no sandbox. This lets Codex run arbitrary commands on this machine." -ForegroundColor Red
$answer = Read-Host 'Type DANGER to continue'
if ($answer -ne 'DANGER') {
  Write-Host "Cancelled." -ForegroundColor Yellow
  exit 1
}

& codex --cd $repoRoot --dangerously-bypass-approvals-and-sandbox @CodexArgs
exit $LASTEXITCODE

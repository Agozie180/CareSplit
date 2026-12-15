param([string]$Task = 'start')
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $project 'tools/node-v26.15.0-win-x64'
if (Test-Path (Join-Path $runtime 'node.exe')) { $env:PATH = $runtime + ';' + $env:PATH }
Push-Location -LiteralPath $project
try {
  & npm run $Task
  exit $LASTEXITCODE
} finally { Pop-Location }

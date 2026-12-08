# Sobe o portal (chamado pela tarefa agendada). Guarda o log em logs\portal.log (até ~5 MB; o anterior vira .1).
# -Node: caminho do node.exe (a tarefa roda fora da sessão do usuário e pode não ter o PATH dele).
param([string]$Node = 'node')
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz
New-Item -ItemType Directory -Force -Path 'logs' | Out-Null
$log = Join-Path $raiz 'logs\portal.log'
if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) { Move-Item $log "$log.1" -Force }
# O próprio portal grava o log (UTF-8) no arquivo indicado em PORTAL_LOG.
$env:PORTAL_LOG = $log
& $Node 'src\portal.ts' *> $null
exit $LASTEXITCODE

# Instala o Portal Local: libera o firewall e agenda o portal para subir quando você entra no Windows.
# Uso (PowerShell como administrador):  powershell -ExecutionPolicy Bypass -File scripts\instalar.ps1
# Rodar de novo atualiza as regras e a tarefa, sem duplicar. Nenhuma porta é aberta no roteador.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot

$admin = (New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    Write-Host ("Este script precisa ser executado como administrador. Abra o menu Iniciar, procure 'Windows PowerShell', " +
        "clique com o botão direito em 'Executar como administrador' e rode de novo:`n  powershell -ExecutionPolicy Bypass -File `"$PSCommandPath`"") -ForegroundColor Red
    exit 1
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host 'Node.js não encontrado. Instale o Node.js 24 ou mais recente e rode de novo.' -ForegroundColor Red
    exit 1
}
if (-not (Test-Path (Join-Path $raiz 'node_modules'))) {
    Write-Host 'Instalando dependências (npm install)...'
    Push-Location $raiz; try { npm install --omit=dev | Out-Null } finally { Pop-Location }
}

# 1) Firewall: só rede Privada.
$regras = @(
    @{ Nome = 'PortalLocal-TCP-80';   Protocolo = 'TCP'; Porta = 80;   Descricao = 'Portal Local: páginas dos apps da casa (somente rede Privada).' },
    @{ Nome = 'PortalLocal-UDP-5353'; Protocolo = 'UDP'; Porta = 5353; Descricao = 'Portal Local: nomes .local dos apps (mDNS, somente rede Privada).' }
)
foreach ($r in $regras) {
    $params = @{ Description = $r.Descricao; Direction = 'Inbound'; Protocol = $r.Protocolo; LocalPort = $r.Porta; Profile = 'Private'; Action = 'Allow'; Enabled = 'True' }
    if (Get-NetFirewallRule -Name $r.Nome -ErrorAction SilentlyContinue) {
        Set-NetFirewallRule -Name $r.Nome -NewDisplayName $r.Nome @params
        Write-Host "Regra de firewall atualizada: $($r.Nome)." -ForegroundColor Green
    } else {
        New-NetFirewallRule -Name $r.Nome -DisplayName $r.Nome @params | Out-Null
        Write-Host "Regra de firewall criada: $($r.Nome)." -ForegroundColor Green
    }
}

# 2) Tarefa agendada, em segundo plano e sem janela: "executar estando o usuário conectado ou não" (S4U,
#    sem guardar senha). Sobe quando o PC liga e ao entrar no Windows; reinicia se cair.
$tarefa = 'Portal Local'
$node = (Get-Command node).Source
if (Get-ScheduledTask -TaskName $tarefa -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $tarefa -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'portal\.ts' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
$acao = New-ScheduledTaskAction -Execute 'powershell.exe' -WorkingDirectory $raiz `
    -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$raiz\scripts\iniciar.ps1`" -Node `"$node`""
$gatilhos = @(
    (New-ScheduledTaskTrigger -AtStartup),
    (New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME")
)
$config = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 10 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
$quem = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType S4U -RunLevel Limited
Register-ScheduledTask -TaskName $tarefa -Action $acao -Trigger $gatilhos -Settings $config -Principal $quem `
    -Description 'Portal Local: nomes .local e porta 80 para os apps da casa (segundo plano, sem janela).' -Force | Out-Null
Write-Host "Tarefa agendada: '$tarefa' (ao ligar o PC e ao entrar no Windows, sem janela)." -ForegroundColor Green

Start-ScheduledTask -TaskName $tarefa
Start-Sleep -Seconds 3
if (Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue) {
    Write-Host 'Portal no ar, em segundo plano. Pode fechar esta janela. Log em logs\portal.log.' -ForegroundColor Green
} else {
    Write-Host 'O portal não subiu. Veja logs\portal.log.' -ForegroundColor Yellow
}

foreach ($rede in Get-NetConnectionProfile) {
    if ($rede.NetworkCategory -eq 'Public') {
        Write-Host "A rede '$($rede.Name)' está como Pública: os outros aparelhos não vão conseguir abrir. Mude para Privada nas configurações de rede do Windows." -ForegroundColor Yellow
    }
}

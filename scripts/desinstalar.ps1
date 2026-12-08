# Remove a tarefa agendada e as regras de firewall do Portal Local (PowerShell como administrador).
$admin = (New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Execute como administrador.' -ForegroundColor Red; exit 1 }

if (Get-ScheduledTask -TaskName 'Portal Local' -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName 'Portal Local' -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName 'Portal Local' -Confirm:$false
    Write-Host 'Tarefa agendada removida.' -ForegroundColor Green
}
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'portal\.ts' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host "Portal encerrado (PID $($_.ProcessId))." }
foreach ($n in 'PortalLocal-TCP-80', 'PortalLocal-UDP-5353') {
    if (Get-NetFirewallRule -Name $n -ErrorAction SilentlyContinue) { Remove-NetFirewallRule -Name $n; Write-Host "Regra removida: $n." -ForegroundColor Green }
}

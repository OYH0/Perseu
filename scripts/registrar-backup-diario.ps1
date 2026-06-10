# Registra o backup diário no Agendador de Tarefas do Windows (03:00).
# Rodar UMA vez (PowerShell como usuário normal). Remover: schtasks /delete /tn "Perseu Backup" /f
$root = Split-Path $PSScriptRoot -Parent
$cmd = "powershell -NoProfile -ExecutionPolicy Bypass -File `"$root\scripts\backup.ps1`""
schtasks /create /tn "Perseu Backup" /tr $cmd /sc daily /st 03:00 /f
Write-Host 'Tarefa "Perseu Backup" registrada (diária, 03:00).'
Write-Host 'Teste agora com: schtasks /run /tn "Perseu Backup"'

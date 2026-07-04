# ============================================================
#  Registra as tarefas de backup no Agendador do Windows. Rodar UMA vez
#  (re-rodar atualiza). Remover: Unregister-ScheduledTask -TaskName 'Perseu *'
#
#  Tarefas:
#   - "Perseu Backup"             diário 03:00 → scripts\backup.ps1
#   - "Perseu Backup Verificacao" diário 09:00 → scripts\verificar-backup.ps1 -Popup
#  Ambas com StartWhenAvailable: execução perdida (máquina desligada) roda
#  assim que possível — corrige o P1 do BACKUP_AUDIT.md (03:00 perdida = sem backup).
#
#  Cópia externa (P2): persiste BACKUP_DIR_EXTERNO no ambiente do usuário:
#    .\scripts\registrar-backup-diario.ps1 -BackupDirExterno "D:\Backups\Perseu"
# ============================================================
param([string]$BackupDirExterno)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

if ($BackupDirExterno) {
  New-Item -ItemType Directory -Force $BackupDirExterno | Out-Null
  [Environment]::SetEnvironmentVariable('BACKUP_DIR_EXTERNO', $BackupDirExterno, 'User')
  $env:BACKUP_DIR_EXTERNO = $BackupDirExterno
  Write-Host "BACKUP_DIR_EXTERNO (usuário) = $BackupDirExterno" -ForegroundColor Green
} elseif (-not [Environment]::GetEnvironmentVariable('BACKUP_DIR_EXTERNO', 'User')) {
  Write-Host 'AVISO: BACKUP_DIR_EXTERNO não definido — backups ficarão só neste disco (P2 do BACKUP_AUDIT).' -ForegroundColor Yellow
}

$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)

$acaoBackup = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$root\scripts\backup.ps1`""
Register-ScheduledTask -TaskName 'Perseu Backup' -Action $acaoBackup `
  -Trigger (New-ScheduledTaskTrigger -Daily -At 03:00) -Settings $settings -Force | Out-Null
Write-Host 'Tarefa "Perseu Backup" registrada (diária 03:00, roda perdidas ao ligar).'

$acaoVerif = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$root\scripts\verificar-backup.ps1`" -Popup"
Register-ScheduledTask -TaskName 'Perseu Backup Verificacao' -Action $acaoVerif `
  -Trigger (New-ScheduledTaskTrigger -Daily -At 09:00) -Settings $settings -Force | Out-Null
Write-Host 'Tarefa "Perseu Backup Verificacao" registrada (diária 09:00, popup em falha).'

Write-Host 'Teste agora: schtasks /run /tn "Perseu Backup"  e  .\scripts\verificar-backup.ps1'

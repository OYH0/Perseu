# ============================================================
#  Verificação de backup (P1 do BACKUP_AUDIT.md): existe backup VÁLIDO recente?
#  - Válido = arquivo .dump com tamanho > 0 (pasta vazia não conta).
#  - Também acusa se o último status registrado (ultimo-status.json) foi falha.
#  - Sai com exit 1 em alerta (integrável a qualquer monitor).
#  Uso manual:   .\scripts\verificar-backup.ps1
#  Agendado:     via registrar-backup-diario.ps1 (diário 09:00, com -Popup)
#  Parâmetros:   -MaxHoras 26 (janela) · -Popup (janela visível ao usuário)
# ============================================================
param(
  [double]$MaxHoras = 26,
  [switch]$Popup
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$pasta = Join-Path $root 'backups'

# dump válido mais recente (ignora arquivos 0 KB e pastas vazias)
$ultimo = Get-ChildItem $pasta -Recurse -Filter '*.dump' -ErrorAction SilentlyContinue |
  Where-Object { $_.Length -gt 0 } |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
$idadeHoras = if ($ultimo) { (New-TimeSpan -Start $ultimo.LastWriteTime -End (Get-Date)).TotalHours } else { [double]::MaxValue }

# último status registrado pelo backup.ps1 (se houver)
$status = $null
$statusPath = Join-Path $pasta 'ultimo-status.json'
if (Test-Path $statusPath) {
  try { $status = Get-Content $statusPath -Raw | ConvertFrom-Json } catch { $status = $null }
}

$problemas = @()
if ($idadeHoras -gt $MaxHoras) {
  $problemas += if ($ultimo) { "sem backup válido há $([math]::Round($idadeHoras,1))h (limite ${MaxHoras}h; último: $($ultimo.Name) de $($ultimo.LastWriteTime))" }
                else { 'NENHUM backup válido encontrado' }
}
if ($null -ne $status -and -not $status.ok) {
  $problemas += "última execução do backup FALHOU em $($status.quando): $($status.erro)"
}
if ($null -ne $status -and $status.ok -and -not $status.copiaExterna) {
  Write-Host 'AVISO: backup sem cópia externa (BACKUP_DIR_EXTERNO não definido).' -ForegroundColor Yellow
}

if ($problemas.Count -eq 0) {
  Write-Host ("OK: backup válido há {0:N1}h ({1})" -f $idadeHoras, $ultimo.Name) -ForegroundColor Green
  exit 0
}

$msg = "ALERTA DE BACKUP (Perseu):`n- " + ($problemas -join "`n- ") + "`n`nRode .\scripts\backup.ps1 e investigue (BACKUP_AUDIT.md)."
Write-Host $msg -ForegroundColor Red
if ($Popup) {
  # Janela visível até o usuário fechar — o alerta não pode ser silencioso (P1).
  (New-Object -ComObject WScript.Shell).Popup($msg, 0, 'Perseu — ALERTA de backup', 48) | Out-Null
}
exit 1

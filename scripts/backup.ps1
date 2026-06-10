# ============================================================
#  Backup diário (#63): bancos CRM + PDV (pg_dump via Docker) e uploads.
#  - Saída:    .\backups\AAAA-MM-DD_HHmm\
#  - Retenção: 30 dias (apaga pastas mais antigas)
#  - Cópia externa opcional: defina BACKUP_DIR_EXTERNO (ex.: D:\Backups\Perseu
#    ou uma pasta sincronizada com nuvem). NUNCA confie em um local só.
#  Uso manual:  .\scripts\backup.ps1
#  Agendado:    .\scripts\registrar-backup-diario.ps1 (03:00 todo dia)
# ============================================================
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$dir = Join-Path $root "backups\$stamp"
New-Item -ItemType Directory -Force $dir | Out-Null

Write-Host "==> Backup em $dir"

# 1) Bancos (formato custom -Fc: compacto e restaurável com pg_restore)
foreach ($db in 'churrascaria', 'pdv') {
  $arquivo = Join-Path $dir "$db.dump"
  docker exec churrascaria-postgres pg_dump -U churrascaria -d $db -Fc -f "/tmp/$db.dump"
  if ($LASTEXITCODE -ne 0) { throw "pg_dump falhou para $db" }
  docker cp "churrascaria-postgres:/tmp/$db.dump" $arquivo | Out-Null
  docker exec churrascaria-postgres rm -f "/tmp/$db.dump"
  Write-Host "   ok: $db.dump ($([math]::Round((Get-Item $arquivo).Length/1KB)) KB)"
}

# 2) Uploads (logos etc.) — se existirem
$uploads = Join-Path $root 'apps\api\uploads'
if (Test-Path $uploads) {
  Compress-Archive -Path $uploads -DestinationPath (Join-Path $dir 'uploads.zip') -Force
  Write-Host '   ok: uploads.zip'
}

# 3) Retenção: 30 dias
$limite = (Get-Date).AddDays(-30)
Get-ChildItem (Join-Path $root 'backups') -Directory -ErrorAction SilentlyContinue |
  Where-Object { $_.CreationTime -lt $limite } |
  ForEach-Object { Remove-Item $_.FullName -Recurse -Force; Write-Host "   retenção: removido $($_.Name)" }

# 4) Cópia externa (segundo local) — opcional mas fortemente recomendado
if ($env:BACKUP_DIR_EXTERNO) {
  $destino = Join-Path $env:BACKUP_DIR_EXTERNO $stamp
  New-Item -ItemType Directory -Force $destino | Out-Null
  Copy-Item "$dir\*" $destino -Recurse -Force
  Write-Host "   ok: cópia externa em $destino"
} else {
  Write-Host '   AVISO: BACKUP_DIR_EXTERNO não definido — backup só neste disco.' -ForegroundColor Yellow
}

Write-Host '==> Backup concluído.' -ForegroundColor Green

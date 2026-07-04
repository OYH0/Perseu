# ============================================================
#  Backup diário (#63): bancos CRM + PDV (pg_dump via Docker) e uploads.
#  - Saída:    .\backups\AAAA-MM-DD_HHmmss\
#  - Status:   .\backups\ultimo-status.json  (ok/falha — lido por verificar-backup.ps1)
#  - Retenção: 30 dias (apaga pastas mais antigas)
#  - Cópia externa: defina BACKUP_DIR_EXTERNO (persistível via
#    .\scripts\registrar-backup-diario.ps1 -BackupDirExterno "D:\Backups\Perseu").
#    NUNCA confie em um local só.
#  Falha: NÃO deixa pasta incompleta, grava status ok:false e sai com exit 1
#  (auditoria 2026-07-04: pastas vazias silenciosas eram o P1 do BACKUP_AUDIT.md).
#  Uso manual:  .\scripts\backup.ps1
#  Agendado:    .\scripts\registrar-backup-diario.ps1
# ============================================================
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
# Segundos no carimbo: duas execuções no mesmo minuto NÃO podem compartilhar pasta
# (a limpeza de uma falha apagaria o backup bom do mesmo minuto).
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$dir = Join-Path $root "backups\$stamp"
$statusPath = Join-Path $root 'backups\ultimo-status.json'

function Escrever-Status {
  param([bool]$Ok, [string]$Erro = $null, [hashtable]$Extra = @{})
  $st = @{ ok = $Ok; quando = (Get-Date).ToString('o'); pasta = $stamp; erro = $Erro }
  foreach ($k in $Extra.Keys) { $st[$k] = $Extra[$k] }
  New-Item -ItemType Directory -Force (Split-Path $statusPath) | Out-Null
  $st | ConvertTo-Json | Set-Content -Path $statusPath -Encoding utf8
}

try {
  New-Item -ItemType Directory -Force $dir | Out-Null
  Write-Host "==> Backup em $dir"

  # 1) Bancos (formato custom -Fc: compacto e restaurável com pg_restore).
  #    Dump vazio (0 KB) é FALHA — não existe banco com dump de 0 bytes.
  $tamanhos = @{}
  foreach ($db in 'churrascaria', 'pdv') {
    $arquivo = Join-Path $dir "$db.dump"
    docker exec churrascaria-postgres pg_dump -U churrascaria -d $db -Fc -f "/tmp/$db.dump"
    if ($LASTEXITCODE -ne 0) { throw "pg_dump falhou para '$db' (Docker/Postgres fora do ar?)" }
    docker cp "churrascaria-postgres:/tmp/$db.dump" $arquivo | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "docker cp falhou para '$db'" }
    docker exec churrascaria-postgres rm -f "/tmp/$db.dump"
    $kb = [math]::Round((Get-Item $arquivo).Length / 1KB)
    if ($kb -le 0) { throw "dump de '$db' saiu vazio (0 KB)" }
    $tamanhos[$db] = "$kb KB"
    Write-Host "   ok: $db.dump ($kb KB)"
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

  # 4) Cópia externa (segundo local). Falha na cópia externa é FALHA do backup
  #    (P2 do BACKUP_AUDIT: um local só não é backup).
  $copiaExterna = $false
  if ($env:BACKUP_DIR_EXTERNO) {
    $destino = Join-Path $env:BACKUP_DIR_EXTERNO $stamp
    New-Item -ItemType Directory -Force $destino | Out-Null
    Copy-Item "$dir\*" $destino -Recurse -Force
    $copiaExterna = $true
    Write-Host "   ok: cópia externa em $destino"
  } else {
    Write-Host '   AVISO: BACKUP_DIR_EXTERNO não definido — backup só neste disco.' -ForegroundColor Yellow
  }

  Escrever-Status -Ok $true -Extra @{ tamanhos = $tamanhos; copiaExterna = $copiaExterna }
  Write-Host '==> Backup concluído.' -ForegroundColor Green
  exit 0
}
catch {
  $msg = $_.Exception.Message
  # Nunca deixar pasta incompleta (a "pasta vazia" mascara a falha — P1 da auditoria).
  if (Test-Path $dir) { Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue }
  try { Escrever-Status -Ok $false -Erro $msg } catch { }
  Write-Host "==> FALHA no backup: $msg" -ForegroundColor Red
  exit 1
}

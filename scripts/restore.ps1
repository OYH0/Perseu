# ============================================================
#  Restore (#63): restaura um banco a partir de um .dump do backup.
#  Backup sem restore testado NÃO é backup.
#
#  Uso:
#    .\scripts\restore.ps1 -Dump .\backups\2026-06-08_0300\perseu.dump -Banco perseu
#    .\scripts\restore.ps1 -Dump .\backups\2026-06-08_0300\pdv.dump -Banco pdv
#
#  Teste de restore (não toca no banco real — restaura num banco *_restore_test):
#    .\scripts\restore.ps1 -Dump <arquivo> -Banco perseu -Teste
# ============================================================
param(
  [Parameter(Mandatory = $true)][string]$Dump,
  [Parameter(Mandatory = $true)][ValidateSet('perseu', 'pdv')][string]$Banco,
  [switch]$Teste
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path $Dump)) { throw "Arquivo não encontrado: $Dump" }

$alvo = if ($Teste) { "${Banco}_restore_test" } else { $Banco }

if (-not $Teste) {
  Write-Host "ATENÇÃO: isto vai SOBRESCREVER o banco '$alvo'." -ForegroundColor Red
  $ok = Read-Host "Digite o nome do banco para confirmar"
  if ($ok -ne $alvo) { Write-Host 'Cancelado.'; exit 1 }
}

# 1) Copia o dump para dentro do container
docker cp $Dump "perseu-postgres:/tmp/restore.dump"

# 1.5) REDE DE SEGURANÇA: dump do estado atual ANTES do DROP.
# Este script é o rollback de produção (DEPLOY.md §6). A sequência era
# DROP -> CREATE -> pg_restore, e o `throw` só acontecia DEPOIS de o banco já ter sido
# destruído: um .dump truncado (o backup.ps1 só valida "> 0 KB") deixava o banco
# parcialmente populado e nenhuma cópia do que existia antes.
$existe = (docker exec perseu-postgres psql -U perseu -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$alvo';").Trim()
if ($existe -eq '1') {
  $carimbo = Get-Date -Format 'yyyyMMdd-HHmmss'
  $seguranca = "pre-restore-$alvo-$carimbo.dump"
  Write-Host "==> Dump de segurança do estado atual: backups/$seguranca" -ForegroundColor Yellow
  docker exec perseu-postgres pg_dump -U perseu -d $alvo -Fc -f "/tmp/$seguranca"
  if ($LASTEXITCODE -ne 0) { throw "Falhou o dump de segurança de '$alvo' — ABORTADO antes do DROP." }
  New-Item -ItemType Directory -Force -Path 'backups' | Out-Null
  docker cp "perseu-postgres:/tmp/$seguranca" "backups/$seguranca"
  docker exec perseu-postgres rm -f "/tmp/$seguranca"
  if (-not (Test-Path "backups/$seguranca")) { throw "Dump de segurança não chegou ao host — ABORTADO antes do DROP." }
}

# 2) (Re)cria o banco alvo
docker exec perseu-postgres psql -U perseu -d postgres -c "DROP DATABASE IF EXISTS $alvo WITH (FORCE);"
docker exec perseu-postgres psql -U perseu -d postgres -c "CREATE DATABASE $alvo;"

# 3) Restaura
docker exec perseu-postgres pg_restore -U perseu -d $alvo --no-owner /tmp/restore.dump
if ($LASTEXITCODE -ne 0) {
  Write-Host "!! pg_restore falhou. O estado anterior está em backups/$seguranca" -ForegroundColor Red
  throw 'pg_restore terminou com erros — verifique a saída acima.'
}
docker exec perseu-postgres rm -f /tmp/restore.dump

# 4) Sanidade: conta tabelas
$tabelas = docker exec perseu-postgres psql -U perseu -d $alvo -t -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public';"
Write-Host "==> Restore de '$Banco' em '$alvo' concluído ($($tabelas.Trim()) tabelas)." -ForegroundColor Green
if ($Teste) {
  docker exec perseu-postgres psql -U perseu -d postgres -c "DROP DATABASE $alvo WITH (FORCE);" | Out-Null
  Write-Host "==> Banco de teste de restore removido. Backup VALIDADO." -ForegroundColor Green
}

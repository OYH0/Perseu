# ============================================================
#  Restore (#63): restaura um banco a partir de um .dump do backup.
#  Backup sem restore testado NÃO é backup.
#
#  Uso:
#    .\scripts\restore.ps1 -Dump .\backups\2026-06-08_0300\churrascaria.dump -Banco churrascaria
#    .\scripts\restore.ps1 -Dump .\backups\2026-06-08_0300\pdv.dump -Banco pdv
#
#  Teste de restore (não toca no banco real — restaura num banco *_restore_test):
#    .\scripts\restore.ps1 -Dump <arquivo> -Banco churrascaria -Teste
# ============================================================
param(
  [Parameter(Mandatory = $true)][string]$Dump,
  [Parameter(Mandatory = $true)][ValidateSet('churrascaria', 'pdv')][string]$Banco,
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
docker cp $Dump "churrascaria-postgres:/tmp/restore.dump"

# 2) (Re)cria o banco alvo
docker exec churrascaria-postgres psql -U churrascaria -d postgres -c "DROP DATABASE IF EXISTS $alvo WITH (FORCE);"
docker exec churrascaria-postgres psql -U churrascaria -d postgres -c "CREATE DATABASE $alvo;"

# 3) Restaura
docker exec churrascaria-postgres pg_restore -U churrascaria -d $alvo --no-owner /tmp/restore.dump
if ($LASTEXITCODE -ne 0) { throw 'pg_restore terminou com erros — verifique a saída acima.' }
docker exec churrascaria-postgres rm -f /tmp/restore.dump

# 4) Sanidade: conta tabelas
$tabelas = docker exec churrascaria-postgres psql -U churrascaria -d $alvo -t -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public';"
Write-Host "==> Restore de '$Banco' em '$alvo' concluído ($($tabelas.Trim()) tabelas)." -ForegroundColor Green
if ($Teste) {
  docker exec churrascaria-postgres psql -U churrascaria -d postgres -c "DROP DATABASE $alvo WITH (FORCE);" | Out-Null
  Write-Host "==> Banco de teste de restore removido. Backup VALIDADO." -ForegroundColor Green
}

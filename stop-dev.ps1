# ============================================================
#  Para os 4 apps (libera as portas). O banco (Docker) continua de pe.
#  Para parar o banco tambem:  docker compose stop
# ============================================================
foreach ($porta in 3001, 3002, 5173, 5174) {
  $c = Get-NetTCPConnection -LocalPort $porta -State Listen -ErrorAction SilentlyContinue
  if ($c) {
    $c.OwningProcess | Select-Object -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
    Write-Host "Parado: porta $porta" -ForegroundColor Yellow
  } else {
    Write-Host "Ja estava parado: porta $porta"
  }
}
Write-Host ""
Write-Host "Apps parados. O Postgres/Redis (Docker) continuam rodando."
Write-Host "Para parar o banco tambem:  docker compose stop"

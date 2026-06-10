# ============================================================
#  Sobe TODO o projeto para desenvolvimento (Windows / PowerShell)
#  Uso:  botão direito > "Executar com PowerShell"
#        ou no terminal:  .\start-dev.ps1
# ============================================================
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

Write-Host "==> 1/3  Subindo banco (Postgres) e Redis via Docker..." -ForegroundColor Cyan
docker compose -f "$root\docker-compose.yml" up -d
if ($LASTEXITCODE -ne 0) {
  Write-Host "X  Docker nao respondeu. Abra o 'Docker Desktop', espere ficar verde e rode de novo." -ForegroundColor Red
  exit 1
}

Write-Host "==> 2/3  Aguardando Postgres ficar pronto..." -ForegroundColor Cyan
$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 2
  if (Get-NetTCPConnection -LocalPort 5432 -State Listen -ErrorAction SilentlyContinue) { $ok = $true; break }
}
if (-not $ok) { Write-Host "X  Postgres nao subiu a tempo. Verifique o Docker Desktop." -ForegroundColor Red; exit 1 }

Write-Host "==> 3/3  Abrindo os 4 apps em janelas separadas..." -ForegroundColor Cyan
function Start-App($titulo, $dir, $cmd) {
  Start-Process powershell -ArgumentList @(
    '-NoExit', '-Command',
    "`$host.ui.RawUI.WindowTitle='$titulo'; Set-Location '$dir'; Write-Host '>> $titulo' -ForegroundColor Green; $cmd"
  )
}
Start-App 'CRM API  :3001' "$root\apps\api"     'npx tsx src/server.ts'
Start-App 'PDV API  :3002' "$root\apps\pdv-api" 'npx tsx src/server.ts'
Start-App 'CRM WEB  :5173' "$root\apps\web"     'npx vite'
Start-App 'PDV WEB  :5174' "$root\apps\pdv-web" 'npx vite'

Write-Host ""
Write-Host "==================================================" -ForegroundColor Green
Write-Host "  Tudo subindo! Abra no navegador (aguarde ~15s):"
Write-Host "    CRM (gestao):    http://localhost:5173"
Write-Host "    PDV (caixa):     http://localhost:5174"
Write-Host ""
Write-Host "  Cada app abriu numa janela propria (logs ao vivo)."
Write-Host "  Para parar tudo:  .\stop-dev.ps1"
Write-Host "==================================================" -ForegroundColor Green

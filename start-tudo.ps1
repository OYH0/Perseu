# ============================================================================
#  Sobe TODO o ecossistema Perseu: web + APIs + landing + Android + Windows.
#
#  Uso:   .\start-tudo.ps1                 (tudo)
#         .\start-tudo.ps1 -SemMobile      (pula emulador/Metro)
#         .\start-tudo.ps1 -SemDesktop     (pula o .exe)
#
#  ORDEM IMPORTA: o Expo/Metro reescreve o node_modules do monorepo no boot e
#  derruba servidores que já estejam usando esses arquivos. Por isso ele sobe
#  PRIMEIRO, e só depois as APIs e os fronts.
#
#  Parar tudo:  .\stop-dev.ps1  (+ feche as janelas do Metro e do emulador)
# ============================================================================
param(
  [switch]$SemMobile,
  [switch]$SemDesktop,
  [string]$Avd = 'Resizable_Experimental'
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$logs = "$env:TEMP\perseu-logs"
New-Item -ItemType Directory -Force $logs | Out-Null

function Aguardar($url, $nome, $tentativas = 40) {
  for ($i = 0; $i -lt $tentativas; $i++) {
    Start-Sleep -Seconds 2
    try { Invoke-WebRequest -Uri $url -TimeoutSec 3 -UseBasicParsing | Out-Null; return $true } catch { }
  }
  Write-Host "   ! $nome nao respondeu a tempo (veja $logs)" -ForegroundColor Yellow
  return $false
}

function SubirApp($titulo, $dir, $cmd) {
  Start-Process powershell -ArgumentList @(
    '-NoExit', '-Command',
    "`$host.ui.RawUI.WindowTitle='$titulo'; Set-Location '$dir'; Write-Host '>> $titulo' -ForegroundColor Green; $cmd"
  )
}

# ── 1. Infra (Postgres + Redis) ─────────────────────────────────────────────
Write-Host "`n==> 1/5  Infra (Postgres + Redis)" -ForegroundColor Cyan
docker compose -f "$root\docker-compose.yml" up -d
if ($LASTEXITCODE -ne 0) {
  Write-Host "X  Docker nao respondeu. Abra o Docker Desktop, espere ficar verde e rode de novo." -ForegroundColor Red
  exit 1
}
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 2
  docker exec churrascaria-postgres pg_isready -U churrascaria *> $null
  if ($LASTEXITCODE -eq 0) { break }
}
Write-Host "   ok: banco e cache prontos" -ForegroundColor Green

# ── 2. Mobile PRIMEIRO (Metro mexe no node_modules) ─────────────────────────
if (-not $SemMobile) {
  Write-Host "`n==> 2/5  Emulador Android + Metro (Expo)" -ForegroundColor Cyan
  $jaLigado = (& "$sdk\platform-tools\adb.exe" devices | Select-Object -Skip 1 | Where-Object { $_ -match 'device' })
  if (-not $jaLigado) {
    Start-Process -FilePath "$sdk\emulator\emulator.exe" -ArgumentList '-avd', $Avd, '-no-snapshot-load'
    Write-Host "   emulador '$Avd' iniciando..."
  } else {
    Write-Host "   emulador ja estava ligado"
  }
  SubirApp 'MOBILE Metro :8081' "$root\apps\mobile" 'npx expo start'
  Write-Host "   aguardando o Metro estabilizar..."
  Aguardar 'http://127.0.0.1:8081/status' 'Metro' | Out-Null
  Write-Host "   ok: Metro no ar" -ForegroundColor Green
} else {
  Write-Host "`n==> 2/5  Mobile PULADO (-SemMobile)" -ForegroundColor DarkGray
}

# ── 3. APIs e fronts ────────────────────────────────────────────────────────
Write-Host "`n==> 3/5  APIs e aplicacoes web" -ForegroundColor Cyan
SubirApp 'CRM API  :3001' "$root\apps\api"     'npx tsx src/server.ts'
SubirApp 'PDV API  :3002' "$root\apps\pdv-api" 'npx tsx src/server.ts'
SubirApp 'CRM WEB  :5173' "$root\apps\web"     'npx vite --host'
SubirApp 'PDV WEB  :5174' "$root\apps\pdv-web" 'npx vite --host'
SubirApp 'LANDING  :5175' "$root\apps\landing" 'npx vite --host --port 5175'

foreach ($s in @(
  @{ u = 'http://127.0.0.1:3001/health'; n = 'CRM API' },
  @{ u = 'http://127.0.0.1:3002/health'; n = 'PDV API' },
  @{ u = 'http://127.0.0.1:5173';        n = 'CRM Web' },
  @{ u = 'http://127.0.0.1:5174';        n = 'PDV Web' },
  @{ u = 'http://127.0.0.1:5175';        n = 'Landing' }
)) { if (Aguardar $s.u $s.n) { Write-Host "   ok: $($s.n)" -ForegroundColor Green } }

# ── 4. App no emulador ──────────────────────────────────────────────────────
if (-not $SemMobile) {
  Write-Host "`n==> 4/5  Abrindo o app no emulador" -ForegroundColor Cyan
  for ($i = 0; $i -lt 45; $i++) {
    $b = (& "$sdk\platform-tools\adb.exe" shell getprop sys.boot_completed 2>$null)
    if ("$b".Trim() -eq '1') { break }
    Start-Sleep -Seconds 3
  }
  # IP da maquina: o app resolve a URL da API pelo host do Metro
  $ip = (Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.*' } |
    Select-Object -First 1).IPAddress
  & "$sdk\platform-tools\adb.exe" shell am start -a android.intent.action.VIEW -d "exp://${ip}:8081" *> $null
  Write-Host "   ok: Expo Go abrindo (exp://${ip}:8081)" -ForegroundColor Green
}

# ── 5. Desktop ──────────────────────────────────────────────────────────────
if (-not $SemDesktop) {
  Write-Host "`n==> 5/5  Aplicativo Windows" -ForegroundColor Cyan
  $exe = "$root\apps\desktop\release\win-unpacked\Perseu.exe"
  if (Test-Path $exe) {
    $cfg = Join-Path $env:APPDATA 'Perseu\config.json'
    New-Item -ItemType Directory -Force (Split-Path $cfg) | Out-Null
    if (-not (Test-Path $cfg)) { [System.IO.File]::WriteAllText($cfg, '{"servidor":"http://localhost:5173"}') }
    Start-Process -FilePath $exe
    Write-Host "   ok: Perseu.exe aberto" -ForegroundColor Green
  } else {
    Write-Host "   ! .exe nao encontrado. Gere com: npm run build:win -w @churrascaria/desktop" -ForegroundColor Yellow
  }
}

Write-Host "`n==============================================================" -ForegroundColor Green
Write-Host "  TUDO NO AR"
Write-Host "    CRM (gestao)   http://localhost:5173"
Write-Host "    PDV (caixa)    http://localhost:5174"
Write-Host "    Landing        http://localhost:5175"
Write-Host "    Android        emulador + Expo Go"
Write-Host "    Windows        Perseu.exe"
Write-Host ""
Write-Host "  Login de teste (senha Perseu@2026):"
Write-Host "    dev@perseu.test        plataforma (todos os grupos)"
Write-Host "    master@techcell.test   eletronicos"
Write-Host "    master@modaviva.test   roupas"
Write-Host "    master@bompreco.test   mercado"
Write-Host "    (troque master@ por admin@ ou staff@ para testar papeis)"
Write-Host ""
Write-Host "  Nao tem os dados de teste?  npm run db:seed:demo -w @churrascaria/api"
Write-Host "  Parar tudo:                 .\stop-dev.ps1"
Write-Host "==============================================================`n" -ForegroundColor Green

param(
  [string]$ProjectRoot = ""
)

$ErrorActionPreference = "Stop"
if (-not $ProjectRoot) { $ProjectRoot = Split-Path -Parent $PSScriptRoot }
$ProjectRoot = (Resolve-Path -LiteralPath $ProjectRoot).Path
$logDir = Join-Path $ProjectRoot "work"
if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir | Out-Null }
$logPath = Join-Path $logDir "daily-update.log"

function Write-Log {
  param([string]$Message)
  $line = "[{0}] {1}" -f (Get-Date).ToString("yyyy-MM-dd HH:mm:ss zzz"), $Message
  Add-Content -LiteralPath $logPath -Value $line -Encoding UTF8
}

function Get-EnvValue {
  param([string]$FilePath, [string]$Name)
  if (-not (Test-Path -LiteralPath $FilePath)) { return "" }
  foreach ($line in Get-Content -LiteralPath $FilePath) {
    if ($line -match ("^\s*" + [regex]::Escape($Name) + "\s*=\s*(.*)$")) {
      return $Matches[1].Trim().Trim('"').Trim("'")
    }
  }
  return ""
}

function Test-Health {
  param([string]$BaseUrl)
  try {
    $response = Invoke-RestMethod -Uri "$BaseUrl/api/health" -TimeoutSec 4
    return $response.ok -eq $true
  } catch {
    return $false
  }
}

$envLocal = Join-Path $ProjectRoot ".env.local"
$baseUrl = Get-EnvValue -FilePath $envLocal -Name "APP_BASE_URL"
if (-not $baseUrl) { $baseUrl = "http://127.0.0.1:3000" }
$baseUrl = $baseUrl.TrimEnd("/")
$secret = Get-EnvValue -FilePath $envLocal -Name "CRON_SECRET"
if (-not $secret) {
  Write-Log "ERROR CRON_SECRET is not configured; scheduled update aborted."
  exit 2
}

$isLocal = $baseUrl -match "^https?://(localhost|127\.0\.0\.1)(:\d+)?$"
if ($isLocal -and -not (Test-Health -BaseUrl $baseUrl)) {
  Write-Log "Production server is offline; starting it."
  $buildId = Join-Path $ProjectRoot ".next\BUILD_ID"
  if (-not (Test-Path -LiteralPath $buildId)) {
    Write-Log "No production build found; running npm run build."
    & npm.cmd run build *>> $logPath
    if ($LASTEXITCODE -ne 0) { throw "Production build failed." }
  }
  $outLog = Join-Path $logDir "prod.out.log"
  $errLog = Join-Path $logDir "prod.err.log"
  $process = Start-Process -FilePath "npm.cmd" -ArgumentList @("run", "start", "--", "--hostname", "127.0.0.1", "--port", "3000") -WorkingDirectory $ProjectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput $outLog -RedirectStandardError $errLog
  Set-Content -LiteralPath (Join-Path $logDir "prod.pid") -Value $process.Id -Encoding ASCII
  $ready = $false
  for ($attempt = 0; $attempt -lt 20; $attempt += 1) {
    Start-Sleep -Seconds 1
    if (Test-Health -BaseUrl $baseUrl) { $ready = $true; break }
  }
  if (-not $ready) { throw "Production server did not become healthy in time." }
}

$headers = @{ "x-cron-secret" = $secret }

try {
  $collected = Invoke-RestMethod -Uri "$baseUrl/api/cron/collect" -Method Post -Headers $headers -TimeoutSec 300
  Write-Log ("collect ok: sources={0}, deferred={1}, fetched={2}, created={3}, errors={4}" -f $collected.sources, $collected.deferred, $collected.fetched, $collected.created, @($collected.errors).Count)
} catch {
  Write-Log ("collect failed: " + $_.Exception.Message)
}

try {
  $digests = @(Invoke-RestMethod -Uri "$baseUrl/api/cron/digest" -Method Post -Headers $headers -TimeoutSec 300)
  $digestCount = if ($digests.Count -gt 0 -and $null -ne $digests[0].digestId) { $digests.Count } else { 0 }
  Write-Log ("digest check ok: generated_or_due={0}" -f $digestCount)
} catch {
  Write-Log ("digest check failed: " + $_.Exception.Message)
}

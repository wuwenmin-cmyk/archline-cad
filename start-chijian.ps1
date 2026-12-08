$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = 'C:\Users\81344\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
if (-not (Test-Path $node)) { $node = 'node' }
$url = 'http://127.0.0.1:4175/'

function Site-Is-Up {
  try { $null = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 2; return $true } catch { return $false }
}

if (Site-Is-Up) { Start-Process $url; exit 0 }

$log = Join-Path $root 'chijian-server.log'
$server = Start-Process -FilePath $node `
  -ArgumentList @((Join-Path $root 'apps\web\node_modules\vite\bin\vite.js'), '--host', '127.0.0.1', '--port', '4175') `
  -WorkingDirectory (Join-Path $root 'apps\web') `
  -WindowStyle Minimized `
  -RedirectStandardOutput $log `
  -RedirectStandardError ($log + '.err') `
  -PassThru

for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Seconds 1
  if (Site-Is-Up) { Start-Process $url; exit 0 }
  if ($server.HasExited) { break }
}

Write-Host 'Could not start the site. Send chijian-server.log to the developer.'
Write-Host 'Press Enter to close.'
Read-Host

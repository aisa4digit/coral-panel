# Opens Coral Panel in a separate window on this computer.
# The connection is encrypted over SSH. Closing the window also closes the connection, and nothing keeps running.
param(
  [string[]]$Addresses = @('coral', 'coral.local'),
  [string]$KeyFile = '~/.config/coral-panel/remote.key',
  [int]$RemotePort = 43880,
  [string[]]$ExtraArgs = @()
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms

function Show-Problem([string]$Text) {
  [void][System.Windows.Forms.MessageBox]::Show($Text, 'Coral Panel', 'OK', 'Warning')
  exit 1
}

$ssh = Join-Path $env:WINDIR 'System32\OpenSSH\ssh.exe'
# The address, key and known_hosts settings come from the "coral" entry in ~/.ssh/config.
$common = @('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=4')

function Invoke-Coral([string]$Address, [string]$Command) {
  $info = New-Object System.Diagnostics.ProcessStartInfo
  $info.FileName = $ssh
  $info.Arguments = ($common + "coral@$Address" + "`"$Command`"") -join ' '
  $info.UseShellExecute = $false
  $info.CreateNoWindow = $true
  $info.RedirectStandardOutput = $true
  $process = [System.Diagnostics.Process]::Start($info)
  $output = $process.StandardOutput.ReadToEnd()
  $process.WaitForExit()
  return @($process.ExitCode, $output.Trim())
}

$address = $null
foreach ($candidate in $Addresses) {
  $result = Invoke-Coral $candidate "cat $KeyFile 2>/dev/null; true"
  if ($result[0] -eq 0) { $address = $candidate; $key = $result[1]; break }
}
if (-not $address) { Show-Problem 'Could not reach Coral. Make sure it is on and on the same network.' }
if ($key -notmatch '^[0-9a-f]{64}$') { Show-Problem 'Coral is on, but the new version of the panel is not installed yet.' }

# Picks a free port.
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$listener.Stop()

$tunnel = Start-Process -FilePath $ssh -WindowStyle Hidden -PassThru -ArgumentList ($common + @('-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=15', '-N', '-L', "127.0.0.1:${port}:127.0.0.1:$RemotePort", "coral@$address"))
try {
  $ready = $false
  foreach ($i in 1..40) {
    Start-Sleep -Milliseconds 200
    if ($tunnel.HasExited) { break }
    try {
      $reply = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri "http://127.0.0.1:$port/ui/index.html"
      if ($reply.StatusCode -eq 200) { $ready = $true; break }
    } catch { }
  }
  if (-not $ready) { Show-Problem 'The panel does not reply. Make sure it is open on Coral.' }
  $edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $edge) { Show-Problem 'Microsoft Edge was not found.' }
  # Each window uses its own Edge profile, so a second window does not mix with the connection of the first.
  foreach ($slot in 1..5) {
    $mutex = New-Object System.Threading.Mutex($false, "CoralPanel$slot")
    try { $free = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $free = $true }
    if ($free) { break }
  }
  if (-not $free) { Show-Problem 'Five Coral Panel windows are already open.' }
  $profileDir = Join-Path $env:LOCALAPPDATA "CoralPanel$slot"
  Start-Process -FilePath $edge -Wait -ArgumentList (@("--app=http://127.0.0.1:$port/ui/index.html#$key", "--user-data-dir=`"$profileDir`"", '--no-first-run', '--no-default-browser-check', '--disable-background-mode', '--disable-sync', '--window-size=1440,860') + $ExtraArgs)
} finally {
  if (-not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force }
}

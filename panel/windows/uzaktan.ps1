# Coral Panel'i bu bilgisayarda ayrı bir pencerede açar.
# Bağlantı SSH üzerinden şifreli gider. Pencere kapanınca bağlantı da kapanır, arkada bir şey çalışmaz.
param(
  [string[]]$Adresler = @('coral', 'coral.local'),
  [string]$AnahtarDosyasi = '~/.config/coral-panel/uzaktan.key',
  [int]$UzakKapi = 43880,
  [string[]]$EkAyar = @()
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms

function Show-Problem([string]$Metin) {
  [void][System.Windows.Forms.MessageBox]::Show($Metin, 'Coral Panel', 'OK', 'Warning')
  exit 1
}

$ssh = Join-Path $env:WINDIR 'System32\OpenSSH\ssh.exe'
# Adres, anahtar ve known_hosts ayarlari ~/.ssh/config dosyasindaki "coral" kaydindan gelir.
$ortak = @('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=4')

function Invoke-Coral([string]$Adres, [string]$Komut) {
  $bilgi = New-Object System.Diagnostics.ProcessStartInfo
  $bilgi.FileName = $ssh
  $bilgi.Arguments = ($ortak + "coral@$Adres" + "`"$Komut`"") -join ' '
  $bilgi.UseShellExecute = $false
  $bilgi.CreateNoWindow = $true
  $bilgi.RedirectStandardOutput = $true
  $islem = [System.Diagnostics.Process]::Start($bilgi)
  $cikti = $islem.StandardOutput.ReadToEnd()
  $islem.WaitForExit()
  return @($islem.ExitCode, $cikti.Trim())
}

$adres = $null
foreach ($deneme in $Adresler) {
  $sonuc = Invoke-Coral $deneme "cat $AnahtarDosyasi 2>/dev/null; true"
  if ($sonuc[0] -eq 0) { $adres = $deneme; $anahtar = $sonuc[1]; break }
}
if (-not $adres) { Show-Problem 'Coral''a ulasilamadi. Acik ve ayni agda oldugundan emin ol.' }
if ($anahtar -notmatch '^[0-9a-f]{64}$') { Show-Problem 'Coral acik ama panelin yeni surumu henuz kurulu degil.' }

# Bos bir kapi secilir.
$dinleyici = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
$dinleyici.Start()
$kapi = $dinleyici.LocalEndpoint.Port
$dinleyici.Stop()

$tunel = Start-Process -FilePath $ssh -WindowStyle Hidden -PassThru -ArgumentList ($ortak + @('-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=15', '-N', '-L', "127.0.0.1:${kapi}:127.0.0.1:$UzakKapi", "coral@$adres"))
try {
  $hazir = $false
  foreach ($i in 1..40) {
    Start-Sleep -Milliseconds 200
    if ($tunel.HasExited) { break }
    try {
      $yanit = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri "http://127.0.0.1:$kapi/ui/index.html"
      if ($yanit.StatusCode -eq 200) { $hazir = $true; break }
    } catch { }
  }
  if (-not $hazir) { Show-Problem 'Panel yanit vermiyor. Coral''da panelin acik oldugundan emin ol.' }
  $edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $edge) { Show-Problem 'Microsoft Edge bulunamadi.' }
  # Her pencere kendi Edge profilini kullanir. Boylece ikinci pencere acilinca ilkinin baglantisi karismaz.
  foreach ($sira in 1..5) {
    $kilit = New-Object System.Threading.Mutex($false, "CoralPanel$sira")
    try { $bos = $kilit.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $bos = $true }
    if ($bos) { break }
  }
  if (-not $bos) { Show-Problem 'Zaten bes Coral Panel penceresi acik.' }
  $profil = Join-Path $env:LOCALAPPDATA "CoralPanel$sira"
  Start-Process -FilePath $edge -Wait -ArgumentList (@("--app=http://127.0.0.1:$kapi/ui/index.html#$anahtar", "--user-data-dir=`"$profil`"", '--no-first-run', '--no-default-browser-check', '--disable-background-mode', '--disable-sync', '--window-size=1440,860') + $EkAyar)
} finally {
  if (-not $tunel.HasExited) { Stop-Process -Id $tunel.Id -Force }
}

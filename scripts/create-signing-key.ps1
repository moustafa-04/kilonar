<#
Makes the key that signs KiloNar's releases, once, and gives it to GitHub's secrets for release.yml.

The key and its password stay in a folder outside the project. Keep a copy of that folder somewhere
safe: Android only installs a new version over an old one if both are signed with this key.

Running it again changes nothing; it only sends the same key to GitHub again.
#>
param(
  [string]$Repo = 'moustafa-04/kilonar',
  [string]$Folder = (Join-Path $HOME 'KiloNar-signing')
)
$ErrorActionPreference = 'Stop'

$keytool = (Get-Command keytool -ErrorAction SilentlyContinue).Source
if (-not $keytool) {
  $keytool = Get-ChildItem "$env:ProgramFiles\Java\*\bin\keytool.exe", "$env:ProgramFiles\Android\Android Studio\jbr\bin\keytool.exe" -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty FullName
}
if (-not $keytool) { throw 'keytool was not found. It comes with Java: install a JDK, then run this again.' }
gh repo view $Repo --json name | Out-Null
if ($LASTEXITCODE -ne 0) { throw "GitHub does not know $Repo, or 'gh auth login' is needed." }

$keystore = Join-Path $Folder 'kilonar.keystore'
$passwordFile = Join-Path $Folder 'password.txt'
$fingerprints = Join-Path $Folder 'fingerprints.txt'

if (Test-Path $keystore) {
  Write-Host "The key is already there: $keystore"
} else {
  New-Item -ItemType Directory -Force $Folder | Out-Null
  $bytes = New-Object byte[] 24
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $password = [Convert]::ToBase64String($bytes) -replace '[+/=]', 'x'
  Set-Content -Path $passwordFile -Value $password -Encoding ascii
  $env:KILONAR_PASSWORD = $password
  & $keytool -genkeypair -storetype PKCS12 -keystore $keystore -alias kilonar -keyalg RSA -keysize 4096 -validity 36500 -dname 'CN=KiloNar' -storepass:env KILONAR_PASSWORD
  if ($LASTEXITCODE -ne 0) { throw 'keytool could not make the key.' }
}

$env:KILONAR_PASSWORD = (Get-Content $passwordFile -Raw).Trim()
# Not secret: anyone can read them from a release. Google asks for the SHA-1.
& $keytool -list -v -keystore $keystore -alias kilonar -storepass:env KILONAR_PASSWORD |
  Select-String 'SHA1:', 'SHA256:' | ForEach-Object { $_.Line.Trim() } | Set-Content -Path $fingerprints -Encoding ascii

$env:KILONAR_PASSWORD = $null

# Straight from files: what PowerShell pipes can begin with a byte order mark, and GitHub would keep it as part of the secret.
$forGitHub = Join-Path $Folder 'keystore-base64.txt'
Set-Content -Path $forGitHub -Value ([Convert]::ToBase64String([IO.File]::ReadAllBytes($keystore))) -Encoding ascii
cmd /c "gh secret set ANDROID_KEYSTORE --repo $Repo < `"$forGitHub`""
$failed = $LASTEXITCODE -ne 0
Remove-Item $forGitHub
if ($failed) { throw 'GitHub did not take the key.' }
cmd /c "gh secret set ANDROID_KEYSTORE_PASSWORD --repo $Repo < `"$passwordFile`""
if ($LASTEXITCODE -ne 0) { throw 'GitHub did not take the password.' }

Write-Host ''
Get-Content $fingerprints
Write-Host ''
Write-Host "Done. Keep a copy of this folder somewhere safe: $Folder" -ForegroundColor Green

# Builds the zip and the Windows setup program for one release.
param(
  [string]$Version = "1.0.0"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root "dist"
$stage = Join-Path $dist "stage"
if (Test-Path $dist) { Remove-Item -LiteralPath $dist -Recurse -Force }
New-Item -ItemType Directory -Force -Path $stage | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stage "resources") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stage "importance") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stage "decks") | Out-Null

$names = @(
  "Play.html", "Add.html", "Build.html", "Animate.html",
  "Play.bat", "Install.ps1", "Uninstall.ps1",
  "README.md", "START HERE.txt", "CREDITS.md", "credits.html", "THIRD_PARTY_NOTICES.md", "LICENSE", "manifest.webmanifest", "sw.js",
  "resources\pool.js", "resources\decks.js", "resources\pack.js", "resources\engine.js", "resources\circles.js",
  "resources\glass.js", "resources\split.js", "resources\daily.js", "resources\audio.js", "resources\epicycle.js", "resources\settings.js", "resources\party.js", "resources\share.js", "resources\draw.js", "resources\keys.js", "resources\wipe.js", "resources\guess.js", "resources\rush.js", "resources\icon.svg",
  "RUN ME_THIS_ONE_IGNORE_THE_OTHER_FILES_AND_CLICK_HERE_DAD.html",
  "importance\CREDITS.md",
  "importance\sources.js",
  "decks\sources.js",
  "importance\tapestry-warp.js", "importance\mirror-1792.webp", "importance\tapestry-1080.webp"
)
# The mirror art may be PNG, WebP, or both. Package whichever files are present,
# and stop only if a piece of art is missing in both formats.
foreach ($piece in @("importance\mirror", "importance\mirror-frame", "importance\tapestry")) {
  $found = $false
  foreach ($extension in @(".png", ".webp")) {
    if (Test-Path -LiteralPath (Join-Path $root ($piece + $extension))) {
      $names += $piece + $extension
      $found = $true
    }
  }
  if (-not $found) {
    throw "Missing " + (Join-Path $root $piece) + ".png or .webp"
  }
}
# Documentation is not part of the installed game.
$names = @($names | Where-Object { ($_ -replace '\\', '/') -notmatch '^(\./)?docs(/|$)' })

foreach ($name in $names) {
  Copy-Item -LiteralPath (Join-Path $root $name) -Destination (Join-Path $stage $name) -Force
}

# Documentation media and contributor docs are not installed, so link to GitHub.
$readmePath = Join-Path $stage "README.md"
$readme = [IO.File]::ReadAllText($readmePath)
$raw = "https://raw.githubusercontent.com/HeadlessHoncho/looking-glass/main/docs/media/"
$readme = $readme.Replace("](docs/media/", "](" + $raw).Replace('src="docs/media/', 'src="' + $raw)
$readme = $readme.Replace("(CONTRIBUTING.md)", "(https://github.com/HeadlessHoncho/looking-glass/blob/main/CONTRIBUTING.md)")
[IO.File]::WriteAllText($readmePath, $readme, (New-Object Text.UTF8Encoding $false))

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipPath = Join-Path $dist "FourierPictionary-$Version.zip"
$zip = [IO.Compression.ZipFile]::Open($zipPath, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($name in $names) {
    $entry = $name.Replace("\", "/")
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $stage $name), $entry) | Out-Null
  }
} finally {
  $zip.Dispose()
}

$setupDir = Join-Path $dist "setup-src"
New-Item -ItemType Directory -Force -Path $setupDir | Out-Null
Copy-Item -LiteralPath $zipPath -Destination (Join-Path $setupDir "game.zip") -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "setup.ps1") -Destination (Join-Path $setupDir "setup.ps1") -Force

$setupExe = Join-Path $dist "FourierPictionary-Setup.exe"
$sed = Join-Path $dist "setup.sed"
@"
[Version]
Class=IEXPRESS
SEDVersion=3
[Options]
PackagePurpose=InstallApp
ShowInstallProgramWindow=1
HideExtractAnimation=1
UseLongFileName=1
InsideCompressed=0
CAB_FixedSize=0
CAB_ResvCodeSigning=0
RebootMode=N
InstallPrompt=Install Fourier Pictionary?
DisplayLicense=
FinishMessage=Fourier Pictionary is installed.
TargetName=$setupExe
FriendlyName=Fourier Pictionary
AppLaunched=powershell.exe -NoProfile -ExecutionPolicy Bypass -File setup.ps1
PostInstallCmd=<None>
AdminQuietInstCmd=
UserQuietInstCmd=
SourceFiles=SourceFiles
[SourceFiles]
SourceFiles0=$setupDir
[SourceFiles0]
%FILE0%=
%FILE1%=
[Strings]
FILE0="game.zip"
FILE1="setup.ps1"
"@ | Set-Content -LiteralPath $sed -Encoding ASCII

$iexpress = Join-Path $env:SystemRoot "System32\iexpress.exe"
$proc = Start-Process -FilePath $iexpress -ArgumentList @("/N", $sed) -Wait -PassThru -WindowStyle Hidden
if ($proc.ExitCode -ne 0) { throw "IExpress exited $($proc.ExitCode)" }
if (-not (Test-Path -LiteralPath $setupExe)) { throw "Setup program was not written." }
Write-Output $zipPath
Write-Output $setupExe

# Copies the game onto this computer and adds Start menu shortcuts.
param(
  [string]$Source = $PSScriptRoot,
  [string]$Destination = (Join-Path $env:LOCALAPPDATA "Fourier Pictionary"),
  [switch]$NoShortcut,
  [switch]$NoLaunch
)

$ErrorActionPreference = "Stop"
$names = @(
  "Play.html",
  "Add.html",
  "Build.html",
  "Animate.html",
  "Play.bat",
  "Install.ps1",
  "Uninstall.ps1",
  "README.md",
  "START HERE.txt",
  "CREDITS.md",
  "credits.html",
  "THIRD_PARTY_NOTICES.md",
  "LICENSE",
  "manifest.webmanifest",
  "sw.js",
  "resources\pool.js",
  "resources\decks.js",
  "resources\pack.js",
  "resources\engine.js",
  "resources\circles.js",
  "resources\glass.js",
  "resources\split.js",
  "resources\daily.js",
  "resources\audio.js",
  "resources\epicycle.js",
  "resources\settings.js",
  "resources\party.js",
  "resources\share.js",
  "resources\draw.js",
  "resources\keys.js",
  "resources\wipe.js",
  "resources\guess.js",
  "resources\rush.js",
  "resources\icon.svg",
  "RUN ME_THIS_ONE_IGNORE_THE_OTHER_FILES_AND_CLICK_HERE_DAD.html",
  "importance\CREDITS.md",
  "importance\sources.js",
  "decks\sources.js",
  "importance\tapestry-warp.js",
  "importance\mirror-1792.webp",
  "importance\tapestry-1080.webp"
)

# Documentation is not part of the installed game.
$names = @($names | Where-Object { ($_ -replace '\\', '/') -notmatch '^(\./)?docs(/|$)' })

# The mirror art may be PNG, WebP, or both. Copy whichever files are present,
# and stop only if a piece of art is missing in both formats.
$art = @("importance\mirror", "importance\mirror-frame", "importance\tapestry")

New-Item -ItemType Directory -Force -Path $Destination | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Destination "resources") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Destination "importance") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Destination "decks") | Out-Null

$sourceFull = [IO.Path]::GetFullPath($Source)
$destFull = [IO.Path]::GetFullPath($Destination)
foreach ($name in $names) {
  $from = Join-Path $sourceFull $name
  $to = Join-Path $destFull $name
  if (-not (Test-Path -LiteralPath $from)) {
    throw "Missing $from"
  }
  if ($from -ne $to) {
    Copy-Item -LiteralPath $from -Destination $to -Force
  }
}
foreach ($piece in $art) {
  $found = $false
  foreach ($extension in @(".png", ".webp")) {
    $from = Join-Path $sourceFull ($piece + $extension)
    if (-not (Test-Path -LiteralPath $from)) { continue }
    $found = $true
    $to = Join-Path $destFull ($piece + $extension)
    if ($from -ne $to) {
      Copy-Item -LiteralPath $from -Destination $to -Force
    }
  }
  if (-not $found) {
    throw "Missing " + (Join-Path $sourceFull $piece) + ".png or .webp"
  }
}

if ($sourceFull -ne $destFull) {
  # Documentation media and contributor docs are not installed, so link to GitHub.
  $readmePath = Join-Path $destFull "README.md"
  $readme = [IO.File]::ReadAllText($readmePath)
  $raw = "https://raw.githubusercontent.com/HeadlessHoncho/looking-glass/main/docs/media/"
  $readme = $readme.Replace("](docs/media/", "](" + $raw).Replace('src="docs/media/', 'src="' + $raw)
  $readme = $readme.Replace("(CONTRIBUTING.md)", "(https://github.com/HeadlessHoncho/looking-glass/blob/main/CONTRIBUTING.md)")
  [IO.File]::WriteAllText($readmePath, $readme, (New-Object Text.UTF8Encoding $false))
}

if (-not $NoShortcut) {
  $programs = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
  $shell = New-Object -ComObject WScript.Shell
  $play = $shell.CreateShortcut((Join-Path $programs "Fourier Pictionary.lnk"))
  $play.TargetPath = Join-Path $destFull "Play.bat"
  $play.WorkingDirectory = $destFull
  $play.WindowStyle = 7
  $play.Description = "Fourier Pictionary"
  $play.Save()

  $remove = $shell.CreateShortcut((Join-Path $programs "Uninstall Fourier Pictionary.lnk"))
  $remove.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  $remove.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $destFull "Uninstall.ps1")`""
  $remove.WorkingDirectory = $destFull
  $remove.WindowStyle = 7
  $remove.Description = "Remove Fourier Pictionary"
  $remove.Save()
}

Write-Output "Installed to $destFull"
if (-not $NoLaunch) {
  Start-Process -FilePath (Join-Path $destFull "Play.bat") -WorkingDirectory $destFull
}

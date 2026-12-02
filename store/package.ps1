# Builds the Microsoft Store package (MSIX) from the release build of hexdrop.exe.
# Run on Windows after `npx tauri build --no-bundle`. The Store signs the package when you submit it,
# so this file is left unsigned.
$ErrorActionPreference = 'Stop'

$conf = Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json
$version = "$($conf.version).0"          # Store versions have four parts: 0.2.0 → 0.2.0.0
$out = Join-Path (Get-Location) 'out'
$layout = Join-Path $out 'layout'
Remove-Item $layout -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path (Join-Path $layout 'Assets') | Out-Null

Copy-Item 'src-tauri/target/release/hexdrop.exe' $layout
foreach ($f in 'Square44x44Logo.png', 'Square150x150Logo.png', 'Square310x310Logo.png', 'StoreLogo.png') {
  Copy-Item "src-tauri/icons/$f" (Join-Path $layout "Assets/$f")
}
(Get-Content 'store/AppxManifest.xml' -Raw).Replace('{VERSION}', $version) |
  Set-Content (Join-Path $layout 'AppxManifest.xml') -Encoding utf8NoBOM

# makeappx ships with the Windows SDK on GitHub's Windows runners; take the newest one
$sdk = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin' -Directory |
  Where-Object { $_.Name -match '^10\.' -and (Test-Path (Join-Path $_.FullName 'x64\makeappx.exe')) } |
  Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
if (-not $sdk) { throw 'makeappx.exe not found (Windows SDK missing)' }
$makeappx = Join-Path $sdk.FullName 'x64\makeappx.exe'

$msix = Join-Path $out "Hexdrop-$version-store.msix"
& $makeappx pack /d $layout /p $msix /o
if ($LASTEXITCODE -ne 0) { throw "makeappx failed with $LASTEXITCODE" }
Write-Host "Made $msix"

param(
    [Parameter(Mandatory)][string]$Candidate,
    [ValidateSet('0.6.1', '0.6.2')][string]$PreviousVersion = '0.6.1',
    [string]$BaselineInstaller,
    [string]$Driver,
    [string]$TestNode
)

$ErrorActionPreference = 'Stop'
if ($TestNode) {
    $principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
    if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'WebView2 automation requires a standard user'
    }
    $env:USERPROFILE = [Environment]::GetFolderPath('UserProfile')
    $env:LOCALAPPDATA = [Environment]::GetFolderPath('LocalApplicationData')
    $env:APPDATA = [Environment]::GetFolderPath('ApplicationData')
    if (!$env:USERPROFILE -or !$env:LOCALAPPDATA -or !$env:APPDATA) { throw 'Test profile missing' }
    $env:TEMP = $env:TMP = Join-Path $env:LOCALAPPDATA 'Temp'
    [IO.Directory]::CreateDirectory($env:TEMP) | Out-Null
    $env:PATH = (Split-Path (Get-Item -LiteralPath $TestNode).FullName) + ';' + $env:PATH
    node --version
    if ($LASTEXITCODE) { throw 'Node unavailable in test profile' }
}
$root = Join-Path ([IO.Path]::GetTempPath()) ("kesvio-upgrade-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$original = @($env:KESVIO_PREVIOUS_APP, $env:KESVIO_E2E_APP, $env:KESVIO_E2E_DRIVER, $env:KESVIO_PREVIOUS_VERSION, $env:KESVIO_PREVIOUS_SHA256)
try {
    $env:KESVIO_E2E_APP = (Get-Item -LiteralPath $Candidate).FullName
    $version = (Get-Content (Join-Path $PSScriptRoot '../package.json') -Raw | ConvertFrom-Json).version
    if ((Get-Item $env:KESVIO_E2E_APP).VersionInfo.ProductVersion -ne $version) {
        throw 'Candidate version differs from the package version'
    }
    $trusted = (Get-Content -LiteralPath (Join-Path $PSScriptRoot '../tests/e2e/trusted-baselines.json') -Raw | ConvertFrom-Json).$PreviousVersion
    if ($trusted.installer -notmatch '^[a-f0-9]{64}$' -or $trusted.executable -notmatch '^[a-f0-9]{64}$') { throw 'Trusted previous release digests missing' }
    if (!$BaselineInstaller) {
        $BaselineInstaller = Join-Path $root 'baseline.exe'
        Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/keskiyo/KesVio/releases/download/v$PreviousVersion/KesVio_${PreviousVersion}_x64-setup.exe" -OutFile $BaselineInstaller
    }
    if ((Get-FileHash -LiteralPath $BaselineInstaller).Hash -ne $trusted.installer) {
        throw "Untrusted $PreviousVersion installer"
    }
    $zip = Get-Command 7z.exe -ErrorAction SilentlyContinue
    $extractor = if ($zip) { $zip.Source } else { Join-Path (Get-ItemProperty 'HKLM:\SOFTWARE\7-Zip').Path '7z.exe' }
    & $extractor e (Get-Item -LiteralPath $BaselineInstaller).FullName "-o$root" KesVio.exe | Out-Null
    if ($LASTEXITCODE) { throw 'Baseline extraction failed' }
    $env:KESVIO_PREVIOUS_APP = Join-Path $root 'KesVio.exe'
    if ((Get-FileHash -LiteralPath $env:KESVIO_PREVIOUS_APP).Hash -ne $trusted.executable) {
        throw "Untrusted $PreviousVersion executable"
    }

    $runtime = Get-ChildItem "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application\*\msedgewebview2.exe" |
        Sort-Object { [version]$_.VersionInfo.FileVersion } -Descending | Select-Object -First 1
    if (!$runtime) { throw 'WebView2 runtime missing' }
    $target = [version]$runtime.VersionInfo.FileVersion
    if (!$Driver) {
        $installed = Get-Command msedgedriver.exe -ErrorAction SilentlyContinue
        if ($installed -and ([version](Get-Item $installed.Source).VersionInfo.FileVersion).ToString(3) -eq $target.ToString(3)) {
            $Driver = $installed.Source
        } else {
            $archive = Join-Path $root 'driver.zip'
            Invoke-WebRequest -UseBasicParsing -Uri "https://msedgedriver.microsoft.com/$target/edgedriver_win64.zip" -OutFile $archive
            Add-Type -AssemblyName System.IO.Compression.FileSystem
            $package = [IO.Compression.ZipFile]::OpenRead($archive)
            try {
                $Driver = Join-Path $root 'msedgedriver.exe'
                [IO.Compression.ZipFileExtensions]::ExtractToFile($package.GetEntry('msedgedriver.exe'), $Driver)
            } finally { $package.Dispose() }
        }
    }
    $signature = Get-AuthenticodeSignature -LiteralPath $Driver
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '^CN=Microsoft Corporation,') {
        throw 'A Microsoft-signed Edge WebDriver is required'
    }
    if (([version](Get-Item -LiteralPath $Driver).VersionInfo.FileVersion).ToString(3) -ne $target.ToString(3)) {
        throw 'WebDriver and WebView2 builds differ'
    }
    $env:KESVIO_E2E_DRIVER = (Get-Item -LiteralPath $Driver).FullName
    $env:KESVIO_PREVIOUS_VERSION = $PreviousVersion
    $env:KESVIO_PREVIOUS_SHA256 = $trusted.executable
    node --test (Join-Path $PSScriptRoot '../tests/e2e/test-upgrade-settings.mjs')
    if ($LASTEXITCODE) { throw 'Upgrade settings assertions failed' }
    node --test (Join-Path $PSScriptRoot '../tests/e2e/upgrade.e2e.mjs')
    if ($LASTEXITCODE) { throw 'Upgrade verification failed' }
} finally {
    $env:KESVIO_PREVIOUS_APP, $env:KESVIO_E2E_APP, $env:KESVIO_E2E_DRIVER, $env:KESVIO_PREVIOUS_VERSION, $env:KESVIO_PREVIOUS_SHA256 = $original
    $resolved = (Resolve-Path -LiteralPath $root).Path
    if ((Split-Path $resolved -Parent) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and (Split-Path $resolved -Leaf) -match '^kesvio-upgrade-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}

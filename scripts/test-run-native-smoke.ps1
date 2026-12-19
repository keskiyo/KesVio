$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$smokePath = Join-Path $repoRoot "scripts/run-native-smoke.ps1"

if (-not (Test-Path -LiteralPath $smokePath -PathType Leaf)) {
  throw "Native smoke harness not found"
}

$source = [IO.File]::ReadAllText($smokePath, [Text.Encoding]::UTF8)

# The harness runs a real executable on the developer's machine, so its safety is a contract: it
# works only inside a workspace of its own, stops only the process it started there, and reads
# the per-user stores solely to prove they were left alone.
foreach ($requiredPattern in @(
  '\$workspace = Join-Path \$WorkspaceRoot \$stamp',
  '\$legacyData = Join-Path \$appDirectory "KesVioData\\data"',
  '\$dataRoot = Join-Path \$workspace "LocalAppData\\keskiyo\.kesvio"',
  'Add-Result -Step "verified migration marker"',
  'if \(-not \$livePath\.StartsWith\(\$appDirectory, \[StringComparison\]::OrdinalIgnoreCase\)\) \{\s*throw "Refusing to stop a process outside the smoke workspace"',
  'Remove-Item -LiteralPath \$workspace -Recurse -Force',
  'perUserData = Join-Path \$env:APPDATA "keskiyo\.kesvio"',
  'installedCopy = Join-Path \$env:LOCALAPPDATA "KesVio"',
  'Add-Result -Step "per-user and installed stores untouched"',
  '\$webViewProfile = Join-Path \$workspace "WebView2"',
  '\$env:WEBVIEW2_USER_DATA_FOLDER = \$webViewProfile',
  '\$isolatedLocalAppData = Join-Path \$workspace "LocalAppData"',
  '\$env:LOCALAPPDATA = \$isolatedLocalAppData',
  'Add-Result -Step "WebView2 profile inside the workspace"',
  'throw "Another KesVio process is running'
)) {
  if ($source -notmatch $requiredPattern) {
    throw "Native smoke harness is missing $requiredPattern"
  }
}

# The installed copy's preferences live in the WebView2 profile, so the proof that the per-user
# folder was left alone must not skip it.
if ($source -match 'notmatch\s+''\\\\EBWebView\\\\''') {
  throw "Native smoke harness must not exclude the WebView2 profile from the untouched-store check"
}

$stopCalls = [regex]::Matches($source, 'Stop-Process[^\r\n]*')
if ($stopCalls.Count -ne 1 -or $stopCalls[0].Value -ne 'Stop-Process -Id $Target.Id -Force') {
  throw "Native smoke harness must stop only the process it started, by the id it recorded"
}
$removeCalls = [regex]::Matches($source, 'Remove-Item[^\r\n]*')
if ($removeCalls.Count -ne 1 -or $removeCalls[0].Value -notmatch '^Remove-Item -LiteralPath \$workspace ') {
  throw "Native smoke harness must delete only its own workspace"
}
if ($source -match 'taskkill|HKLM:|HKCU:|Set-ItemProperty|New-ItemProperty|reg\.exe|Registry::') {
  throw "Native smoke harness must not touch the registry or other processes"
}
foreach ($forbiddenWrite in @('\$env:APPDATA', '\$env:LOCALAPPDATA', '\$env:ProgramFiles')) {
  foreach ($line in ($source -split "`n")) {
    if ($line -match $forbiddenWrite -and $line -match 'WriteAllText|Set-Content|Out-File|Copy-Item|New-Item|CreateDirectory') {
      throw "Native smoke harness must not write under $forbiddenWrite"
    }
  }
}

$previousErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
  $output = & powershell -NoProfile -File $smokePath `
    -ExecutablePath (Join-Path $repoRoot "missing.exe") 2>&1 | Out-String
  $exitCode = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $previousErrorActionPreference
}

if ($exitCode -eq 0) {
  throw "Native smoke harness accepted a missing executable"
}
if ($output -notmatch "Native smoke executable not found") {
  throw "Native smoke harness did not return the static executable error"
}

$tokens = $null
$parseErrors = $null
$ast = [Management.Automation.Language.Parser]::ParseInput($source, [ref]$tokens, [ref]$parseErrors)
$logFunction = $ast.Find({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Get-LogText' }, $true)
Invoke-Expression $logFunction.Extent.Text
$logDirectory = Join-Path ([IO.Path]::GetTempPath()) "kesvio-smoke-log-test-$([Guid]::NewGuid().ToString('N'))"
$smokeProcess = [pscustomobject]@{ Id = 100 }
[IO.Directory]::CreateDirectory($logDirectory) | Out-Null
try {
  [IO.File]::WriteAllText((Join-Path $logDirectory 'kesvio-1000-200.log'), "old process`n")
  [IO.File]::WriteAllText((Join-Path $logDirectory 'kesvio-1000-100.log'), "warm base`n")
  [IO.File]::WriteAllText((Join-Path $logDirectory 'kesvio-1000-100-2.log'), "warm second`n")
  [IO.File]::WriteAllText((Join-Path $logDirectory 'kesvio-1000-100-10.log'), "warm tenth`n")
  [IO.File]::WriteAllText((Join-Path $logDirectory 'kesvio-2000-100.log'), "next bucket`n")
  $text = Get-LogText
  if ($text -ne "warm base`nwarm second`nwarm tenth`nnext bucket`n") {
    throw "Native smoke must read only the current process logs in numeric segment order; received: $text"
  }
} finally {
  $resolved = [IO.Path]::GetFullPath($logDirectory)
  if ((Split-Path -Parent $resolved) -ne ([IO.Path]::GetTempPath()).TrimEnd('\')) {
    throw "Refusing to remove a smoke log fixture outside the temporary directory"
  }
  Remove-Item -LiteralPath $resolved -Recurse -Force
}

Write-Output "Verified native smoke harness safety contract and process log isolation"

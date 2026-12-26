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
  'Add-Result -Step "original window restored"',
  'Complete-SmokeCleanup -Second \$second -Primary \$smokeProcess -Results \$results',
  '\$process\.Handle',
  'if \(\$cleanupSucceeded -and -not \$KeepWorkspace',
  '\[Guid\]::NewGuid\(\)\.ToString\("N"\)',
  '\$livePath\.Equals\(\$smokeExecutable, \[StringComparison\]::OrdinalIgnoreCase\)',
  '\$live\.StartTime -ne \$Target\.StartTime',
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

$stopCalls = [regex]::Matches($source, '\$Target\.Kill\(\)')
if ($stopCalls.Count -ne 1 -or $source -match 'Stop-Process') {
  throw "Native smoke harness must stop only the original process object it started"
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

# Execute only the cleanup coordinator function with synthetic stop results; never start/stop processes.
$cleanupFunction = $ast.Find({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Complete-SmokeCleanup' }, $true)
if (-not $cleanupFunction) { throw 'Native smoke needs a behaviorally testable cleanup coordinator' }
Invoke-Expression $cleanupFunction.Extent.Text
$script:stopCallsFixture = [Collections.Generic.List[string]]::new()
$script:stopFailureFixture = ''
function Stop-Smoke($Target) {
  $script:stopCallsFixture.Add($Target)
  if ($Target -eq $script:stopFailureFixture) { throw 'Synthetic refusal' }
}
foreach ($failure in @('', 'second', 'primary')) {
  $script:stopFailureFixture = $failure
  $script:stopCallsFixture.Clear()
  $results = [Collections.Generic.List[object]]::new()
  $clean = Complete-SmokeCleanup -Second 'second' -Primary 'primary' -Results $results
  if (($script:stopCallsFixture -join ',') -ne 'second,primary') { throw 'Cleanup must check both processes' }
  if ($clean -ne ($failure -eq '')) { throw 'Cleanup must refuse workspace removal when either process cannot be verified stopped' }
  if ($results.Count -ne [int]($failure -ne '')) { throw 'Cleanup failure evidence must be recorded' }
}
# A newer file must not hide deletion/modification of an older protected file.
$stampFunction = $ast.Find({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Get-FolderStamp' }, $true)
Invoke-Expression $stampFunction.Extent.Text
$stampRoot = Join-Path ([IO.Path]::GetTempPath()) "kesvio-smoke-stamp-test-$([Guid]::NewGuid().ToString('N'))"
[IO.Directory]::CreateDirectory($stampRoot) | Out-Null
try {
  $older = Join-Path $stampRoot 'older.txt'
  $newer = Join-Path $stampRoot 'newer.txt'
  [IO.File]::WriteAllText($older,'older')
  [IO.File]::WriteAllText($newer,'newer')
  [IO.File]::SetLastWriteTimeUtc($older,[DateTime]::UtcNow.AddDays(-2))
  $before = Get-FolderStamp $stampRoot
  Remove-Item -LiteralPath $older
  $after = Get-FolderStamp $stampRoot
  if ($before -eq $after) { throw 'Protected folder evidence missed deletion of an older file' }
} finally {
  $resolved = [IO.Path]::GetFullPath($stampRoot)
  if ((Split-Path -Parent $resolved) -ne ([IO.Path]::GetTempPath()).TrimEnd('\\')) { throw 'Unsafe fixture path' }
  Remove-Item -LiteralPath $resolved -Recurse -Force
}
Write-Output "Verified native smoke harness safety contract and process log isolation"

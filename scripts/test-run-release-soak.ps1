$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$soakPath = Join-Path $repoRoot 'scripts/run-release-soak.ps1'
$runtimePath = Join-Path $repoRoot 'scripts/measure-runtime.ps1'
$helperPath = Join-Path $repoRoot 'scripts/runtime-measurement.ps1'
foreach ($path in @($soakPath, $runtimePath)) {
  $source = [IO.File]::ReadAllText($path)
  if ($source -notmatch '\[int\]\$ProcessId' -or $source -notmatch '\[string\]\$ProcessPath' -or $source -notmatch '\$ProcessStartTimeUtc') {
    throw 'Runtime sampler must require PID, exact path and creation time'
  }
  if ($source -match 'Stop-Process|taskkill|Remove-Item') {
    throw 'Runtime sampler must not terminate processes or delete files'
  }
}
$source = [IO.File]::ReadAllText($soakPath)
if ($source -notmatch '\[int\]\$RefreshCancelCycles = 100' -or $source -notmatch '\[int\]\$IdleMinutes = 120' -or $source -notmatch 'operator-confirmed') {
  throw 'Release soak defaults and manual evidence label must remain'
}
. $helperPath

function Assert-Equal($actual, $expected, [string]$message) {
  if ($actual -ne $expected) { throw "$message (expected $expected, got $actual)" }
}
function New-Row($id, $parent, $name, $start, $cpu = 2, $private = 10) {
  [pscustomobject]@{
    ProcessId = $id; ParentProcessId = $parent; Name = $name; CreationDate = $start
    ExecutablePath = "C:\fixture\$name"
    KernelModeTime = [long]($cpu * 10000000); UserModeTime = [long]0
    WorkingSetSize = [long]20; PrivatePageCount = [long]$private
    HandleCount = [int]3; ThreadCount = [int]2
  }
}
$start = [datetime]::SpecifyKind([datetime]'2026-01-01T10:00:00', 'Utc')
$root = New-Row 40 1 'KesVio.exe' $start
$web = New-Row 41 40 'msedgewebview2.exe' $start.AddSeconds(1)
$renderer = New-Row 42 41 'msedgewebview2.exe' $start.AddSeconds(2)
$other = New-Row 43 40 'notepad.exe' $start.AddSeconds(1)
$otherWeb = New-Row 44 43 'msedgewebview2.exe' $start.AddSeconds(2)
$old = New-Row 45 40 'msedgewebview2.exe' $start.AddSeconds(-1)
$rows = @($root,$web,$renderer,$other,$otherWeb,$old)
$selection = Select-OwnedRuntimeRows -RootId 40 -RootPath $root.ExecutablePath -RootStartUtc $start -Rows $rows
Assert-Equal $selection.complete $true 'Complete enumeration'
Assert-Equal (@($selection.rows.ProcessId) -join ',') '41,42' 'Only direct or nested owned WebView2; ignore unrelated apps and stale PID ancestry'
$unknown = New-Row 46 40 'msedgewebview2.exe' $start.AddSeconds(2)
$unknown.ExecutablePath = $null
$incomplete = Select-OwnedRuntimeRows -RootId 40 -RootPath $root.ExecutablePath -RootStartUtc $start -Rows ($rows + $unknown)
Assert-Equal $incomplete.complete $false 'Unverifiable owned child cannot claim complete'
$wrong = Select-OwnedRuntimeRows -RootId 40 -RootPath 'C:\other\KesVio.exe' -RootStartUtc $start -Rows $rows
Assert-Equal $wrong.complete $false 'Wrong root path cannot claim complete'
$reused = Select-OwnedRuntimeRows -RootId 40 -RootPath $root.ExecutablePath -RootStartUtc $start.AddSeconds(1) -Rows $rows
Assert-Equal $reused.complete $false 'PID reuse cannot claim complete'

$rootSample = Convert-RuntimeRow $root
$before = New-RuntimeSample -Root $rootSample -Selection $selection -ObservedAtUtc $start -Ticks 0
Assert-Equal $before.totalPrivateMemoryBytes 30 'Root plus exactly owned children'
Assert-Equal $before.totalHandles 9 'Handle total'
Assert-Equal $before.totalThreads 6 'Thread total'
$root.KernelModeTime += 20000000
$web.KernelModeTime += 10000000
$renderer.KernelModeTime += 10000000
$after = New-RuntimeSample -Root (Convert-RuntimeRow $root) -Selection $selection -ObservedAtUtc $start.AddSeconds(2) -Ticks 200 -Previous $before -LogicalProcessors 4 -TickFrequency 100
Assert-Equal $after.cpuPercent 50 '2 elapsed seconds, 4 CPU seconds, 4 processors'
Assert-Equal $after.cpuEstimateScope 'endpoint-matched sampled process CPU estimate' 'CPU scope must not imply continuous coverage'

$denied = New-RuntimeSample -Root (Convert-RuntimeRow $root) -Selection @{ rows = @(); complete = $false } -ObservedAtUtc $start.AddSeconds(2) -Ticks 200 -Previous $before -LogicalProcessors 4 -TickFrequency 100
Assert-Equal $denied.complete $false 'Denied CIM sample incomplete'
if ($null -ne $denied.totalPrivateMemoryBytes -or $null -ne $denied.cpuPercent) { throw 'Incomplete sample must not manufacture total or CPU' }
$reusedWeb = New-Row 41 40 'msedgewebview2.exe' $start.AddSeconds(3)
$next = Select-OwnedRuntimeRows -RootId 40 -RootPath $root.ExecutablePath -RootStartUtc $start -Rows @($root,$reusedWeb,$renderer)
$changed = New-RuntimeSample -Root (Convert-RuntimeRow $root) -Selection $next -ObservedAtUtc $start.AddSeconds(4) -Ticks 400 -Previous $after -LogicalProcessors 4 -TickFrequency 100
if ($null -ne $changed.cpuPercent) { throw 'Process identity set changed; CPU delta must be unavailable' }
$coverage = Get-RuntimeCpuCoverage @($before,$after,$denied,$changed)
Assert-Equal $coverage.intervalCount 3 'Baseline sample is not an interval'
Assert-Equal $coverage.estimatedIntervalCount 1 'One endpoint-matched estimate'
Assert-Equal $coverage.unavailableIntervalCount 2 'Unavailable intervals counted separately'

$events = Get-RuntimeEventSummary -Lines @(
  '@100 old Scan finished: mode=Refresh',
  '@200 [INFO] Scan finished: mode=Refresh',
  '@201 [WARN] Catalog persistence: scan cancelled before commit',
  '@202 [ERROR] Scan unwinding: stage=opaque detail=private',
  '@203 [INFO] Frontend ready: 123ms after the window was prepared',
  '@999 [INFO] Scan finished: mode=Refresh'
) -StartUnix 200 -EndUnix 300
Assert-Equal $events.scanFinished 1 'Only matching in-window scan milestones'
Assert-Equal $events.scanCancelledBeforeCommit 1 'Explicit cancellation milestone'
Assert-Equal $events.scanUnwinding 1 'Explicit scan error milestone'
Assert-Equal $events.frontendReadyMs 123 'Timestamped startup milestone'
if (($events | ConvertTo-Json) -match 'private|opaque') { throw 'Log contents must not be copied to evidence' }

$previousErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
  $output = & powershell -NoProfile -File $soakPath -ProcessId 0 -ProcessPath (Join-Path $repoRoot 'missing.exe') -ProcessStartTimeUtc '2026-01-01T10:00:00Z' -RefreshCancelCycles 1 -IdleMinutes 0 2>&1 | Out-String
  $exitCode = $LASTEXITCODE
} finally { $ErrorActionPreference = $previousErrorActionPreference }
if ($exitCode -eq 0 -or $output -notmatch 'Release soak target unavailable') {
  throw 'Release soak harness accepted a missing target or returned an unexpected error'
}
Write-Output 'Verified release soak harness and synthetic runtime measurement contract'

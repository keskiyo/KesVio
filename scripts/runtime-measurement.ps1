# Shared identity-based sampler, also used by synthetic contract tests.
function Select-OwnedRuntimeRows($RootId, $RootPath, $RootStartUtc, $Rows) {
  $rootRow = @($Rows | Where-Object ProcessId -eq $RootId)
  if ($rootRow.Count -ne 1 -or -not $rootRow[0].ExecutablePath -or
      $rootRow[0].ExecutablePath -ne $RootPath -or -not $rootRow[0].CreationDate -or
      [math]::Abs(($rootRow[0].CreationDate.ToUniversalTime() - $RootStartUtc).TotalMilliseconds) -gt 1) {
    return @{ rows = @(); complete = $false }
  }
  $parents = @{ ([int]$RootId) = $RootStartUtc }
  $owned = @()
  $complete = $true
  do {
    $added = 0
    foreach ($row in $Rows) {
      $id = [int]$row.ProcessId
      $parentId = [int]$row.ParentProcessId
      if ($parents.ContainsKey($id) -or -not $parents.ContainsKey($parentId) -or $row.Name -ne 'msedgewebview2.exe') { continue }
      if (-not $row.CreationDate -or -not $row.ExecutablePath -or [IO.Path]::GetFileName($row.ExecutablePath) -ne $row.Name) {
        $complete = $false
        continue
      }
      $created = $row.CreationDate.ToUniversalTime()
      if ($created -lt $parents[$parentId]) { continue }
      $parents[$id] = $created
      $owned += $row
      $added++
    }
  } while ($added -gt 0)
  return @{ rows = $owned; complete = $complete }
}

function Convert-RuntimeRow($Row) {
  foreach ($field in @('CreationDate','WorkingSetSize','PrivatePageCount','HandleCount','ThreadCount','KernelModeTime','UserModeTime')) {
    if ($null -eq $Row.$field) { return $null }
  }
  return [ordered]@{
    id = [int]$Row.ProcessId; startUtc = $Row.CreationDate.ToUniversalTime().ToString('o')
    workingSetBytes = [long]$Row.WorkingSetSize; privateBytes = [long]$Row.PrivatePageCount
    handles = [int]$Row.HandleCount; threads = [int]$Row.ThreadCount
    cpuSeconds = (([double]$Row.KernelModeTime + [double]$Row.UserModeTime) / 10000000)
  }
}

function New-RuntimeSample($Root, $Selection, $ObservedAtUtc, $Ticks, $Previous,
    $LogicalProcessors = [Environment]::ProcessorCount, $TickFrequency = [Diagnostics.Stopwatch]::Frequency) {
  $processSamples = @($Root)
  $complete = $Selection.complete
  foreach ($row in $Selection.rows) {
    $child = Convert-RuntimeRow $row
    if ($null -eq $child) { $complete = $false } else { $processSamples += $child }
  }
  $totalWorking = $totalPrivate = $totalHandles = $totalThreads = $childCount = $childWorking = $childPrivate = $cpu = $null
  if ($complete) {
    $totalWorking = [long]0; $totalPrivate = [long]0; $totalHandles = 0; $totalThreads = 0
    foreach ($sample in $processSamples) {
      $totalWorking += $sample.workingSetBytes; $totalPrivate += $sample.privateBytes
      $totalHandles += $sample.handles; $totalThreads += $sample.threads
    }
    $childCount = $processSamples.Count - 1
    $childWorking = $totalWorking - $Root.workingSetBytes
    $childPrivate = $totalPrivate - $Root.privateBytes
    if ($Previous -and $Previous.complete -and $Previous.processSamples.Count -eq $processSamples.Count -and $Ticks -gt $Previous.monotonicTicks) {
      $prior = @{}
      foreach ($p in $Previous.processSamples) { $prior["$($p.id):$($p.startUtc)"] = $p.cpuSeconds }
      $seconds = 0.0
      $same = $true
      foreach ($p in $processSamples) {
        $key = "$($p.id):$($p.startUtc)"
        if (-not $prior.ContainsKey($key) -or $p.cpuSeconds -lt $prior[$key]) { $same = $false; break }
        $seconds += $p.cpuSeconds - $prior[$key]
      }
      if ($same) { $cpu = [math]::Round(100 * $seconds / (($Ticks - $Previous.monotonicTicks) / $TickFrequency) / $LogicalProcessors, 2) }
    }
  }
  return [ordered]@{
    observedAt = $ObservedAtUtc.ToString('o'); monotonicTicks = $Ticks; logicalProcessors = $LogicalProcessors
    complete = $complete; processSamples = $processSamples; cpuPercent = $cpu
    cpuEstimateScope = "endpoint-matched sampled process CPU estimate"
    workingSetBytes = $Root.workingSetBytes; privateMemoryBytes = $Root.privateBytes; virtualMemoryBytes = $Root.virtualBytes
    childWorkingSetBytes = $childWorking; childPrivateMemoryBytes = $childPrivate; childProcessCount = $childCount
    totalWorkingSetBytes = $totalWorking; totalPrivateMemoryBytes = $totalPrivate; totalHandles = $totalHandles; totalThreads = $totalThreads
  }
}

function Get-RuntimeTarget($TargetId, $TargetPath, $TargetStartUtc) {
  try {
    $target = Get-Process -Id $TargetId -ErrorAction Stop
    if (-not $target.Path -or [IO.Path]::GetFullPath($target.Path) -ne $TargetPath -or
        $target.StartTime.ToUniversalTime() -ne $TargetStartUtc) { throw 'Identity differs' }
    return $target
  } catch { throw 'Release soak target unavailable (PID, path or creation time)' }
}

function Get-RuntimeSample($TargetId, $TargetPath, $TargetStartUtc, $Previous) {
  $target = Get-RuntimeTarget $TargetId $TargetPath $TargetStartUtc
  $root = [ordered]@{
    id = $target.Id; startUtc = $TargetStartUtc.ToString('o')
    workingSetBytes = $target.WorkingSet64; privateBytes = $target.PrivateMemorySize64; virtualBytes = $target.VirtualMemorySize64
    handles = $target.HandleCount; threads = $target.Threads.Count; cpuSeconds = $target.TotalProcessorTime.TotalSeconds
  }
  $selection = @{ rows = @(); complete = $false }
  try {
    $rows = @(Get-CimInstance -ClassName Win32_Process -Property ProcessId,ParentProcessId,Name,CreationDate,ExecutablePath,KernelModeTime,UserModeTime,WorkingSetSize,PrivatePageCount,HandleCount,ThreadCount -ErrorAction Stop)
    $selection = Select-OwnedRuntimeRows $TargetId $TargetPath $TargetStartUtc $rows
  } catch { }
  $null = Get-RuntimeTarget $TargetId $TargetPath $TargetStartUtc
  return New-RuntimeSample $root $selection ([datetime]::UtcNow) ([Diagnostics.Stopwatch]::GetTimestamp()) $Previous
}

function Get-RuntimeFingerprint($TargetPath, $RepoRoot) {
  $commit = (& git -C $RepoRoot rev-parse HEAD)
  if ($LASTEXITCODE -ne 0) { throw 'Cannot fingerprint source commit' }
  $diff = @(& git -C $RepoRoot -c core.quotepath=false diff --name-only HEAD)
  if ($LASTEXITCODE -ne 0) { throw 'Cannot fingerprint changed source files' }
  $untracked = @(& git -C $RepoRoot -c core.quotepath=false ls-files --others --exclude-standard)
  if ($LASTEXITCODE -ne 0) { throw 'Cannot fingerprint untracked source files' }
  $entries = @(($diff + $untracked) | Sort-Object -Unique | ForEach-Object {
    $file = Join-Path $RepoRoot $_
    $hash = if (Test-Path -LiteralPath $file -PathType Leaf) { (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash } else { 'MISSING' }
    "$_ $hash"
  })
  $sha = [Security.Cryptography.SHA256]::Create()
  try { $dirtyHash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes(($entries -join "`n")))).Replace('-','') } finally { $sha.Dispose() }
  return [ordered]@{ sourceCommit = $commit.Trim(); changedFiles = $entries.Count; dirtySha256 = $dirtyHash; exeSha256 = (Get-FileHash -LiteralPath $TargetPath -Algorithm SHA256).Hash }
}

function Get-RuntimeLogEvidence($Directory, $TargetId, $TargetStartUtc) {
  if (-not $Directory) { return @() }
  $unix = ([DateTimeOffset]$TargetStartUtc).ToUnixTimeSeconds()
  $segmentStart = $unix - ($unix % 600)
  return @(Get-ChildItem -LiteralPath $Directory -File -ErrorAction Stop | Where-Object {
    $_.Name -match "^kesvio-(\d+)-$TargetId(?:-\d+)?\.log$" -and [long]$Matches[1] -ge $segmentStart -and
      $_.LastWriteTimeUtc -ge $TargetStartUtc -and -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint)
  } | ForEach-Object {
    [ordered]@{ path = $_.FullName; sizeBytes = $_.Length; lastWriteAt = $_.LastWriteTimeUtc.ToString('o') }
  })
}
# These are aggregate log milestones, not a one-to-one mapping to manual cycles.
function Get-RuntimeEventSummary($Lines, $StartUnix, $EndUnix) {
  $events = [ordered]@{ scanFinished = 0; scanCancelledBeforeCommit = 0; scanUnwinding = 0; frontendReadyMs = $null }
  $startup = @()
  foreach ($line in $Lines) {
    if ($line -notmatch '^@(\d+) (.*)$' -or [long]$Matches[1] -lt $StartUnix -or [long]$Matches[1] -gt $EndUnix) { continue }
    $message = $Matches[2]
    if ($message -match ' Scan finished: mode=') { $events.scanFinished++ }
    if ($message -match ' Catalog persistence: scan cancelled before commit$') { $events.scanCancelledBeforeCommit++ }
    if ($message -match ' Scan unwinding: stage=') { $events.scanUnwinding++ }
    if ($message -match ' Frontend ready: (\d+)ms after the window was prepared$') { $startup += [int]$Matches[1] }
  }
  if ($startup.Count -eq 1) { $events.frontendReadyMs = $startup[0] }
  return $events
}

function Get-RuntimeEvents($Files, $StartUtc, $EndUtc) {
  if (-not $Files.Count) { return $null }
  $lines = @($Files | ForEach-Object { Get-Content -LiteralPath $_.path -ErrorAction Stop })
  return Get-RuntimeEventSummary $lines ([DateTimeOffset]$StartUtc).ToUnixTimeSeconds() ([DateTimeOffset]$EndUtc).ToUnixTimeSeconds()
}
function Get-RuntimeCpuCoverage($Samples) {
  $intervals = [math]::Max(0, $Samples.Count - 1)
  $estimated = @($Samples | Select-Object -Skip 1 | Where-Object { $null -ne $_.cpuPercent }).Count
  return [ordered]@{
    scope = 'endpoint-matched sampled process CPU estimate'
    intervalCount = $intervals; estimatedIntervalCount = $estimated; unavailableIntervalCount = $intervals - $estimated
  }
}
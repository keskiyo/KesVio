param(
  [Parameter(Mandatory = $true)]
  [int]$ProcessId,

  [Parameter(Mandatory = $true)]
  [string]$ProcessPath,

  [Parameter(Mandatory = $true)]
  [datetime]$ProcessStartTimeUtc,

  [string]$LogDirectory = '',

  [ValidateRange(1, 1000)]
  [int]$RefreshCancelCycles = 100,

  [ValidateRange(0, 240)]
  [int]$IdleMinutes = 120,

  [ValidateRange(1, 60)]
  [int]$SampleIntervalSeconds = 30,

  [Nullable[double]]$SearchP95Ms,

  [Nullable[double]]$CachedCatalogVisibleMs,

  [Nullable[double]]$CancelAcknowledgementMs
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$evidenceDirectory = Join-Path $repoRoot ".1localDocuments"
$expectedProcessPath = [IO.Path]::GetFullPath($ProcessPath)
$targetStartUtc = $ProcessStartTimeUtc.ToUniversalTime()
. (Join-Path $PSScriptRoot 'runtime-measurement.ps1')

function Get-MemorySample {
  $previous = if ($samples.Count) { $samples[$samples.Count - 1] } else { $null }
  return Get-RuntimeSample $ProcessId $expectedProcessPath $targetStartUtc $previous
}

function Read-CycleOutcome {
  param([int]$Cycle)

  while ($true) {
    $outcome = (Read-Host "Cycle $Cycle/${RefreshCancelCycles}: complete Refresh then Cancel; enter success, cancel or error").Trim().ToLowerInvariant()
    if ($outcome -in @("success", "cancel", "error")) {
      return $outcome
    }
    Write-Host "Enter success, cancel or error"
  }
}

$target = Get-RuntimeTarget $ProcessId $expectedProcessPath $targetStartUtc
$fingerprint = Get-RuntimeFingerprint $expectedProcessPath $repoRoot
$samples = [Collections.Generic.List[object]]::new()
$samples.Add((Get-MemorySample))
$outcomes = [ordered]@{ success = 0; cancel = 0; error = 0 }
$cycleEvidence = @()
$startedAt = [DateTime]::UtcNow

for ($cycle = 1; $cycle -le $RefreshCancelCycles; $cycle += 1) {
  $outcome = Read-CycleOutcome -Cycle $cycle
  $outcomes[$outcome] += 1
  $cycleEvidence += [ordered]@{ cycle = $cycle; observedAt = [datetime]::UtcNow.ToString("o"); outcome = $outcome; evidence = "operator-confirmed" }
  $samples.Add((Get-MemorySample))
}

$idleUntil = [DateTime]::UtcNow.AddMinutes($IdleMinutes)
while ([DateTime]::UtcNow -lt $idleUntil) {
  $remainingSeconds = [Math]::Ceiling(($idleUntil - [DateTime]::UtcNow).TotalSeconds)
  Start-Sleep -Seconds ([Math]::Min($SampleIntervalSeconds, $remainingSeconds))
  $samples.Add((Get-MemorySample))
}

$samples.Add((Get-MemorySample))
$initialWorkingSet = $samples[0].workingSetBytes
$finalWorkingSet = $samples[$samples.Count - 1].workingSetBytes
$workingSetGrowthPercent = if ($initialWorkingSet -eq 0) { $null } else { (($finalWorkingSet - $initialWorkingSet) / $initialWorkingSet) * 100 }
$initialTotalWorkingSet = $samples[0].totalWorkingSetBytes
$finalTotalWorkingSet = $samples[$samples.Count - 1].totalWorkingSetBytes
$totalWorkingSetGrowthPercent = if (-not $samples[0].complete -or -not $samples[$samples.Count - 1].complete -or $initialTotalWorkingSet -eq 0) { $null } else { (($finalTotalWorkingSet - $initialTotalWorkingSet) / $initialTotalWorkingSet) * 100 }
$files = @(Get-RuntimeLogEvidence $LogDirectory $ProcessId $targetStartUtc)
$finishedAt = [datetime]::UtcNow
$endFingerprint = Get-RuntimeFingerprint $expectedProcessPath $repoRoot
$record = [ordered]@{
  sourceCommit = $fingerprint.sourceCommit
  fingerprint = $fingerprint
  endFingerprint = $endFingerprint
  fingerprintUnchanged = ($fingerprint.sourceCommit -eq $endFingerprint.sourceCommit -and $fingerprint.dirtySha256 -eq $endFingerprint.dirtySha256 -and $fingerprint.exeSha256 -eq $endFingerprint.exeSha256)
  process = [ordered]@{
    id = $target.Id
    path = $expectedProcessPath
    startUtc = $targetStartUtc.ToString("o")
  }
  startedAt = $startedAt.ToString("o")
  finishedAt = $finishedAt.ToString("o")
  refreshCancelCycles = $RefreshCancelCycles
  outcomes = $outcomes
  outcomeEvidence = $cycleEvidence
  completeSampleCount = @($samples | Where-Object { $_.complete }).Count
  sampleCount = $samples.Count
  cpuCoverage = Get-RuntimeCpuCoverage $samples
  idleMinutes = $IdleMinutes
  sampleIntervalSeconds = $SampleIntervalSeconds
  measurements = [ordered]@{
    searchP95Ms = $SearchP95Ms
    cachedCatalogVisibleMs = $CachedCatalogVisibleMs
    cancelAcknowledgementMs = $CancelAcknowledgementMs
    workingSetGrowthPercent = $workingSetGrowthPercent
    totalWorkingSetGrowthPercent = $totalWorkingSetGrowthPercent
  }
  memorySamples = $samples
  logs = [ordered]@{
    directory = $LogDirectory
    files = $files
    observedMilestones = Get-RuntimeEvents $files $startedAt $finishedAt
  }
}

[IO.Directory]::CreateDirectory($evidenceDirectory) | Out-Null
$outputPath = Join-Path $evidenceDirectory "release-soak-$($startedAt.ToString('yyyyMMdd-HHmmss')).json"
[IO.File]::WriteAllText($outputPath, ($record | ConvertTo-Json -Depth 8), [Text.UTF8Encoding]::new($false))
Write-Output "Release soak evidence: $outputPath"

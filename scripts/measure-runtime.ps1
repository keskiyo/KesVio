param(
  [Parameter(Mandatory = $true)]
  [int]$ProcessId,
  [Parameter(Mandatory = $true)]
  [string]$ProcessPath,
  [Parameter(Mandatory = $true)]
  [datetime]$ProcessStartTimeUtc,
  [string]$LogDirectory = '',
  [ValidateRange(1,60)]
  [int]$SampleIntervalSeconds = 1
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'runtime-measurement.ps1')
$expectedPath = [IO.Path]::GetFullPath($ProcessPath)
$startUtc = $ProcessStartTimeUtc.ToUniversalTime()
$sample1 = Get-RuntimeSample $ProcessId $expectedPath $startUtc $null
$fingerprint = Get-RuntimeFingerprint $expectedPath (Split-Path -Parent $PSScriptRoot)
Start-Sleep -Seconds $SampleIntervalSeconds
$sample2 = Get-RuntimeSample $ProcessId $expectedPath $startUtc $sample1
$files = @(Get-RuntimeLogEvidence $LogDirectory $ProcessId $startUtc)
$events = Get-RuntimeEvents $files $startUtc ([datetime]::UtcNow)
[ordered]@{
  measuredAt = $sample2.observedAt
  process = @{ id = $ProcessId; path = $expectedPath; startUtc = $startUtc.ToString('o') }
  fingerprint = $fingerprint
  sampleCount = 2
  samples = @($sample1,$sample2)
  processes = if ($sample2.complete) { $sample2.processSamples.Count } else { $null }
  privateMB = if ($sample2.complete) { [math]::Round($sample2.totalPrivateMemoryBytes / 1MB, 1) } else { $null }
  workingSetMB = if ($sample2.complete) { [math]::Round($sample2.totalWorkingSetBytes / 1MB, 1) } else { $null }
  cpuPercent = $sample2.cpuPercent
  cpuCoverage = Get-RuntimeCpuCoverage @($sample1,$sample2)
  frontendReadyMs = $events.frontendReadyMs
  logs = @{ directory = $LogDirectory; files = $files; observedMilestones = $events }
} | ConvertTo-Json -Compress -Depth 8
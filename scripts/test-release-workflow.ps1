$ErrorActionPreference = "Stop"
# The workflow script runs in pwsh, including System.Text.Json's raw member check.
# Execute the same mock under that engine even when the caller uses Windows PowerShell.
if ($PSVersionTable.PSEdition -eq "Desktop") {
  & pwsh -NoProfile -File $PSCommandPath
  if ($LASTEXITCODE -ne 0) { throw "PowerShell Core workflow check failed" }
  return
}
$repoRoot = Split-Path -Parent $PSScriptRoot
$workflowPath = Join-Path $repoRoot ".github/workflows/release.yml"
$verifyWorkflowPath = Join-Path $repoRoot ".github/workflows/verify.yml"
$securityWorkflowPath = Join-Path $repoRoot ".github/workflows/security-audit.yml"
$nodeVersionPath = Join-Path $repoRoot ".node-version"
$rustToolchainPath = Join-Path $repoRoot "rust-toolchain.toml"
if (-not (Test-Path -LiteralPath $workflowPath)) {
  throw "Release workflow not found: $workflowPath"
}
if (-not (Test-Path -LiteralPath $verifyWorkflowPath)) {
  throw "Verification workflow not found: $verifyWorkflowPath"
}
if (-not (Test-Path -LiteralPath $securityWorkflowPath)) {
  throw "Security workflow not found: $securityWorkflowPath"
}
if (-not (Test-Path -LiteralPath $nodeVersionPath) -or -not (Test-Path -LiteralPath $rustToolchainPath)) {
  throw "Pinned toolchain files are missing"
}
$lines = [IO.File]::ReadAllLines($workflowPath)
$workflowDirectory = Join-Path $repoRoot ".github/workflows"

# GitHub expands `${{ }}` before the shell ever sees the script, so an expression inside a `run:`
# body is not a variable — it is source code pasted from an attacker-controllable value. Extracting
# the block scalars by indentation lets the check distinguish that from a legitimate expression in
# a declarative `with:`/`env:` field.
function Get-RunBlock {
  param([string[]]$WorkflowLines)

  $blocks = @()
  for ($index = 0; $index -lt $WorkflowLines.Count; $index += 1) {
    $header = [regex]::Match($WorkflowLines[$index], '^(?<indent>\s*)run:\s*(?<inline>.*)$')
    if (-not $header.Success) {
      continue
    }
    $indent = $header.Groups['indent'].Value.Length
    $body = New-Object System.Collections.Generic.List[string]
    $inline = $header.Groups['inline'].Value
    if ($inline -and $inline -notmatch '^[|>][-+]?\s*$') {
      $body.Add($inline)
    }
    for ($cursor = $index + 1; $cursor -lt $WorkflowLines.Count; $cursor += 1) {
      $next = $WorkflowLines[$cursor]
      if ($next.Trim().Length -eq 0) {
        $body.Add($next)
        continue
      }
      $nextIndent = ([regex]::Match($next, '^(\s*)')).Groups[1].Value.Length
      if ($nextIndent -le $indent) {
        break
      }
      $body.Add($next)
    }
    $blocks += [pscustomobject]@{
      Line = $index + 1
      Body = ($body -join "`n")
    }
  }
  return $blocks
}

$runBlocks = @(Get-RunBlock -WorkflowLines $lines)
if ($runBlocks.Count -eq 0) {
  throw "No run blocks found; the workflow parser is broken"
}

# Every workflow, not just the release one: a shell step in any of them expands expressions the
# same way, so the rule has to cover the whole directory or it only holds where someone remembered.
$workflows = @(Get-ChildItem -LiteralPath $workflowDirectory -Filter *.yml -File)
if ($workflows.Count -lt 2) {
  throw "Expected several workflows under .github/workflows; found $($workflows.Count)"
}
foreach ($workflow in $workflows) {
  foreach ($block in @(Get-RunBlock -WorkflowLines ([IO.File]::ReadAllLines($workflow.FullName)))) {
    if ($block.Body -match '\$\{\{') {
      throw "GitHub expression interpolated into shell source at $($workflow.Name) line $($block.Line). Pass the value through env: and read it as `$env:NAME."
    }
  }
}

# Every shell step that names the release tag must read it from the environment.
foreach ($block in $runBlocks) {
  $referencesTag = $block.Body -match 'gh release|gh api|-Tag |TrimStart\(''v''\)'
  if ($referencesTag -and $block.Body -notmatch '\$env:RELEASE_TAG') {
    throw "Tag-dependent shell step at release.yml line $($block.Line) does not read `$env:RELEASE_TAG"
  }
}

$workflowText = [IO.File]::ReadAllText($workflowPath)
$verifyWorkflowText = [IO.File]::ReadAllText($verifyWorkflowPath)
$securityWorkflowText = [IO.File]::ReadAllText($securityWorkflowPath)
$nodeVersion = [IO.File]::ReadAllText($nodeVersionPath, [Text.Encoding]::UTF8).Trim()
$rustToolchainText = [IO.File]::ReadAllText($rustToolchainPath, [Text.Encoding]::UTF8)
if ($nodeVersion -ne "26.14.0") {
  throw "Pinned Node.js version must be 26.14.0"
}
if ($rustToolchainText -notmatch '(?m)^channel\s*=\s*"1\.96\.0"\s*$') {
  throw "Pinned Rust toolchain must be 1.96.0"
}

foreach ($workflow in @($workflowText, $verifyWorkflowText, $securityWorkflowText)) {
  if ($workflow -match "Setup Node.js" -and $workflow -notmatch "node-version-file: '.node-version'") {
    throw "Node.js workflow setup must read .node-version"
  }
}

foreach ($workflow in @($workflowText, $verifyWorkflowText, $securityWorkflowText)) {
  if ($workflow -match "Setup Rust" -and $workflow -notmatch "toolchain: 1.96.0") {
    throw "Rust workflow setup must pin 1.96.0"
  }
}

if ($verifyWorkflowText -notmatch "toolchain: '1.90.0'") {
  throw "Verification workflow must retain the declared MSRV"
}

if ($verifyWorkflowText -notmatch '& rustc \+1\.90\.0 --version') {
  throw "MSRV declaration check must bypass the repository Rust toolchain override"
}

if ($verifyWorkflowText -notmatch 'cargo \+1\.90\.0 check --locked') {
  throw "MSRV build must bypass the repository Rust toolchain override"
}

if ($securityWorkflowText -notmatch "cargo install cargo-audit --version 0.22.2 --locked") {
  throw "Security workflow must pin cargo-audit 0.22.2"
}

foreach ($workflowPathToCheck in @($workflowPath, $verifyWorkflowPath)) {
  $workflowLines = [IO.File]::ReadAllLines($workflowPathToCheck)
  foreach ($block in @(Get-RunBlock -WorkflowLines $workflowLines)) {
    if ($block.Body -match '(?m)^\s*cargo (test|clippy|check)\b' -and $block.Body -notmatch '--locked') {
      throw "Cargo verification command at $workflowPathToCheck line $($block.Line) must use --locked"
    }
  }
}

foreach ($scriptName in @(
  "scripts/test-verify-updater-signature.ps1",
  "scripts/test-verify-updater-signature-wrapper.ps1",
  "scripts/verify-updater-signature.ps1"
)) {
  if ($workflowText -notmatch [regex]::Escape($scriptName)) {
    throw "Release workflow does not run $scriptName"
  }
}

foreach ($scriptName in @(
  "scripts/test-verify-updater-signature.ps1",
  "scripts/test-verify-updater-signature-wrapper.ps1"
)) {
  if ($verifyWorkflowText -notmatch [regex]::Escape($scriptName)) {
    throw "Verification workflow does not run $scriptName"
  }
}

$collectAssetsIndex = $workflowText.IndexOf("Collect signed bundle assets", [StringComparison]::Ordinal)
$verifySignatureIndex = $workflowText.IndexOf("Verify updater signature", [StringComparison]::Ordinal)
$prepareManifestIndex = $workflowText.IndexOf("Prepare updater manifest", [StringComparison]::Ordinal)
if ($collectAssetsIndex -lt 0 -or $verifySignatureIndex -lt $collectAssetsIndex -or $prepareManifestIndex -lt $verifySignatureIndex) {
  throw "Release workflow does not verify the updater signature before preparing latest.json"
}

# Without an Authenticode certificate, provenance and a checksum file are the only checks a user can
# run on a downloaded installer. Both are release-blocking: an attestation that silently stops being
# produced, or a checksum that never reaches the release page, fails open and nobody notices.
if ($workflowText -notmatch 'uses: actions/attest-build-provenance@[0-9a-f]{40}') {
  throw "Release workflow must attest build provenance with a SHA-pinned action"
}

foreach ($permission in @('id-token: write', 'attestations: write')) {
  if ($workflowText -notmatch [regex]::Escape($permission)) {
    throw "Release workflow must grant '$permission' for build provenance"
  }
}

if ($workflowText -notmatch 'SHA256SUMS\.txt') {
  throw "Release workflow must publish SHA256SUMS.txt"
}

$attestIndex = $workflowText.IndexOf("attest-build-provenance", [StringComparison]::Ordinal)
$verifyAssetsIndex = $workflowText.IndexOf("verify-release-assets.ps1", [StringComparison]::Ordinal)
$publishIndex = $workflowText.IndexOf("--draft=false", [StringComparison]::Ordinal)
if ($verifyAssetsIndex -lt 0 -or $attestIndex -lt $verifyAssetsIndex -or $publishIndex -lt $attestIndex) {
  throw "Release workflow must attest verified assets before it publishes the release"
}

if ($workflowText -notmatch '(?m)^concurrency:\s*$' -or
    $workflowText -notmatch '(?m)^\s+group:\s*release-\$\{\{ github\.ref \}\}\s*$' -or
    $workflowText -notmatch '(?m)^\s+cancel-in-progress:\s*false\s*$') {
  throw "Release workflow must serialize runs per tag without cancelling a publishing run"
}

$sbomIndex = $workflowText.IndexOf("scripts/generate-sbom.ps1", [StringComparison]::Ordinal)
if ($sbomIndex -lt 0 -or $sbomIndex -gt $verifyAssetsIndex) {
  throw "Release workflow must generate the SBOM before it verifies the release assets"
}
$uploadsSbom = $runBlocks | Where-Object {
  $_.Body -match 'gh release upload' -and $_.Body -match '_sbom\.cdx\.json'
}
if (-not $uploadsSbom) {
  throw "Release workflow never uploads the SBOM to the release"
}

$uploadsChecksum = $runBlocks | Where-Object {
  $_.Body -match 'gh release upload' -and $_.Body -match 'SHA256SUMS\.txt'
}
if (-not $uploadsChecksum) {
  throw "Release workflow never uploads SHA256SUMS.txt to the release"
}

foreach ($name in @('RELEASE_TAG', 'REPOSITORY', 'COMMIT_SHA')) {
  $used = $runBlocks | Where-Object { $_.Body -match "\`$env:$name" }
  if (-not $used) {
    continue
  }
  if ($workflowText -notmatch "(?m)^\s*${name}:\s*\`$\{\{") {
    throw "Shell steps read `$env:$name but the workflow never declares $name in an env: block"
  }
}

# The tag reaches the shell as data, so a ref crafted to close a quoted string cannot open a new
# statement. `git check-ref-format` accepts this name, and the trigger is `v*`.
$hostileTag = 'v9.9.9"; Write-Output INJECTED; #'
$previousTag = $env:RELEASE_TAG
try {
  $env:RELEASE_TAG = $hostileTag
  # The exact expression the workflow uses to derive the bundle version from the tag.
  $version = $env:RELEASE_TAG.TrimStart('v')
  $rendered = "KesVio_${version}_x64-setup.exe"
  if ($rendered -notlike "*Write-Output INJECTED*") {
    throw "Crafted-tag fixture did not exercise the injection payload"
  }
  $probe = [scriptblock]::Create('$env:RELEASE_TAG.TrimStart(''v'')')
  $output = (& $probe) -join "`n"
  if ($output -match '^INJECTED$') {
    throw "Crafted tag executed as a separate PowerShell statement"
  }
} finally {
  $env:RELEASE_TAG = $previousTag
}


# Execute the actual publication block against an in-process gh stand-in.
$publication = @($runBlocks | Where-Object { $_.Body -match '--draft=false' })
if ($publication.Count -ne 1) { throw "Expected one publication step" }
function Test-Publication {
  param([int]$FailAt, [string]$MissingAsset, [object]$Draft = $true, [string]$IncompleteAsset, [bool]$ExtraAsset, [string]$WrongDigest, [string]$WrongSize, [string]$MissingDigest, [hashtable]$AssetPatch = @{}, [string]$RawDraft = '', [string]$RawAssets = '', [switch]$DuplicateAssetName, [int]$ExpectedUploads = -1, [bool]$ExpectedSuccess = $false, [bool]$ExpectedPublishAttempt = $false)
  $script:ghCalls = @()
  $script:ghFailAt = $FailAt
  $script:ghDraft = $Draft
  $fixtureNames = @(
    "KesVio_9.9.9_x64-setup.exe",
    "KesVio_9.9.9_x64-setup.exe.sig",
    "latest.json",
    "SHA256SUMS.txt",
    "KesVio_9.9.9_sbom.cdx.json"
  )
  $fixtureFiles = @{}
  for ($index = 0; $index -lt $fixtureNames.Count; $index++) {
    $fixtureFiles[$fixtureNames[$index]] = @{
      size = 123 + $index
      hash = ([string]$index) * 64
    }
  }
  $script:ghAssets = $fixtureNames | Where-Object { $_ -ne $MissingAsset } | ForEach-Object {
    @{
      name = $_
      state = $(if ($_ -eq $IncompleteAsset) { "starter" } else { "uploaded" })
      size = $fixtureFiles[$_].size + [int]($_ -eq $WrongSize)
      digest = $(if ($_ -eq $MissingDigest) { $null } elseif ($_ -eq $WrongDigest) { "sha256:$('f' * 64)" } else { "sha256:$($fixtureFiles[$_].hash)" })
    }
  }
  function Get-Item {
    param([string]$LiteralPath)
    if (-not $LiteralPath.StartsWith('release-assets/')) { throw 'Unexpected fixture path' }
    $entry = $fixtureFiles[$LiteralPath.Substring('release-assets/'.Length)]
    if (-not $entry) { throw 'Unknown fixture file' }
    @{ Length = $entry.size }
  }
  function Get-FileHash {
    param([string]$LiteralPath, [string]$Algorithm)
    if (-not $LiteralPath.StartsWith('release-assets/') -or $Algorithm -ne 'SHA256') { throw 'Unexpected fixture hash request' }
    $entry = $fixtureFiles[$LiteralPath.Substring('release-assets/'.Length)]
    if (-not $entry) { throw 'Unknown fixture file' }
    @{ Hash = $entry.hash.ToUpperInvariant() }
  }
  if ($ExtraAsset) { $script:ghAssets += @{ name = "unexpected.exe"; state = "uploaded"; size = 123 } }
  if ($AssetPatch.Count) {
    $latest = $script:ghAssets | Where-Object { $_.name -eq 'latest.json' }
    foreach ($key in $AssetPatch.Keys) { $latest[$key] = $AssetPatch[$key] }
  }
  if ($DuplicateAssetName) {
    $json = ConvertTo-Json -InputObject @{ isDraft = $script:ghDraft; assets = @($script:ghAssets) } -Compress -Depth 6
    $needle = '"name":"latest.json"'
    if (!$json.Contains($needle)) { throw 'Duplicate-name fixture missing' }
    $RawAssets = $json.Replace($needle, '"name":"foreign.json","name":"latest.json"')
  }
  function gh {
    $script:ghCalls += ,@($args)
    $global:LASTEXITCODE = if ($script:ghCalls.Count -eq $script:ghFailAt) { 1 } else { 0 }
    if ($args[0] -eq 'release' -and $args[1] -eq 'view') {
      if ($RawDraft -and $args[-1] -eq 'isDraft') { $RawDraft }
      elseif ($RawAssets -and $args[-1] -eq 'assets,isDraft') { $RawAssets }
      else { @{ isDraft = $script:ghDraft; assets = @($script:ghAssets) } | ConvertTo-Json -Depth 6 }
    }
  }
  $failed = $false
  try {
    & ([scriptblock]::Create($publication[0].Body))
  } catch {
    $failed = $true
  }
  $published = @($script:ghCalls | Where-Object { $_ -contains '--draft=false' }).Count
  $uploads = @($script:ghCalls | Where-Object { $_ -contains 'upload' }).Count
  if ($ExpectedUploads -ge 0 -and $uploads -ne $ExpectedUploads) { throw "Unexpected upload count $uploads for draft=$Draft" }
  if ($ExpectedSuccess -and ($failed -or $published -ne 1)) { throw "Complete fixture did not publish" }
  if (-not $ExpectedSuccess -and (-not $failed -or $published -ne [int]$ExpectedPublishAttempt)) {
    throw "Publication did not fail closed: call=$FailAt missing=$MissingAsset draft=$Draft; publish count=$published"
  }
}
$previousTag = $env:RELEASE_TAG
try {
  $env:RELEASE_TAG = "v9.9.9"
  foreach ($index in 1..5) { Test-Publication -FailAt $index }
  foreach ($required in @("KesVio_9.9.9_x64-setup.exe", "KesVio_9.9.9_x64-setup.exe.sig", "latest.json", "SHA256SUMS.txt", "KesVio_9.9.9_sbom.cdx.json")) {
    Test-Publication -MissingAsset $required
    Test-Publication -WrongDigest $required
    Test-Publication -WrongSize $required
    Test-Publication -MissingDigest $required
  }
  Test-Publication -IncompleteAsset "latest.json"
  Test-Publication -ExtraAsset $true
  Test-Publication -FailAt 6 -ExpectedPublishAttempt $true
  Test-Publication -Draft $false -ExpectedUploads 0
  Test-Publication -Draft 'true' -ExpectedUploads 0
  Test-Publication -Draft @($true, $false) -ExpectedUploads 0
  Test-Publication -RawDraft '[{"isDraft":true}]' -ExpectedUploads 0
  Test-Publication -RawDraft '{"isDraft":false,"isDraft":true}' -ExpectedUploads 0
  Test-Publication -AssetPatch @{ name = @('latest.json', 'foreign.json') } -ExpectedUploads 3
  Test-Publication -AssetPatch @{ state = @('uploaded', 'starter') } -ExpectedUploads 3
  Test-Publication -AssetPatch @{ digest = @("sha256:$('2' * 64)", '') } -ExpectedUploads 3
  Test-Publication -AssetPatch @{ size = '125' } -ExpectedUploads 3
  Test-Publication -RawAssets '{"isDraft":false,"assets":[]}' -ExpectedUploads 3
  Test-Publication -RawAssets '[{"isDraft":true,"assets":[]}]' -ExpectedUploads 3
  Test-Publication -DuplicateAssetName -ExpectedUploads 3
  Test-Publication -ExpectedSuccess $true -ExpectedUploads 3
} finally {
  $env:RELEASE_TAG = $previousTag
}


$verifyRun = @($runBlocks | Where-Object { $_.Body -match '/actions/workflows/verify\.yml/runs' })
if ($verifyRun.Count -ne 1) { throw "Release workflow must require a successful master CI Verify run" }
function Test-VerifyRun {
  param([object]$Runs, [bool]$ExpectedSuccess = $false, [bool]$ApiError = $false)
  function Invoke-RestMethod {
    param([string]$Uri, [System.Collections.IDictionary]$Headers, [int]$TimeoutSec)
    if ($Uri -notmatch '/actions/workflows/verify\.yml/runs\?' -or $Uri -notmatch 'branch=master' -or
        $Uri -notmatch 'event=push' -or $Uri -notmatch "head_sha=$env:COMMIT_SHA") {
      throw "Unexpected CI verification request"
    }
    if ($ApiError) { throw "CI API unavailable" }
    ConvertFrom-Json -InputObject (ConvertTo-Json -InputObject @{ workflow_runs = $Runs } -Depth 6)
  }
  $failed = $false
  try { & ([scriptblock]::Create($verifyRun[0].Body)) } catch { $failed = $true; $failure = $_ }
  if ($failed -eq $ExpectedSuccess) { throw "Unexpected release CI gate outcome" }
}
$previousSha = $env:COMMIT_SHA
$previousRepo = $env:REPOSITORY
try {
  $env:COMMIT_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  $env:REPOSITORY = 'fixture/repository'
  $success = @{ head_sha = $env:COMMIT_SHA; head_branch = "master"; event = "push"; status = "completed"; conclusion = "success"; run_number = 1 }
  Test-VerifyRun -Runs @($success) -ExpectedSuccess $true
  Test-VerifyRun -Runs @()
  Test-VerifyRun -Runs @($success) -ApiError $true
  foreach ($patch in @(
    @{ conclusion = "failure" },
    @{ status = "in_progress"; conclusion = $null },
    @{ head_sha = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" },
    @{ head_branch = "feature" },
    @{ event = "pull_request" },
    @{ head_branch = "Master" },
    @{ head_sha = @($env:COMMIT_SHA, "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb") },
    @{ head_branch = @('master', 'feature') },
    @{ event = @('push', 'pull_request') },
    @{ status = @('completed', '') },
    @{ conclusion = @('success', '') },
    @{ run_number = '1' },
    @{ run_number = 0 },
    @{ run_number = 1.0 }
  )) {
    $fixture = $success.Clone()
    foreach ($key in $patch.Keys) { $fixture[$key] = $patch[$key] }
    Test-VerifyRun -Runs @($fixture)
  }
  $failedLatest = $success.Clone()
  $failedLatest.run_number = 2
  $failedLatest.conclusion = "failure"
  Test-VerifyRun -Runs @($success, $failedLatest)
  Test-VerifyRun -Runs $success
  Test-VerifyRun -Runs @($null, $success)
  $oldString = $success.Clone()
  $oldString.run_number = '9'
  $newString = $failedLatest.Clone()
  $newString.run_number = '10'
  Test-VerifyRun -Runs @($oldString, $newString)
  $duplicateRun = $failedLatest.Clone()
  $duplicateRun.run_number = $success.run_number
  Test-VerifyRun -Runs @($success, $duplicateRun)
  $latestSuccess = $success.Clone()
  $latestSuccess.run_number = 3
  Test-VerifyRun -Runs @($latestSuccess, $failedLatest) -ExpectedSuccess $true
} finally {
  $env:COMMIT_SHA = $previousSha
  $env:REPOSITORY = $previousRepo
}


$staleBlock = @($runBlocks | Where-Object { $_.Body -match 'Could not list releases' })
if ($staleBlock.Count -ne 1) { throw "Expected one stale draft gate" }
function Test-StaleDrafts {
  param([object[]]$Pages, [object]$Fresh = $null, [string]$RawPages = '', [string]$RawFresh = '', [int]$FailAt = 0, [bool]$ExpectedFailure = $false, [string[]]$ExpectedDeletes = @())
  $script:ghCalls = @()
  $script:ghFailAt = $FailAt
  $script:ghFresh = $Fresh
  $script:ghRawPages = $RawPages
  $script:ghRawFresh = $RawFresh
  function gh {
    $script:ghCalls += ,@($args)
    $global:LASTEXITCODE = if ($script:ghCalls.Count -eq $script:ghFailAt) { 1 } else { 0 }
    if ($args -contains '--slurp') { if ($script:ghRawPages) { $script:ghRawPages } else { ConvertTo-Json -InputObject $Pages -Depth 6 } } elseif ($args -notcontains 'DELETE') { if ($script:ghRawFresh) { $script:ghRawFresh } else { ConvertTo-Json -InputObject $script:ghFresh -Depth 6 } }
  }
  $failed = $false
  try { & ([scriptblock]::Create($staleBlock[0].Body)) } catch { $failed = $true; $failure = $_ }
  $deletes = @($script:ghCalls | Where-Object { $_ -contains 'DELETE' } | ForEach-Object { $_[-1] })
  if ($failed -ne $ExpectedFailure -or (($deletes -join ',') -ne ($ExpectedDeletes -join ','))) {
    throw "Unexpected stale draft gate outcome (failed=$failed deletes=$deletes error=$failure pages=$($Pages | ConvertTo-Json -Compress -Depth 6))"
  }
}
$previousTag = $env:RELEASE_TAG
$previousRepo = $env:REPOSITORY
try {
  $env:RELEASE_TAG = "v9.9.9"
  $env:REPOSITORY = 'fixture/repository'
  $unrelated = @{ draft = $true; tag_name = 'v9.0.0'; name = 'Other'; id = 1 }
  $stale = @{ draft = $true; tag_name = 'v9.9.9'; name = 'KesVio v9.9.9'; id = 2 }
  $sameTitle = @{ draft = $true; tag_name = 'v9.9.8'; name = 'KesVio v9.9.9'; id = 4 }
  $wrongName = @{ draft = $true; tag_name = 'v9.9.9'; name = 'Unexpected'; id = 5 }
  $duplicate = @{ draft = $true; tag_name = 'v9.9.9'; name = 'KesVio v9.9.9'; id = 6 }
  $partial = @{ draft = $true; name = 'KesVio v9.9.9'; id = 7 }
  $published = @{ draft = $false; tag_name = 'v9.9.9'; name = 'KesVio v9.9.9'; id = 3 }
  Test-StaleDrafts -Pages @() -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@())
  Test-StaleDrafts -Pages @(,@($sameTitle)) -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($stale); ,@($sameTitle)) -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($wrongName)) -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($stale,$duplicate)) -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($partial)) -ExpectedFailure $true
  $conflict = @{ draft = $true; tag_name = 'v9.0.0'; name = 'Other'; id = 2 }
  Test-StaleDrafts -Pages @(,@($stale); ,@($conflict)) -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($stale)) -Fresh $conflict -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($stale)) -Fresh $published -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($stale)) -RawFresh '{"draft":false,"draft":true,"tag_name":"v9.9.9","name":"KesVio v9.9.9","id":2}' -ExpectedFailure $true
  Test-StaleDrafts -RawPages '[[{"draft":true,"tag_name":"v9.9.9","name":"KesVio v9.9.9","id":1,"id":2}]]' -Fresh $stale -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($stale)) -Fresh @(,$stale) -ExpectedFailure $true
  $nonScalar = @{ draft = $true; tag_name = @('v9.9.9'); name = @('KesVio v9.9.9'); id = 2 }
  Test-StaleDrafts -Pages @(,@($stale)) -Fresh $nonScalar -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($nonScalar)) -ExpectedFailure $true
  $arrayId = @{ draft = $true; tag_name = 'v9.9.9'; name = 'KesVio v9.9.9'; id = @(2) }
  Test-StaleDrafts -Pages @(,@($stale)) -Fresh $arrayId -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($arrayId)) -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,(,@($stale))) -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($unrelated); ,@($stale)) -Fresh $stale -ExpectedDeletes @('repos/fixture/repository/releases/2')
  Test-StaleDrafts -Pages @(,@($stale); ,@($published)) -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($stale)) -FailAt 1 -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($stale)) -Fresh $stale -FailAt 2 -ExpectedFailure $true
  Test-StaleDrafts -Pages @(,@($stale)) -Fresh $stale -FailAt 3 -ExpectedFailure $true -ExpectedDeletes @('repos/fixture/repository/releases/2')
} finally {
  $env:RELEASE_TAG = $previousTag
  $env:REPOSITORY = $previousRepo
}

if ($workflowText -notmatch "(?m)^\s+args: '-- --locked'\s*$") {
  throw "Release packaging must retain locked Cargo dependencies"
}
foreach ($workflow in @($workflowText, $verifyWorkflowText)) {
  if ($workflow -notmatch '(?m)^\s+run: node --test scripts/test-catalog-diagnose\.mjs\s*$') {
    throw "Both Verify and Release must test catalog diagnosis"
  }
}
Write-Output "Verified release workflow tag transport and publication gates"

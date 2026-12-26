$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$fixtureRoot = Join-Path ([IO.Path]::GetTempPath()) "kesvio-manifest-test-$([Guid]::NewGuid().ToString('N'))"
$assetsDir = Join-Path $fixtureRoot "assets"
$notesPath = Join-Path $fixtureRoot "release-notes.md"

try {
  New-Item -ItemType Directory -Path $assetsDir | Out-Null
  [IO.File]::WriteAllBytes((Join-Path $assetsDir "KesVio_9.8.7_x64-setup.exe"), [byte[]](1, 2, 3))
  [IO.File]::WriteAllText(
    (Join-Path $assetsDir "KesVio_9.8.7_x64-setup.exe.sig"),
    "test-signature",
    [Text.UTF8Encoding]::new($false)
  )
  $unicodeWord = -join @(
    [char]0x041A,
    [char]0x0430,
    [char]0x0442,
    [char]0x0430,
    [char]0x043B,
    [char]0x043E,
    [char]0x0433
  )
  $expectedNotes = "## Highlights`n`n- First change.`n- Unicode: $unicodeWord."
  [IO.File]::WriteAllText($notesPath, $expectedNotes, [Text.UTF8Encoding]::new($false))

  & (Join-Path $repoRoot "scripts/prepare-release-manifest.ps1") `
    -AssetsDir $assetsDir `
    -Tag "v9.8.7" `
    -NotesPath $notesPath

  $manifestText = [IO.File]::ReadAllText(
    (Join-Path $assetsDir "latest.json"),
    [Text.Encoding]::UTF8
  )
  $manifest = $manifestText | ConvertFrom-Json
  if ($manifest.notes -ne $expectedNotes) {
    throw "Manifest notes do not match the release notes file: expected $($expectedNotes.Length) characters, got $($manifest.notes.Length)"
  }

  $setupName = "KesVio_9.8.7_x64-setup.exe"
  $hash = (Get-FileHash -LiteralPath (Join-Path $assetsDir $setupName)).Hash.ToLowerInvariant()
  [IO.File]::WriteAllText((Join-Path $assetsDir "SHA256SUMS.txt"), "$hash  $setupName")
  [IO.File]::WriteAllText((Join-Path $assetsDir "KesVio_9.8.7_sbom.cdx.json"), '{"bomFormat":"CycloneDX","metadata":{"component":{"version":"9.8.7"}},"components":[{"name":"fixture"}]}')
  $verify = Join-Path $repoRoot "scripts/verify-release-assets.ps1"
  & $verify -AssetsDir $assetsDir -Tag "v9.8.7"
  foreach ($attack in @(
    @{ Field = "url"; Value = "https://example.invalid/releases/download/v9.8.7/$setupName"; Expected = "canonical updater URL" },
    @{ Field = "url"; Value = "https://github.com/keskiyo/KesVio/releases/download/v9.8.6/$setupName"; Expected = "canonical updater URL" },
    @{ Field = "signature"; Value = "other-signature"; Expected = "signature file" }
  )) {
    $mutated = $manifestText | ConvertFrom-Json
    foreach ($target in @($mutated.platforms."windows-x86_64", $mutated.platforms."windows-x86_64-nsis")) {
      $target.($attack.Field) = $attack.Value
    }
    [IO.File]::WriteAllText((Join-Path $assetsDir "latest.json"), ($mutated | ConvertTo-Json -Depth 20))
    $rejected = $false
    try {
      & $verify -AssetsDir $assetsDir -Tag "v9.8.7"
    } catch {
      if ($_.Exception.Message -notmatch [regex]::Escape($attack.Expected)) { throw }
      $rejected = $true
    }
    if (!$rejected) { throw "Verifier accepted tampered $($attack.Field): $($attack.Value)" }
  }
  Write-Output "Verified release notes and canonical updater assets"
} finally {
  if (Test-Path -LiteralPath $fixtureRoot) {
    Remove-Item -LiteralPath $fixtureRoot -Recurse -Force
  }
}

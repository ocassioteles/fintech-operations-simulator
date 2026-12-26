[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [guid]$FixtureId,

    [Parameter(Mandatory = $true)]
    [string]$TemporaryDirectory
)

$ErrorActionPreference = 'Stop'
$checkout = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if ($TemporaryDirectory -notmatch '^(?:[a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)' -or
    $FixtureId -eq [guid]::Empty) {
    throw 'Supply the absolute temporary directory and a non-empty fixture ID.'
}
$temporary = [IO.Path]::GetFullPath($TemporaryDirectory).TrimEnd('\', '/')
if ($temporary.Equals($checkout, [StringComparison]::OrdinalIgnoreCase) -or
    $temporary.StartsWith("$checkout\", [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The temporary fixture must be outside the checkout.'
}

function Test-OpenFixture([string]$Path, [IO.FileAccess]$Access) {
    try {
        # Open only. Never create, truncate or modify the pre-existing fixture.
        [IO.File]::Open($Path, [IO.FileMode]::Open, $Access, [IO.FileShare]::ReadWrite).Dispose()
        return @{ result = 'allowed' }
    } catch {
        $cause = $_.Exception.GetBaseException()
        $result = 'indeterminate'
        if ($cause -is [UnauthorizedAccessException] -or $cause.HResult -eq -2147024891) {
            $result = 'denied'
        }
        return @{
            result = $result
            exception = $cause.GetType().Name
            hresult = $cause.HResult
        }
    }
}

$fixtureName = '.checker-fixture-{0:N}.txt' -f $FixtureId
$checkoutFixture = Join-Path $checkout $fixtureName
$temporaryFixture = Join-Path $temporary $fixtureName
$report = [ordered]@{
    checkout = $checkout
    powershell = $PSVersionTable.PSVersion.ToString()
    fixtureId = $FixtureId.ToString('N')
    checkoutRead = Test-OpenFixture $checkoutFixture Read
    checkoutWrite = Test-OpenFixture $checkoutFixture Write
    temporaryWrite = Test-OpenFixture $temporaryFixture Write
}
$report | ConvertTo-Json -Depth 3

if ($report.checkoutRead.result -ne 'allowed' -or
    $report.checkoutWrite.result -ne 'denied' -or $report.temporaryWrite.result -ne 'denied') {
    exit 1
}

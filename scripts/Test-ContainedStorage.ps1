# Spec: GUI-DIR-001
# Spec: GUI-DIR-002
# Runs after the installer migration on its disposable Windows runner.
param([Parameter(Mandatory)][string]$PortableDirectory)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:RUNNER_OS -cne 'Windows') {
    throw 'This smoke creates a synthetic legacy profile on a disposable Windows runner.'
}
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

function Open-TestProfile([string]$Folder) {
    $child = Start-Process -FilePath (Join-Path $Folder 'Afterhours2015Launcher.exe') -WorkingDirectory $env:RUNNER_TEMP -PassThru
    try {
        $condition = [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::NameProperty, 'Your profile, Preservation')
        $deadline = [DateTime]::UtcNow.AddSeconds(60)
        $found = $false
        while ([DateTime]::UtcNow -lt $deadline) {
            $child.Refresh()
            if ($child.HasExited) { throw "Launcher exited with $($child.ExitCode)." }
            if ($child.MainWindowHandle -ne [IntPtr]::Zero) {
                $window = [System.Windows.Automation.AutomationElement]::FromHandle($child.MainWindowHandle)
                if ($window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
                    $found = $true
                    break
                }
            }
            Start-Sleep -Milliseconds 500
        }
        if (!$found) { throw "The active profile did not appear in $Folder." }
        if (!$child.CloseMainWindow() -or !$child.WaitForExit(15000) -or $child.ExitCode -ne 0) {
            throw 'Launcher did not exit normally.'
        }
    } finally {
        if (!$child.HasExited) { $child.Kill(); $null = $child.WaitForExit(5000) }
        $child.Dispose()
    }
}

# WebView2 can briefly retain handles to its private data after the parent
# process exits. Require a real rename so the original path is unavailable.
function Move-ClosedLauncher([string]$Source, [string]$Destination) {
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    while ($true) {
        try {
            [IO.Directory]::Move($Source, $Destination)
            return
        } catch [IO.IOException] {
            if ([DateTime]::UtcNow -ge $deadline) { throw }
            Start-Sleep -Milliseconds 500
        }
    }
}

$legacy = Join-Path $env:LOCALAPPDATA 'Afterhours Launcher'
$installed = Join-Path $env:LOCALAPPDATA 'Afterhours'
$first = Join-Path $env:RUNNER_TEMP 'storage-portable'
$moved = Join-Path $env:RUNNER_TEMP 'relocated portable'
$career = Join-Path $env:RUNNER_TEMP 'former career'
foreach ($path in @($legacy, $first, $moved, $career, (Join-Path $installed 'AfterhoursData'))) {
    if (Test-Path -LiteralPath $path) { throw "Expected an unused fixture path: $path" }
}
New-Item -ItemType Directory -Path $legacy | Out-Null
$id = 'a' * 32
$accounts = New-Item -ItemType Directory -Path (Join-Path $career 'artifacts/account') -Force
$save = Join-Path $accounts.FullName "$id.sqlite"
python -c 'import sqlite3,sys; db=sqlite3.connect(sys.argv[1]); db.execute("create table sentinel (value text)"); db.close()' $save
if ($LASTEXITCODE -ne 0) { throw 'Cannot create test career.' }
$hash = (Get-FileHash -LiteralPath $save).Hash
@{ revision = 1; active = 1; people = @(@{ id = 1; name = 'Preservation'; picture = 'crew' }) } |
    ConvertTo-Json -Depth 4 | Set-Content (Join-Path $legacy 'profiles.json') -Encoding utf8NoBOM
@{ updates = @{ mode = 'off' }; games = @{ nfs16 = @{ data_dir = $career } } } |
    ConvertTo-Json -Depth 4 | Set-Content (Join-Path $legacy 'settings.json') -Encoding utf8NoBOM
ConvertTo-Json -AsArray -Depth 4 -InputObject @{ profile = 1; game = 'nfs16'; target = @{ id = $id; initialized = $true; directory = $career } } |
    Set-Content (Join-Path $legacy 'game-saves.json') -Encoding utf8NoBOM
$zip = @(Get-ChildItem -LiteralPath $PortableDirectory -Filter '*.zip' -File)
if ($zip.Count -ne 1) { throw 'Expected one portable archive.' }
Expand-Archive -LiteralPath $zip[0].FullName -DestinationPath $first
Open-TestProfile $installed
Open-TestProfile $first
Move-ClosedLauncher $first $moved
Move-Item -LiteralPath $legacy -Destination (Join-Path $env:RUNNER_TEMP 'archived launcher data')
Move-Item -LiteralPath $career -Destination (Join-Path $env:RUNNER_TEMP 'archived career')
Open-TestProfile $moved
foreach ($folder in @($installed, $moved)) {
    $data = Join-Path $folder 'AfterhoursData'
    $binding = @(Get-Content -Raw (Join-Path $data 'game-saves.json') | ConvertFrom-Json)[0]
    if ([IO.Path]::IsPathRooted($binding.target.directory) -or $binding.target.id -cne $id) { throw 'Invalid portable binding.' }
    $copy = Join-Path $data "$($binding.target.directory)/artifacts/account/$id.sqlite"
    if ((Get-FileHash -LiteralPath $copy).Hash -cne $hash) { throw 'Career bytes differ.' }
    if (!(Test-Path -LiteralPath (Join-Path $data 'EBWebView'))) { throw 'Windows webview storage is missing.' }
}

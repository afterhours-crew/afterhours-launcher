# Selected-run export only. Match process identity, creation time, exit time and exception.
$start = [DateTimeOffset]::Parse('GAME_START').UtcDateTime
$end = [DateTimeOffset]::Parse('GAME_END').UtcDateTime
$filter = @{LogName='Application'; ProviderName='Application Error'; Id=1000; StartTime=$end.AddSeconds(-5); EndTime=$end.AddSeconds(15)}
$match = $null
foreach ($event in (Get-WinEvent -FilterHashtable $filter -MaxEvents 64 -ErrorAction SilentlyContinue)) {
    $data = @{}
    foreach ($field in ([xml]$event.ToXml()).Event.EventData.Data) { $data[$field.Name] = $field.InnerText }
    if ($data.AppName -ine 'NFS16.exe' -or $data.ExceptionCode -notmatch '^(0x)?GAME_CODE$') { continue }
    try {
        $processId = [Convert]::ToUInt32($data.ProcessId,16)
        $created = [DateTime]::FromFileTimeUtc([Convert]::ToInt64($data.ProcessCreationTime,16))
        if ($processId -ne GAME_PID -or [Math]::Abs(($created - $start).TotalSeconds) -gt 2) { continue }
        $module = [IO.Path]::GetFileName($data.ModuleName)
        if ($module -notmatch '^[a-zA-Z0-9._-]{1,128}$' -or $data.FaultingOffset -notmatch '^(0x)?[a-fA-F0-9]{1,16}$') { continue }
        if ($null -ne $match) { return }
        $match = @{module=$module; offset=$data.FaultingOffset; exception='0xGAME_CODE'; event_id=1000}
    } catch { continue }
}
if ($null -ne $match) { $match | ConvertTo-Json -Compress }

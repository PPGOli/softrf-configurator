param([Parameter(Mandatory=$true)][string]$Aia)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Aia))
try {
  $blocks = @($archive.Entries | Where-Object { $_.FullName.EndsWith('/Screen1.bky') })
  if ($blocks.Count -ne 1) { throw 'Expected one Blockly file.' }
  $reader = [IO.StreamReader]::new($blocks[0].Open())
  try { [xml]$doc = $reader.ReadToEnd() } finally { $reader.Dispose() }
  $ids = @{}
  foreach ($block in $doc.SelectNodes("//*[local-name()='block']")) {
    $id = $block.GetAttribute('id')
    if (-not $id -or $ids.ContainsKey($id)) { throw "Missing or duplicate block ID: $id" }
    $ids[$id] = $true
  }
  foreach ($text in @('bridge:send-start', 'bridge:send-stop', 'send:ready', 'send:disconnected')) {
    if (-not $doc.SelectSingleNode("//*[local-name()='field' and @name='TEXT' and text()='$text']")) {
      throw "Missing bridge marker $text"
    }
  }
  $trigger = $doc.SelectSingleNode("//*[local-name()='block' and @type='procedures_defnoreturn' and *[local-name()='field' and @name='NAME' and text()='TriggerGetOutput']]")
  if (-not $trigger -or $trigger.InnerText -notmatch 'window\.startAppSettingsSend') {
    throw 'Settings send does not start the transaction bridge.'
  }
  $receive = $doc.SelectSingleNode("//*[local-name()='block' and *[local-name()='mutation' and @instance_name='BLE' and @event_name='StringsReceived']]")
  if (-not $receive -or $receive.InnerText -notmatch 'global MBReadActive' -or $receive.InnerText -notmatch 'rx\|') {
    throw 'Bluetooth responses are not routed through the read buffer.'
  }
  $disconnect = $doc.SelectSingleNode("//*[local-name()='block' and *[local-name()='mutation' and @instance_name='BLE' and @event_name='Disconnected']]")
  if (-not $disconnect -or $disconnect.InnerText -notmatch 'global MBSendActive' -or $disconnect.InnerText -notmatch 'send:disconnected') {
    throw 'Bluetooth disconnect is not routed to the transaction bridge.'
  }
  foreach ($name in @('mb-ble.js', 'mb-settings.js', 'mb-display-settings.html')) {
    $entry = $archive.GetEntry("assets/$name")
    if (-not $entry) { throw "Missing asset $name" }
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $actual = $reader.ReadToEnd() } finally { $reader.Dispose() }
    $expected = [IO.File]::ReadAllText((Join-Path $PSScriptRoot "..\appinventor-source\assets\$name"))
    if ($actual -cne $expected) { throw "Packaged asset differs from source: $name" }
  }
  Write-Output 'Transaction project structure tests passed.'
} finally { $archive.Dispose() }

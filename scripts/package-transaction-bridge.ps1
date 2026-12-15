param(
  [Parameter(Mandatory=$true)][string]$InputAia,
  [Parameter(Mandatory=$true)][string]$OutputAia
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$inputPath = (Resolve-Path -LiteralPath $InputAia).Path
$outputPath = [IO.Path]::GetFullPath($OutputAia)
if ($inputPath -eq $outputPath -or (Test-Path -LiteralPath $outputPath)) {
  throw 'Output must be a new file, different from the input AIA.'
}

$counter = 0
function Block([string]$type, [string]$body) {
  $script:counter++
  return "<block type=`"$type`" id=`"tx-generated-$script:counter`">$body</block>"
}
function Field([string]$name, [string]$text) {
  return "<field name=`"$name`">$([Security.SecurityElement]::Escape($text))</field>"
}
function Value([string]$name, [string]$body) { return "<value name=`"$name`">$body</value>" }
function Statement([string]$name, [string]$body) { return "<statement name=`"$name`">$body</statement>" }
function Next([string]$body) { return "<next>$body</next>" }
function Text([string]$value) { return Block 'text' (Field 'TEXT' $value) }
function Bool([bool]$value) { return Block 'logic_boolean' (Field 'BOOL' "$value".ToUpperInvariant()) }
function GetVar([string]$name) { return Block 'lexical_variable_get' (Field 'VAR' $name) }
function EventValue() {
  return Block 'lexical_variable_get' ('<mutation xmlns="http://www.w3.org/1999/xhtml"><eventparam name="value"></eventparam></mutation>' + (Field 'VAR' 'value'))
}
function SetVar([string]$name, [string]$value, [string]$next = '') {
  $body = (Field 'VAR' $name) + (Value 'VALUE' $value)
  if ($next) { $body += Next $next }
  return Block 'lexical_variable_set' $body
}
function Equal([string]$a, [string]$b) {
  return Block 'logic_compare' ((Field 'OP' 'EQ') + (Value 'A' $a) + (Value 'B' $b))
}
function IfBlock([string]$condition, [string]$then, [string]$otherwise = '', [string]$next = '') {
  $body = if ($otherwise) { '<mutation xmlns="http://www.w3.org/1999/xhtml" else="1"></mutation>' } else { '' }
  $body += (Value 'IF0' $condition) + (Statement 'DO0' $then)
  if ($otherwise) { $body += Statement 'ELSE' $otherwise }
  if ($next) { $body += Next $next }
  return Block 'controls_if' $body
}
function WebValue([string]$value) {
  $body = '<mutation xmlns="http://www.w3.org/1999/xhtml" component_type="WebViewer" property_name="WebViewString" instance_name="WebViewer1" is_generic="false" set_or_get="set"></mutation>'
  return Block 'component_set_get' ($body + (Field 'COMPONENT_SELECTOR' 'WebViewer1') +
    (Field 'PROP' 'WebViewString') + (Value 'VALUE' $value))
}
function ParseBlock([xml]$doc, [string]$body) {
  [xml]$fragment = "<xml xmlns=`"https://developers.google.com/blockly/xml`">$body</xml>"
  return $doc.ImportNode($fragment.DocumentElement.FirstChild, $true)
}
function PutEntry($archive, [string]$name, [byte[]]$bytes) {
  $existing = $archive.GetEntry($name)
  if (-not $existing) { throw "Required project entry not found: $name" }
  $existing.Delete()
  $entry = $archive.CreateEntry($name)
  $stream = $entry.Open()
  try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
}

$archive = [IO.Compression.ZipFile]::OpenRead($inputPath)
try {
  $entries = @($archive.Entries | Where-Object { $_.FullName.EndsWith('/Screen1.bky') })
  if ($entries.Count -ne 1) { throw 'Expected exactly one Screen1.bky.' }
  $blockPath = $entries[0].FullName
  $reader = [IO.StreamReader]::new($entries[0].Open())
  try { [xml]$doc = $reader.ReadToEnd() } finally { $reader.Dispose() }
} finally { $archive.Dispose() }

if ($doc.SelectSingleNode("//*[@id='tx-generated-1']")) {
  throw 'Transaction bridge appears to be already installed.'
}
$global = (Field 'NAME' 'MBSendActive') + (Value 'VALUE' (Bool $false))
[void]$doc.DocumentElement.AppendChild((ParseBlock $doc (Block 'global_declaration' $global)))

$trigger = $doc.SelectSingleNode("//*[local-name()='block' and @type='procedures_defnoreturn' and *[local-name()='field' and @name='NAME' and text()='TriggerGetOutput']]")
$script = $trigger.SelectSingleNode(".//*[local-name()='block' and @type='text']/*[local-name()='field' and @name='TEXT']")
$originalScript = "window.AppInventor.setWebViewString(document.getElementById('output').textContent)"
if (-not $script -or $script.InnerText -ne $originalScript) { throw 'Unexpected settings-send trigger.' }
$script.InnerText = "if(window.startAppSettingsSend){window.startAppSettingsSend();}else{$originalScript;}"

$bridge = $doc.SelectSingleNode("//*[local-name()='block' and *[local-name()='mutation' and @instance_name='WebViewer1' and @event_name='WebViewStringChange']]/*[local-name()='statement' and @name='DO']")
if (-not $bridge -or -not $bridge.FirstChild) { throw 'WebView bridge handler not found.' }
$connected = Block 'component_set_get' ('<mutation xmlns="http://www.w3.org/1999/xhtml" component_type="BluetoothLE" property_name="IsDeviceConnected" instance_name="BLE" is_generic="false" set_or_get="get"></mutation>' + (Field 'COMPONENT_SELECTOR' 'BLE') + (Field 'PROP' 'IsDeviceConnected'))
$ready = SetVar 'global MBLiveActive' (Bool $false) (SetVar 'global MBReadBuffer' (Text '') (SetVar 'global MBReadActive' (Bool $true) (SetVar 'global MBSendActive' (Bool $true) (WebValue (Text 'send:ready')))))
$start = IfBlock $connected $ready (WebValue (Text 'send:disconnected'))
$stop = SetVar 'global MBSendActive' (Bool $false) (SetVar 'global MBReadActive' (Bool $false))
$old = $bridge.FirstChild
$wrapper = IfBlock (Equal (EventValue) (Text 'bridge:send-start')) $start (IfBlock (Equal (EventValue) (Text 'bridge:send-stop')) $stop $old.OuterXml)
[void]$bridge.ReplaceChild((ParseBlock $doc $wrapper), $old)

$disconnect = $doc.SelectSingleNode("//*[local-name()='block' and *[local-name()='mutation' and @instance_name='BLE' and @event_name='Disconnected']]/*[local-name()='statement' and @name='DO']")
if (-not $disconnect -or -not $disconnect.FirstChild) { throw 'BLE disconnect handler not found.' }
$old = $disconnect.FirstChild
$notice = SetVar 'global MBSendActive' (Bool $false) (SetVar 'global MBReadActive' (Bool $false) (WebValue (Text 'send:disconnected')))
$wrapper = IfBlock (GetVar 'global MBSendActive') $notice '' $old.OuterXml
[void]$disconnect.ReplaceChild((ParseBlock $doc $wrapper), $old)

$assets = Join-Path (Split-Path $PSScriptRoot -Parent) 'appinventor-source\assets'
$assetNames = @('mb-ble.js', 'mb-settings.js', 'mb-display-settings.html')
$created = $false
try {
  $destination = [IO.File]::Open($outputPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
  $created = $true
  try {
    $source = [IO.File]::OpenRead($inputPath)
    try { $source.CopyTo($destination) } finally { $source.Dispose() }
  } finally { $destination.Dispose() }
  $archive = [IO.Compression.ZipFile]::Open($outputPath, [IO.Compression.ZipArchiveMode]::Update)
  try {
    PutEntry $archive $blockPath ([Text.Encoding]::UTF8.GetBytes($doc.OuterXml))
    foreach ($name in $assetNames) {
      PutEntry $archive "assets/$name" ([IO.File]::ReadAllBytes((Join-Path $assets $name)))
    }
  } finally { $archive.Dispose() }
} catch {
  if ($created) { Remove-Item -LiteralPath $outputPath }
  throw
}
Write-Output "Created $outputPath"

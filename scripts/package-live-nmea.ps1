param(
  [Parameter(Mandatory=$true)][string]$InputAia,
  [Parameter(Mandatory=$true)][string]$OutputAia,
  [Parameter(Mandatory=$true)][string]$ExtensionDirectory
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$inputPath = (Resolve-Path -LiteralPath $InputAia).Path
$outputPath = [IO.Path]::GetFullPath($OutputAia)
if ($inputPath -eq $outputPath) { throw 'Input and output AIA must be different files.' }
if (Test-Path -LiteralPath $outputPath) { throw 'Output AIA already exists.' }

$counter = 0
function Block([string]$type, [string]$body) {
  $script:counter++
  return "<block type=`"$type`" id=`"live-generated-$script:counter`">$body</block>"
}
function Field([string]$name, [string]$text) {
  return "<field name=`"$name`">$([Security.SecurityElement]::Escape($text))</field>"
}
function Value([string]$name, [string]$body) { return "<value name=`"$name`">$body</value>" }
function Statement([string]$name, [string]$body) { return "<statement name=`"$name`">$body</statement>" }
function Next([string]$body) { return "<next>$body</next>" }
function GetVar([string]$name) { return Block 'lexical_variable_get' (Field 'VAR' $name) }
function EventValue() { return Block 'lexical_variable_get' ('<mutation xmlns="http://www.w3.org/1999/xhtml"><eventparam name="value"></eventparam></mutation>' + (Field 'VAR' 'value')) }
function Text([string]$value) { return Block 'text' (Field 'TEXT' $value) }
function Number([int]$value) { return Block 'math_number' (Field 'NUM' "$value") }
function Bool([bool]$value) { return Block 'logic_boolean' (Field 'BOOL' "$value".ToUpperInvariant()) }
function SetVar([string]$name, [string]$value, [string]$next = '') {
  $body = (Field 'VAR' $name) + (Value 'VALUE' $value)
  if ($next) { $body += Next $next }
  return Block 'lexical_variable_set' $body
}
function Join([string[]]$items) {
  $body = "<mutation xmlns=`"http://www.w3.org/1999/xhtml`" items=`"$($items.Count)`"></mutation>"
  for ($i=0; $i -lt $items.Count; $i++) { $body += Value "ADD$i" $items[$i] }
  return Block 'text_join' $body
}
function Length([string]$value) { return Block 'text_length' (Value 'VALUE' $value) }
function Math2([string]$type, [string]$a, [string]$b) {
  if ($type -eq 'math_add') {
    return Block $type ('<mutation xmlns="http://www.w3.org/1999/xhtml" items="2"></mutation>' + (Value 'NUM0' $a) + (Value 'NUM1' $b))
  }
  return Block $type ((Value 'A' $a) + (Value 'B' $b))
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
function WebValue([string]$value, [string]$next = '') {
  $body = '<mutation xmlns="http://www.w3.org/1999/xhtml" component_type="WebViewer" property_name="WebViewString" instance_name="WebViewer1" is_generic="false" set_or_get="set"></mutation>'
  $body += (Field 'COMPONENT_SELECTOR' 'WebViewer1') + (Field 'PROP' 'WebViewString') + (Value 'VALUE' $value)
  if ($next) { $body += Next $next }
  return Block 'component_set_get' $body
}
function SetComponent([string]$instance, [string]$type, [string]$property, [string]$value, [string]$next = '') {
  $body = "<mutation xmlns=`"http://www.w3.org/1999/xhtml`" component_type=`"$type`" property_name=`"$property`" instance_name=`"$instance`" is_generic=`"false`" set_or_get=`"set`"></mutation>"
  $body += (Field 'COMPONENT_SELECTOR' $instance) + (Field 'PROP' $property) + (Value 'VALUE' $value)
  if ($next) { $body += Next $next }
  return Block 'component_set_get' $body
}
function ClockNow() {
  return Block 'component_method' ('<mutation xmlns="http://www.w3.org/1999/xhtml" component_type="Clock" method_name="Now" is_generic="false" instance_name="CfgClk"></mutation>' + (Field 'COMPONENT_SELECTOR' 'CfgClk'))
}
function CallProcedure([string]$name) {
  return Block 'procedures_callnoreturn' ("<mutation xmlns=`"http://www.w3.org/1999/xhtml`" name=`"$name`"></mutation>" + (Field 'PROCNAME' $name))
}
function InvalidateFix() {
  return SetVar 'global LocAcquired' (Bool $false) (SetComponent 'LocMark' 'Marker' 'Visible' (Bool $false) (CallProcedure 'ClearPlanes'))
}
function ParseBlock([xml]$doc, [string]$body) {
  [xml]$fragment = "<xml xmlns=`"https://developers.google.com/blockly/xml`">$body</xml>"
  return $doc.ImportNode($fragment.DocumentElement.FirstChild, $true)
}
function ById([xml]$doc, [string]$id) {
  $node = $doc.SelectSingleNode("//*[@id='$id']")
  if (-not $node) { throw "Required base block not found: $id" }
  return $node
}
function PutEntry($archive, [string]$name, [byte[]]$bytes) {
  $existing = $archive.GetEntry($name)
  if ($existing) { $existing.Delete() }
  $entry = $archive.CreateEntry($name)
  $stream = $entry.Open()
  try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
}

$archive = [IO.Compression.ZipFile]::OpenRead($inputPath)
try {
  $entries = @($archive.Entries | Where-Object { $_.FullName.EndsWith('/Screen1.bky') })
  if ($entries.Count -ne 1) { throw 'Expected exactly one Screen1.bky in the input AIA.' }
  $blockPath = $entries[0].FullName
  $reader = [IO.StreamReader]::new($entries[0].Open())
  try { [xml]$doc = $reader.ReadToEnd() } finally { $reader.Dispose() }
} finally { $archive.Dispose() }

foreach ($global in @(
  @('MBLiveActive', (Bool $false)),
  @('MBLiveBuffer', (Text '')),
  @('MBLiveCount', (Number 0)),
  @('MBLastFix', (Text ''))
)) {
  $body = (Field 'NAME' $global[0]) + (Value 'VALUE' $global[1])
  [void]$doc.DocumentElement.AppendChild((ParseBlock $doc (Block 'global_declaration' $body)))
}

$connected = Block 'component_set_get' ('<mutation xmlns="http://www.w3.org/1999/xhtml" component_type="BluetoothLE" property_name="IsDeviceConnected" instance_name="BLE" is_generic="false" set_or_get="get"></mutation>' + (Field 'COMPONENT_SELECTOR' 'BLE') + (Field 'PROP' 'IsDeviceConnected'))
$onConnected = SetVar 'global MBReadActive' (Bool $false) (SetVar 'global MBLiveBuffer' (Text '') (SetVar 'global MBLiveCount' (Number 0) (SetVar 'global MBLiveActive' (Bool $true) (WebValue (Text 'live:connected')))))
$onDisconnected = SetVar 'global MBLiveActive' (Bool $false) (WebValue (Text 'live:disconnected'))
$start = IfBlock $connected $onConnected $onDisconnected
$stop = SetVar 'global MBLiveActive' (Bool $false)
$bridge = ById $doc 'mb-bridge-if'
$parent = $bridge.ParentNode
$existing = $bridge.OuterXml
$wrapper = IfBlock (Equal (EventValue) (Text 'bridge:live')) $start (IfBlock (Equal (EventValue) (Text 'bridge:live-stop')) $stop $existing)
[void]$parent.ReplaceChild((ParseBlock $doc $wrapper), $bridge)

$buffer = GetVar 'global MBLiveBuffer'
$size = Length $buffer
$condition = Block 'math_compare' ((Field 'OP' 'GT') + (Value 'A' $size) + (Value 'B' (Number 16384)))
$startIndex = Math2 'math_add' (Math2 'math_subtract' (Length (GetVar 'global MBLiveBuffer')) (Number 8192)) (Number 1)
$segment = Block 'text_segment' ((Value 'TEXT' (GetVar 'global MBLiveBuffer')) + (Value 'START' $startIndex) + (Value 'LENGTH' (Number 8192)))
$trim = SetVar 'global MBLiveBuffer' $segment
$publish = WebValue (Join @((Text 'live|'), (GetVar 'global MBLiveCount'), (Text '|'), (GetVar 'global MBLiveBuffer')))
$check = IfBlock $condition $trim '' $publish
$count = SetVar 'global MBLiveCount' (Math2 'math_add' (GetVar 'global MBLiveCount') (Length (GetVar 'item'))) $check
$append = SetVar 'global MBLiveBuffer' (Join @((GetVar 'global MBLiveBuffer'), (GetVar 'item'))) $count
$receiver = ById $doc 'pqrh|V[h6QPyS*Ovfp+~'
$parent = $receiver.ParentNode
$live = IfBlock (GetVar 'global MBLiveActive') $append '' $receiver.OuterXml
[void]$parent.ReplaceChild((ParseBlock $doc $live), $receiver)

$disconnect = $doc.SelectSingleNode("//*[local-name()='mutation' and @instance_name='BLE' and @event_name='Disconnected']/..")
if (-not $disconnect) { throw 'BLE disconnected handler not found.' }
$statement = $disconnect.SelectSingleNode("./*[local-name()='statement' and @name='DO']")
$old = $statement.FirstChild
$notice = IfBlock (GetVar 'global MBLiveActive') (SetVar 'global MBLiveActive' (Bool $false) (WebValue (Text 'live:disconnected'))) '' $old.OuterXml
[void]$statement.ReplaceChild((ParseBlock $doc $notice), $old)

$rmc = $doc.SelectSingleNode("//*[local-name()='block' and @type='procedures_defnoreturn' and ./*[local-name()='field' and @name='NAME' and text()='ProcessRMC']]")
if (-not $rmc) { throw 'ProcessRMC procedure not found.' }
$stack = $rmc.SelectSingleNode("./*[local-name()='statement' and @name='STACK']")
$old = $stack.FirstChild
$validBody = $old.SelectSingleNode("./*[local-name()='statement' and @name='DO0']/*[local-name()='block']")
if (-not $validBody) { throw 'ProcessRMC position body not found.' }
$valid = SetVar 'global MBLastFix' (ClockNow) (SetComponent 'PlaneStatClock' 'Clock' 'TimerEnabled' (Bool $true) $validBody.OuterXml)
$gate = IfBlock (Equal (GetVar 'positionStatus') (Text 'A')) $valid (InvalidateFix)
[void]$stack.ReplaceChild((ParseBlock $doc $gate), $old)

# RMC has no altitude; retain the latest valid GGA altitude instead.
$altitude = ById $doc 'gQ0mue1RJg4QU[;:AvzO'
$parent = $altitude.ParentNode
$next = $altitude.SelectSingleNode("./*[local-name()='next']/*[local-name()='block']")
if (-not $next) { throw 'RMC altitude successor not found.' }
[void]$parent.ReplaceChild($next, $altitude)
foreach ($id in @('b*+Nv2Y46L,i*?%z%w#H', 'W6T@o5HF2GO(5!IrX(bh')) {
  $node = ById $doc $id
  $valueNode = $node.SelectSingleNode("./*[local-name()='value' and @name='VALUE']")
  [void]$valueNode.ReplaceChild((ParseBlock $doc (Bool $true)), $valueNode.FirstChild)
}

# App Inventor's cosine block already takes degrees.
$radians = ById $doc 'aP_)4rB_NcKAw]p-M`p$'
$parent = $radians.ParentNode
$latitude = $radians.SelectSingleNode("./*[local-name()='value' and @name='NUM']/*[local-name()='block']")
if (-not $latitude) { throw 'Longitude latitude input not found.' }
[void]$parent.ReplaceChild($latitude, $radians)

$speedConversion = ById $doc 'idza)d^}?WTp1O79cAg9'
$speedConversion.SelectSingleNode("./*[local-name()='field' and @name='NUM']").InnerText = '3.6'
$description = ById $doc '8HqD^ny0!{#*Z9opDG@='
$description.SelectSingleNode("./*[local-name()='value' and @name='ADD2']/*[local-name()='block']/*[local-name()='field']").InnerText = 'm/s Relative alt: '
$altitudeValue = $description.SelectSingleNode("./*[local-name()='value' and @name='ADD3']")
$relativeAltitude = $altitudeValue.SelectSingleNode(".//*[local-name()='block' and @id='Ul-`$YgcI}^WrTj2#(EAc']")
if (-not $relativeAltitude) { throw 'Traffic relative altitude block not found.' }
[void]$altitudeValue.ReplaceChild($relativeAltitude, $altitudeValue.FirstChild)

$trafficEvent = $doc.SelectSingleNode("//*[local-name()='mutation' and @instance_name='SoftRF1' and @event_name='PFLAA']/..")
if (-not $trafficEvent) { throw 'Traffic event not found.' }
$statement = $trafficEvent.SelectSingleNode("./*[local-name()='statement' and @name='DO']")
$old = $statement.FirstChild
[void]$statement.ReplaceChild((ParseBlock $doc (IfBlock (GetVar 'global LocAcquired') $old.OuterXml)), $old)

$timer = $doc.SelectSingleNode("//*[local-name()='mutation' and @instance_name='PlaneStatClock' and @event_name='Timer']/..")
if (-not $timer) { throw 'Traffic timer not found.' }
$statement = $timer.SelectSingleNode("./*[local-name()='statement' and @name='DO']")
$old = $statement.FirstChild
$duration = Block 'component_method' ('<mutation xmlns="http://www.w3.org/1999/xhtml" component_type="Clock" method_name="Duration" is_generic="false" instance_name="PlaneStatClock"></mutation>' + (Field 'COMPONENT_SELECTOR' 'PlaneStatClock') + (Value 'ARG0' (GetVar 'global MBLastFix')) + (Value 'ARG1' (ClockNow)))
$stale = Block 'math_compare' ((Field 'OP' 'GT') + (Value 'A' $duration) + (Value 'B' (Number 10000)))
$expire = IfBlock (GetVar 'global LocAcquired') (IfBlock $stale (InvalidateFix)) '' $old.OuterXml
[void]$statement.ReplaceChild((ParseBlock $doc $expire), $old)
$trafficExpiry = ById $doc '|6JgU$T=x%h|S_r{4!Iw'
$trafficExpiry.SelectSingleNode("./*[local-name()='field' and @name='NUM']").InnerText = '30000'

$assets = Join-Path (Split-Path $PSScriptRoot -Parent) 'appinventor-source\assets'
$assetNames = @('mb-live-nmea.html','mb-live-nmea.js','mb-radio-settings.html','mb-info.html','mb-ble.js','mb-settings.js','mb-io-settings.html','mb-display-settings.html')
$runtimeJar = (Resolve-Path -LiteralPath (Join-Path $ExtensionDirectory 'AndroidRuntime.jar')).Path
$dexJar = (Resolve-Path -LiteralPath (Join-Path $ExtensionDirectory 'classes.jar')).Path
Copy-Item -LiteralPath $inputPath -Destination $outputPath
$archive = [IO.Compression.ZipFile]::Open($outputPath, [IO.Compression.ZipArchiveMode]::Update)
try {
  PutEntry $archive $blockPath ([Text.Encoding]::UTF8.GetBytes($doc.OuterXml))
  foreach ($name in $assetNames) { PutEntry $archive "assets/$name" ([IO.File]::ReadAllBytes((Join-Path $assets $name))) }
  PutEntry $archive 'assets/external_comps/softrf.softrf/files/AndroidRuntime.jar' ([IO.File]::ReadAllBytes($runtimeJar))
  PutEntry $archive 'assets/external_comps/softrf.softrf/classes.jar' ([IO.File]::ReadAllBytes($dexJar))
} finally { $archive.Dispose() }
Write-Output "Created $outputPath"

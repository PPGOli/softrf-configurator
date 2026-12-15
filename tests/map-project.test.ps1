param([Parameter(Mandatory=$true)][string]$Aia)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Aia))
try {
  $entry = @($archive.Entries | Where-Object { $_.FullName.EndsWith('/Screen1.bky') })
  if ($entry.Count -ne 1) { throw 'Expected one Blockly file.' }
  $reader = [IO.StreamReader]::new($entry[0].Open())
  try { [xml]$doc = $reader.ReadToEnd() } finally { $reader.Dispose() }
  $ids = @{}
  foreach ($block in $doc.SelectNodes("//*[local-name()='block']")) {
    $id = $block.GetAttribute('id')
    if ($ids.ContainsKey($id)) { throw "Duplicate block ID: $id" }
    $ids[$id] = $block
  }
  foreach ($id in @('b*+Nv2Y46L,i*?%z%w#H', 'W6T@o5HF2GO(5!IrX(bh')) {
    $value = $ids[$id].SelectSingleNode("./*[local-name()='value']/*[local-name()='block']/*[local-name()='field']")
    if ($value.InnerText -ne 'TRUE') { throw 'Map fix or marker is not enabled.' }
  }
  if ($ids.ContainsKey('aP_)4rB_NcKAw]p-M`p$')) { throw 'Longitude cosine input must be in degrees.' }
  if ($ids.ContainsKey('gQ0mue1RJg4QU[;:AvzO')) { throw 'RMC must not overwrite altitude with latitude.' }
  if ($ids['idza)d^}?WTp1O79cAg9'].InnerText -ne '3.6') { throw 'PFLAA speed conversion is incorrect.' }
  if ($ids['|6JgU$T=x%h|S_r{4!Iw'].InnerText -ne '30000') { throw 'Traffic expiry is incorrect.' }
  $traffic = $doc.SelectSingleNode("//*[local-name()='mutation' and @instance_name='SoftRF1' and @event_name='PFLAA']/..")
  $gate = $traffic.SelectSingleNode("./*[local-name()='statement']/*[local-name()='block' and @type='controls_if']/*[local-name()='value' and @name='IF0']//*[local-name()='field' and @name='VAR']")
  if ($gate.InnerText -ne 'global LocAcquired') { throw 'Traffic must require a valid position.' }
  foreach ($name in @('assets/external_comps/softrf.softrf/classes.jar', 'assets/external_comps/softrf.softrf/files/AndroidRuntime.jar')) {
    if (-not $archive.GetEntry($name)) { throw "Missing $name" }
  }
  Write-Output 'Map project structure tests passed.'
} finally { $archive.Dispose() }

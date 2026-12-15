param(
  [Parameter(Mandatory=$true)][string]$JavaHome,
  [Parameter(Mandatory=$true)][string]$R8Jar,
  [Parameter(Mandatory=$true)][string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$output = [IO.Path]::GetFullPath($OutputDirectory)
if (Test-Path -LiteralPath $output) { throw 'Output directory already exists.' }
New-Item -ItemType Directory -Path $output | Out-Null
$classes = Join-Path $output 'classes'
New-Item -ItemType Directory -Path $classes | Out-Null
$javac = Join-Path $JavaHome 'bin\javac.exe'
$java = Join-Path $JavaHome 'bin\java.exe'
$jar = Join-Path $JavaHome 'bin\jar.exe'
$sources = @(Get-ChildItem (Join-Path $root 'tests\java-stubs') -Recurse -Filter '*.java' | ForEach-Object { $_.FullName })
$sources += Join-Path $root 'extentions\softrf\src\softrf\softrf\SoftRF.java'
$sources += Join-Path $root 'tests\SoftRFNmeaTest.java'
& $javac --release 8 -d $classes $sources
if ($LASTEXITCODE -ne 0) { throw 'Extension compilation failed.' }
& $java -cp $classes SoftRFNmeaTest
if ($LASTEXITCODE -ne 0) { throw 'Extension parser tests failed.' }
$classFile = Join-Path $classes 'softrf\softrf\SoftRF.class'
& $jar cf (Join-Path $output 'AndroidRuntime.jar') -C $classes 'softrf/softrf/SoftRF.class'
if ($LASTEXITCODE -ne 0) { throw 'Extension runtime JAR creation failed.' }
& $java -cp $R8Jar com.android.tools.r8.D8 --classpath $classes --output (Join-Path $output 'classes.jar') $classFile
if ($LASTEXITCODE -ne 0) { throw 'Extension DEX compilation failed.' }
Write-Output "Extension binaries written to $output"

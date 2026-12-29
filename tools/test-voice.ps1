[CmdletBinding()]
param([Parameter(ValueFromRemainingArguments=$true)][string[]]$Lines)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
New-Item -ItemType Directory -Force -Path .build | Out-Null
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /utf8output /optimize+ /platform:x64 /codepage:65001 /target:exe /out:.build\AudioCheck.exe /reference:app\native\sherpa-onnx.dll src\Paths.cs src\Speech.cs tests\AudioCheck.cs
if ($LASTEXITCODE -ne 0) { throw 'Voice test compilation failed' }
& .\.build\AudioCheck.exe @Lines
if ($LASTEXITCODE -ne 0) { throw "Voice test failed ($LASTEXITCODE)" }


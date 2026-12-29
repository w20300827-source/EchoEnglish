[CmdletBinding()]
param([Parameter(ValueFromRemainingArguments=$true)][string[]]$Lines)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
New-Item -ItemType Directory -Force -Path .build | Out-Null
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /utf8output /optimize+ /platform:x64 /codepage:65001 /target:exe /out:.build\ChatCheck.exe /reference:System.Web.Extensions.dll src\Paths.cs src\LocalModel.cs src\Coach.cs src\Conversation.cs src\Lessons.cs src\Details.cs tests\ChatCheck.cs
if ($LASTEXITCODE -ne 0) { throw 'Chat test compilation failed' }
& .\.build\ChatCheck.exe @Lines
if ($LASTEXITCODE -ne 0) { throw 'Chat tests failed' }


$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
New-Item -ItemType Directory -Force -Path .build | Out-Null
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /utf8output /optimize+ /platform:x64 /codepage:65001 /target:exe /out:.build\Checks.exe /reference:System.Web.Extensions.dll src\Paths.cs src\LocalModel.cs src\Coach.cs src\Conversation.cs src\Lessons.cs src\Details.cs tests\Checks.cs
if ($LASTEXITCODE -ne 0) { throw 'Rule check compilation failed' }
& .\.build\Checks.exe
if ($LASTEXITCODE -ne 0) { throw 'Rule checks failed' }


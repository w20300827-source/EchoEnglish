[CmdletBinding()]
param([switch]$Preview)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (!(Test-Path $csc)) { throw '.NET Framework 4.8 x64 is required' }
$out = 'Echo' + [char]0x82F1 + [char]0x8BED + '.exe'
$flags = @('/nologo','/optimize+','/utf8output','/platform:x64','/codepage:65001','/target:winexe','/win32icon:src\Echo.ico',
    '/reference:System.Web.Extensions.dll','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',
    '/reference:app\native\sherpa-onnx.dll','/reference:app\native\Microsoft.Web.WebView2.Core.dll','/reference:app\native\Microsoft.Web.WebView2.WinForms.dll')
$sources = @('src\*.cs')
if ($Preview) {
    New-Item -ItemType Directory -Force -Path .build | Out-Null
    $flags += '/define:PREVIEW'
    $sources += 'tests\Preview.cs'
    $out = '.build\Preview.exe'
}
& $csc @flags "/out:$out" @sources
if ($LASTEXITCODE -ne 0) { throw 'Compilation failed' }
Get-Item -LiteralPath $out | Format-Table Name,Length,LastWriteTime


# Reproducible dependency setup for 64-bit Windows. No system installation.
[CmdletBinding()]
param([switch]$Offline)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$directories = @('.build/cache', '.build/llama', 'app/models', 'app/licenses', 'app/engine', 'app/native')
foreach ($dir in $directories) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
function Get-EchoAsset([string]$Url, [string]$OutputFile, [string]$Digest) {
    if (!(Test-Path -LiteralPath $OutputFile)) {
        if ($Offline) { throw "Offline, missing $OutputFile" }
        $dest = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) "$OutputFile.part"))
        & curl.exe -fLsS --retry 4 --connect-timeout 25 --speed-limit 2048 --speed-time 90 -C - --output $dest $Url
        if ($LASTEXITCODE -ne 0) {throw "Download failed: $OutputFile"}
        if ((Get-FileHash -Algorithm SHA256 -LiteralPath $dest).Hash -ne $Digest) { throw "Unexpected SHA256: $OutputFile" }
        Rename-Item -LiteralPath $dest -NewName (Split-Path $OutputFile -Leaf)
    } elseif ((Get-FileHash -Algorithm SHA256 -LiteralPath $OutputFile).Hash -ne $Digest) {
        throw "Unexpected SHA256: $OutputFile"
    }
    Write-Output "Verified $OutputFile"
}
function Expand-EchoPackage([string]$Archive, [string]$Directory) {
    & tar.exe -xf $Archive -C $Directory
    if ($LASTEXITCODE -ne 0) {throw "Cannot unpack $Archive"}
}
$packages = @(
    @('org.k2fsa.sherpa.onnx','1.13.8','F89F28FC6FBBC894A46C2C73B040780EC6EA7A21400D9D219DCE4D2333981D57'),
    @('org.k2fsa.sherpa.onnx.runtime.win-x64','1.13.8','2257C06893D1D90792EA3157606DE33A51122D935B6913BED5442D2FFB9E9BD7'),
    @('microsoft.web.webview2','1.0.4402.50','CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B')
)
foreach ($package in $packages) {
    $id, $v, $hash = $package
    $name = "$id.$v.nupkg"
    Get-EchoAsset "https://api.nuget.org/v3-flatcontainer/$id/$v/$name" ".build/cache/$name" $hash
    Expand-EchoPackage ".build/cache/$name" '.build'
}
Copy-Item .build/lib/net45/sherpa-onnx.dll, .build/lib/net462/Microsoft.Web.WebView2.Core.dll, .build/lib/net462/Microsoft.Web.WebView2.WinForms.dll, .build/runtimes/win-x64/native/*.dll -Destination app/native -Force
Copy-Item .build/LICENSE.txt app/licenses/WebView2-LICENSE.txt -Force
Copy-Item .build/NOTICE.txt app/licenses/WebView2-NOTICE.txt -Force
$llamaName = 'llama-b13728-bin-win-cpu-x64.zip'
Get-EchoAsset "https://github.com/ggml-org/llama.cpp/releases/download/b13728/$llamaName" ".build/cache/$llamaName" '3e924e1cdf2bbcd260e8e3083f9f16cffe32e405c8a1c4cbbb6e6231cf2df139'
Expand-EchoPackage ".build/cache/$llamaName" '.build/llama'
Copy-Item .build/llama/ggml*.dll,.build/llama/libomp.dll,.build/llama/llama-server.exe,.build/llama/llama-server-impl.dll,.build/llama/llama.dll,.build/llama/mtmd.dll,.build/llama/llama-common.dll -Destination app/engine -Force
Copy-Item .build/llama/LICENSE-LLVM-OpenMP app/licenses/LLVM-OpenMP.txt -Force
$voices = @(
    @('asr-models','sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25','393f8a14e2f5fb96746aaab342997a40641001fbd5bf9592a080a8329178ee96'),
    @('tts-models','kokoro-multi-lang-v1_0','554078e536e7f426be00f3bda601307dbc26b3baa3607af962abe61fe167c25c'),
    @('tts-models','vits-piper-zh_CN-xiao_ya-medium','9396a3dffbb95b037acaa18094500f58d0db9a7c4f2689554e2539717cf0db65'),
    @('tts-models','vits-piper-en_US-ljspeech-medium','3dfb4b759d8be032a4903a9538d128b0fda2a06ab1de6cbc2d93a97e2dd83dba'),
    @('tts-models','vits-piper-en_US-lessac-medium','9e3febfacf0abf4270172d2958bcec246032b7e88efc2720840cc80c93de334e')
)
foreach ($voice in $voices) {
    $tag,$name,$hash = $voice
    $filename = ".build/cache/$name.tar.bz2"
    Get-EchoAsset "https://github.com/k2-fsa/sherpa-onnx/releases/download/$tag/$name.tar.bz2" $filename $hash
    if ($name -eq 'kokoro-multi-lang-v1_0') {
        & tar.exe -xf $filename -C 'app/models' "$name/model.onnx" "$name/tokens.txt" "$name/lexicon-us-en.txt" "$name/espeak-ng-data" "$name/LICENSE" "$name/README.md"
        if ($LASTEXITCODE -ne 0) {throw "Cannot unpack $filename"}
        & tar.exe -xf $filename -C '.build' "$name/voices.bin"
        if ($LASTEXITCODE -ne 0 -or (Get-FileHash ".build/$name/voices.bin").Hash -ne '1C5A5B983D3D50D8586D437A51F3FAA2DA7919CE76A013C081E65671A3447C29') {
            throw 'Unexpected Kokoro voice table'
        }
        $csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
        & $csc /nologo /optimize+ /platform:x64 /target:exe /out:.build\MixVoices.exe tools\MixVoices.cs
        if ($LASTEXITCODE -ne 0) {throw 'Cannot build voice mixer'}
        & .\.build\MixVoices.exe ".build/$name/voices.bin" "app/models/$name/voices.bin"
        if ($LASTEXITCODE -ne 0) {throw 'Cannot prepare local voices'}
        continue
    }
    & tar.exe -xf $filename -C 'app/models' --exclude '*/test_wavs/*'
    if ($LASTEXITCODE -ne 0) {throw "Cannot unpack $filename"}
}
$modelName = 'Qwen3.5-4B-Q4_K_M.gguf'
Get-EchoAsset "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/$modelName" "app/models/$modelName" '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4'


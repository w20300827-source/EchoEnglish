[CmdletBinding()]
param([switch] $Offline)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
New-Item -ItemType Directory -Path .build/mobile/get -Force | Out-Null
Set-Location .build/mobile
function Get-EchoPackage([string]$Name,[string]$Url,[string]$Hash,[string]$Target=''){
    $archive="get/$Name"
    if (!(Test-Path -LiteralPath $archive)){
        if ($Offline){ throw "Missing $archive" }
        & curl.exe -fsSL --retry 5 --connect-timeout 30 --speed-limit 2048 --speed-time 90 -C - -o "$archive.part" "$Url"
        if ($LASTEXITCODE -ne 0){ throw "Retrieval failed for $Name" }
        $test="$archive.part"
    }else{ $test=$archive }
    $type=if($Hash.Length -eq 40){'SHA1'}else{'SHA256'}
    $actual=(Get-FileHash -LiteralPath $test -Algorithm $type).Hash
    if($actual -ne $Hash){ throw "Unexpected digest for $Name ($actual)" }
    if($test -ne $archive){ Rename-Item -LiteralPath $test -NewName $Name }
    Write-Output "Verified $Name"
    if($Target -ne '' -and !(Test-Path "$Target/.done")) {
        New-Item -ItemType Directory -Force -Path $Target | Out-Null
        & tar.exe -xf $archive -C $Target
        if($LASTEXITCODE -ne 0){ throw "Cannot unpack $Name" }
        Set-Content -LiteralPath "$Target/.done" -Value $actual
    }
}
$google='https://dl.google.com/android/repository/'
Get-EchoPackage 'build-tools.zip' ($google+'build-tools_r36_windows.zip') 'f16ccffd34de8790dede813a6c7d8e2c11a27b50' 'build-tools'
Get-EchoPackage 'sdk.zip' ($google+'platform-36_r02.zip') '2c1a80dd4d9f7d0e6dd336ec603d9b5c55a6f576' 'sdk'
Get-EchoPackage 'cmake.zip' ($google+'cmake-3.31.6-windows.zip') '1efbef168291afc5d6ae449b1a016f8bf034b0fc' 'cmake'
Get-EchoPackage 'platform-tools.zip' ($google+'platform-tools_r37.0.4-win.zip') '1f41bf0a29e264e62226a9800c7e5b7c0f2b39e8' 'platform-tools'
Get-EchoPackage 'sherpa.tar.bz2' 'https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-v1.13.8-android.tar.bz2' '2ff63469a71cb6009aa2e3ed5f4a670f8abdcbe4bb9ffd23776afc792a6b4f44' 'sherpa'
Get-EchoPackage 'jdk.zip' 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jdk_x64_windows_hotspot_21.0.13.1_2.zip' 'bbebea1469996b276683c9299c227b294f85c847039c82633218186a4ad4fbf2' 'jdk'
Get-EchoPackage 'ndk.zip' ($google+'android-ndk-r30-windows.zip') '9bf167a1985fa7d4a036186b78f702eab9179408' 'ndk'
Get-EchoPackage 'c-api.h' 'https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/v1.13.8/sherpa-onnx/c-api/c-api.h' '2a1b95084be8fd1deb3228fcad2fd3f7f0258b64582f7402281ec174c7b7f4ce'
Get-EchoPackage 'llama-b13728.tar.gz' 'https://codeload.github.com/ggml-org/llama.cpp/tar.gz/refs/tags/b13728' '542d73dbb3bf243fc040eb16563eb83f68384dc8818bc1e5d73e46c93804e07e'
if(!(Test-Path llama/include/llama.h)){
    [void](New-Item -ItemType Directory -Force -Path llama)
    & tar.exe -xf get/llama-b13728.tar.gz -C llama --strip-components 1
    if($LASTEXITCODE -ne 0){throw 'Cannot unpack llama.cpp'}
}
$ear='sherpa-onnx-x-asr-zipformer-transducer-zh-en-punct-int8-2026-06-03'
Get-EchoPackage "$ear.tar.bz2" "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$ear.tar.bz2" '5d02c36d7b44e886b7c8f0d8e051f8713acab96c264bb6ef9e718be39a6a2224'
if(!(Test-Path "$ear/encoder-epoch-99-avg-1.int8.onnx")){
    & tar.exe -xf "get/$ear.tar.bz2"
    if($LASTEXITCODE -ne 0){throw 'Cannot unpack ASR'}
}
$model='Qwen3.5-2B-Q4_K_M.gguf'
Get-EchoPackage $model "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/$model" 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223'


[CmdletBinding()]
param([ValidateSet('arm64-v8a','x86_64')][string]$Abi='arm64-v8a',[switch] $CoreOnly,[int] $Jobs=4)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$tools=(Resolve-Path .build/mobile).ProviderPath
$ndk="$tools/ndk/android-ndk-r30"
$cmake="$tools/cmake/bin/cmake.exe"
$bld="$tools/bin-$Abi"
& $cmake -S android/native -B $bld -G Ninja "-DCMAKE_MAKE_PROGRAM=$tools/cmake/bin/ninja.exe" "-DCMAKE_TOOLCHAIN_FILE=$ndk/build/cmake/android.toolchain.cmake" -DANDROID_PLATFORM=android-29 "-DANDROID_ABI=$Abi" -DANDROID_STL=c++_static -DCMAKE_BUILD_TYPE=Release -DCMAKE_EXPORT_COMPILE_COMMANDS=ON
if($LASTEXITCODE -ne 0){throw 'Android native configuration failed'}
$target=if($CoreOnly){'llama'}else{'echo'}
& $cmake --build $bld --target $target --parallel $Jobs
if($LASTEXITCODE -ne 0){throw "Native compilation failed for $Abi"}
if(!$CoreOnly){
    & "$ndk/toolchains/llvm/prebuilt/windows-x86_64/bin/llvm-strip.exe" --strip-unneeded "$bld/libecho.so"
    if($LASTEXITCODE -ne 0){throw "strip failed for $Abi"}
    Get-Item -LiteralPath "$bld/libecho.so" | Format-Table Name,Length
}


[CmdletBinding()]
param([string]$Clip='.build/sample-5.wav')
# Only build a separate instrumentation package. This script never connects to a device.
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$root=(Get-Location).ProviderPath
$m=(Resolve-Path '.build/mobile').ProviderPath
$out="$m\probe"
$bin="$m\jdk\jdk-21.0.13.1+2\bin"
$bt="$m\build-tools\android-16"
$androidJar="$m\sdk\android-36\android.jar"
$java="$bin\java.exe"
function Assert-EchoTool([string]$step){ if($LASTEXITCODE -ne 0){throw $step} }
if(!(Test-Path $Clip)){throw 'Generate the mixed speech fixture using test-desktop.ps1 first.'}
foreach($dir in @('classes','dex','assets')){
    [void](New-Item -ItemType Directory -Path "$out\$dir" -Force)
}
Copy-Item -LiteralPath $Clip -Destination "$out\assets\clip.wav" -Force
foreach($id in 0,1,4){
    $sample=".build/sample-$id.wav"
    if(Test-Path -LiteralPath $sample){Copy-Item -LiteralPath $sample -Destination "$out\assets" -Force}
}
Copy-Item tests/android/smoke.js -Destination "$out\assets" -Force
& "$bin\javac.exe" -encoding UTF-8 -source 8 -target 8 -Xlint:-options '-J-Duser.language=en' -bootclasspath "$androidJar;$bt\core-lambda-stubs.jar" -d "$out\classes" tests/android/Probe.java
Assert-EchoTool 'Compile probe'
& "$bin\jar.exe" --create --file "$out\probe.jar" -C "$out/classes" .
Assert-EchoTool 'Jar probe'
& $java -Xmx512m -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --release --lib $androidJar --min-api 29 --output "$out\dex" "$out\probe.jar"
Assert-EchoTool 'D8 probe'
& "$bt\aapt2.exe" link --manifest tests/android/AndroidManifest.xml -I $androidJar --min-sdk-version 29 --target-sdk-version 35 -A "$out\assets" -o "$out\raw.apk"
Assert-EchoTool 'Link probe'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive=[IO.Compression.ZipFile]::Open("$out\raw.apk",[IO.Compression.ZipArchiveMode]::Update)
try {
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,"$out\dex\classes.dex",'classes.dex')
} finally { $archive.Dispose() }
& "$bt\zipalign.exe" -f 4 "$out\raw.apk" "$out\aligned.apk"
Assert-EchoTool 'Align probe'
try{
    $env:ECHO_LOCAL_KEY=[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes("$root\.signing\local-password.dpapi"),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))
    & $java -Xmx512m -jar "$bt\lib\apksigner.jar" sign --ks "$root\.signing\Echo-local.p12" --ks-key-alias echo --ks-pass env:ECHO_LOCAL_KEY --key-pass env:ECHO_LOCAL_KEY --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false --out "$out\probe.apk" "$out\aligned.apk"
    Assert-EchoTool 'Sign probe'
} finally {$env:ECHO_LOCAL_KEY=$null}
Get-Item "$out\probe.apk" | Format-Table Name,Length


[CmdletBinding()]
param([switch]$CompileOnly,[switch]$TestUpdate)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$root=(Get-Location).ProviderPath
$m=(Resolve-Path '.build/mobile').ProviderPath
$out="$m\pack"
$assets="$out\assets"
$bin="$m\jdk\jdk-21.0.13.1+2\bin"
$bt="$m\build-tools\android-16"
$androidJar="$m\sdk\android-36\android.jar"
$aapt="$bt\aapt2.exe"
$java="$bin\java.exe"
$javac="$bin\javac.exe"
function Assert-EchoExit([string]$Step){
    if($LASTEXITCODE -ne 0){throw "$Step failed ($LASTEXITCODE)"}
}
foreach ($target in @("$out\gen","$out\host","$out\classes","$out\dex","$assets\ui","$assets\licenses")){
    [void](New-Item -ItemType Directory -Force -Path $target)
}
Copy-Item app/ui/* -Destination "$assets\ui" -Force
Copy-Item android/phone.* -Destination "$assets\ui" -Force
Copy-Item app/lessons.json -Destination $assets -Force
Copy-Item app/licenses/Apache-2.0.txt,app/licenses/eSpeakNG-GPL-3.0.txt,app/licenses/llama.cpp-MIT.txt,app/licenses/onnxruntime-MIT.txt,app/licenses/piper* -Destination "$assets\licenses" -Force
Copy-Item "$m\ndk\android-ndk-r30\NOTICE" "$assets\licenses\NDK.txt" -Force
Copy-Item app/models/vits-piper-zh_CN-xiao_ya-medium/MODEL_CARD "$assets\licenses\Mandarin.txt" -Force
if(Test-Path android/NOTICE.md){Copy-Item android/NOTICE.md "$assets\licenses\NOTICE.md" -Force}
$utf=[Text.UTF8Encoding]::new($false)
$index=Get-Content -Raw -Encoding UTF8 app/ui/index.html
$index=$index.Replace('<script defer src="icons.js">','<link rel="stylesheet" href="phone.css"><script defer src="phone.js"></script><script defer src="icons.js">')
[IO.File]::WriteAllText("$assets\ui\index.html",$index,$utf)
& $aapt compile --dir android/res -o "$out\resources.zip"
Assert-EchoExit 'Compile resources'
& $aapt link --manifest android/AndroidManifest.xml -I $androidJar --java "$out\gen" --min-sdk-version 29 --target-sdk-version 35 -A $assets -o "$out\base.apk" "$out\resources.zip"
Assert-EchoExit 'Link resources'
$code=@(Get-ChildItem android/java/*.java -File | ForEach-Object {$_.FullName})+@("$out\gen\com\echolearn\local\R.java")
& $javac -encoding UTF-8 -g:none -source 8 -target 8 -Xlint:-options '-J-Duser.language=en' -bootclasspath "$androidJar;$bt\core-lambda-stubs.jar" -d "$out\classes" @code
Assert-EchoExit 'Compile app'
& "$bin\jar.exe" --create --file "$out\app.jar" -C "$out/classes" .
Assert-EchoExit 'Bundle classes'
& $java -Xmx1024m -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --release --lib $androidJar --min-api 29 --output "$out\dex" "$out\app.jar"
Assert-EchoExit 'D8'
if($CompileOnly){return}
& $javac -encoding UTF-8 -d "$out\host" tools/PackApk.java
Assert-EchoExit 'Compile assembler'
$flavor=if($TestUpdate){'test-update'}else{'production'}
& $java -Xmx512m -cp "$out\host" PackApk $flavor
Assert-EchoExit 'Assemble APK'
if ((Get-Item "$out\raw.apk").Length -gt 2120000000){throw 'Unexpected archive size'}
& "$bt\zipalign.exe" -f -P 16 4 "$out\raw.apk" "$out\aligned.apk"
Assert-EchoExit 'Align APK'
$keyDir="$root\.signing"
$p12="$keyDir\Echo-local.p12"
$secret="$keyDir\local-password.dpapi"
[void](New-Item -ItemType Directory -Path $keyDir -Force)
try {
    if(!(Test-Path -LiteralPath $secret)){
        if(Test-Path -LiteralPath $p12){throw 'Cannot find the original signing key password'}
        $random=[byte[]]::new(32)
        [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($random)
        $sealed=[Security.Cryptography.ProtectedData]::Protect($random,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
        [IO.File]::WriteAllBytes($secret,$sealed)
    }
    $raw=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($secret),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    $env:ECHO_LOCAL_KEY=[Convert]::ToBase64String($raw)
    if(!(Test-Path -LiteralPath $p12)){
        & "$bin\keytool.exe" -genkeypair -keystore $p12 -storetype PKCS12 -storepass:env ECHO_LOCAL_KEY -keypass:env ECHO_LOCAL_KEY -alias echo -keyalg RSA -keysize 3072 -validity 12000 -dname 'CN=Echo English Local'
        Assert-EchoExit 'Create signing key'
    }
    $dest=if($TestUpdate){"$out\test-update.apk"}else{"$out\EchoEnglish.apk"}
    & $java -Xmx1024m -jar "$bt\lib\apksigner.jar" sign --ks $p12 --ks-key-alias echo --ks-pass env:ECHO_LOCAL_KEY --key-pass env:ECHO_LOCAL_KEY --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false --out $dest "$out\aligned.apk"
    Assert-EchoExit 'Sign APK'
}finally{
    $env:ECHO_LOCAL_KEY=$null
}
& $java -Xmx1024m -jar "$bt\lib\apksigner.jar" verify --verbose --print-certs $dest
Assert-EchoExit 'Verify APK'
& "$bt\zipalign.exe" -c -P 16 4 $dest
Assert-EchoExit 'Verify alignment'
& $aapt dump permissions $dest
Assert-EchoExit 'Verify permissions'
Get-Item $dest | Format-Table Name,Length


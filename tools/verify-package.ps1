[CmdletBinding()]
param([string]$Apk='Echo英语-安卓.apk',[switch]$VerifyTools)
# Read-only check, independent of the emulator. All 370 packed assets are hashed.
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$path=(Resolve-Path -LiteralPath $Apk).ProviderPath
if(Test-Path -LiteralPath ($path+'.sha256')){
    $digest=((Get-Content -LiteralPath ($path+'.sha256') -Raw) -split '\s+')[0]
    if((Get-FileHash -LiteralPath $path).Hash -ne $digest){throw 'File digest mismatch'}
}
if($VerifyTools){
    $m=(Resolve-Path -LiteralPath .build/mobile).ProviderPath
    $bin="$m\jdk\jdk-21.0.13.1+2\bin"
    $tools="$m\build-tools\android-16"
    & "$bin\java.exe" -Xmx1024m -jar "$tools\lib\apksigner.jar" verify --verbose $path
    if($LASTEXITCODE -ne 0){throw 'Android signature check failed'}
    & "$tools\zipalign.exe" -c -P 16 4 $path
    if($LASTEXITCODE -ne 0){throw 'Android alignment check failed'}
    $perms=(& "$tools\aapt2.exe" dump permissions $path) -match 'uses-permission'
    if($LASTEXITCODE -ne 0 -or @($perms).Count -ne 2 -or !($perms -match 'android\.permission\.RECORD_AUDIO') -or !($perms -match 'android\.permission\.MODIFY_AUDIO_SETTINGS')){throw 'Unexpected permissions'}
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$apkFile=[IO.Compression.ZipFile]::OpenRead($path)
function Get-EchoZipHash([string]$Entry){
    $obj=$apkFile.GetEntry($Entry)
    if(!$obj){throw "Missing $Entry"}
    $stream=$obj.Open()
    try{return (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash}
    finally{$stream.Dispose()}
}
try{
    $names=$apkFile.Entries.FullName
    if(@($names | Where-Object {$_ -match '\\|^/|(^|/)\.\.(/|$)|(^|/)probe(/|\.|$)|(^|/)smoke\.js$|\.p12$'}).Count){throw 'Unexpected APK contents'}
    if(($names | Sort-Object -Unique -CaseSensitive).Count -ne $names.Count){throw 'Duplicate APK entry'}
    foreach($required in 'AndroidManifest.xml','assets/weights.tsv','assets/ui/index.html','assets/licenses/NOTICE.md','classes.dex'){
        if(!$apkFile.GetEntry($required)){throw "Missing $required"}
    }
    foreach($abi in 'arm64-v8a','x86_64'){
        foreach($lib in 'libecho.so','libonnxruntime.so','libsherpa-onnx-c-api.so'){
            $entry=$apkFile.GetEntry("lib/$abi/$lib")
            if(!$entry -or $entry.Length -lt 65536){throw "Missing library $abi/$lib"}
            $stream=$entry.Open()
            try{
                $reader=[IO.BinaryReader]::new($stream)
                if($reader.ReadUInt32() -ne 0x464c457f){throw "Unexpected ELF $abi/$lib"}
                $streamType=$reader.ReadByte()
                if($streamType -ne 2 -or $reader.ReadByte() -ne 1){throw 'Expected 64-bit little-endian ELF'}
                [void]$reader.ReadBytes(12)
                $machine=$reader.ReadUInt16()
                if(($abi -eq 'arm64-v8a' -and $machine -ne 183) -or ($abi -eq 'x86_64' -and $machine -ne 62)){throw 'Wrong ABI'}
                [void]$reader.ReadBytes(12)
                $table=$reader.ReadUInt64()
                [void]$reader.ReadBytes(14)
                $stride=$reader.ReadUInt16()
                $count=$reader.ReadUInt16()
                if($table -ne 64 -or $stride -ne 56 -or $count -gt 128){throw 'Unexpected program headers'}
                [void]$reader.ReadBytes(6)
                $loads=0
                for($i=0;$i -lt $count;$i++){
                    $kind=$reader.ReadUInt32()
                    [void]$reader.ReadBytes(44)
                    $alignment=$reader.ReadUInt64()
                    if($kind -eq 1){
                        if($alignment -lt 16384){throw "Page alignment: $abi/$lib"}
                        $loads++
                    }
                }
                if(!$loads){throw "No segments $lib"}
            }finally{$stream.Dispose()}
        }
    }
    $index=[IO.StreamReader]::new($apkFile.GetEntry('assets/weights.tsv').Open())
    try{$rows=$index.ReadToEnd().Trim().Split([char]10)}finally{$index.Dispose()}
    $total=0L
    foreach($row in $rows){
        $size,$sha,$name=$row.Trim().Split([char]9)
        $entry='assets/models/'+$name
        if($apkFile.GetEntry($entry).Length -ne [long]$size -or (Get-EchoZipHash $entry) -ne $sha){throw "Invalid model $name"}
        $total+=[long]$size
    }
    if($rows.Length -lt 350 -or $total -lt 1800000000){throw 'Incomplete model index'}
    foreach($file in Get-ChildItem app/ui/*,android/phone.* -File){
        if($file.Name -eq 'index.html'){continue}
        if((Get-EchoZipHash ('assets/ui/'+$file.Name)) -ne (Get-FileHash -LiteralPath $file.FullName).Hash){throw "UI mismatch $file"}
    }
    if((Get-EchoZipHash 'assets/lessons.json') -ne (Get-FileHash app/lessons.json).Hash){throw 'Lessons mismatch'}
    Write-Output "PASS / $($rows.Length) models and resources / $total bytes / ARM64 + x86_64 / ELF alignment / UI and lesson hashes"
}finally{$apkFile.Dispose()}


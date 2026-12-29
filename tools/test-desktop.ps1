param([switch] $ReuseFixture,[ValidateSet('suite','chat')][string]$Scenario='suite')
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
if (!$ReuseFixture -or !(Test-Path '.build/sample-5.wav') -or !(Test-Path '.build/sample-11.wav')) {
    & .\tools\test-voice.ps1
}
& .\tools\build.ps1 -Preview
$oldScenario=$env:ECHO_TEST
try {
    $env:ECHO_TEST=$Scenario
    $start=(Get-Date).AddSeconds(-1)
    $p=Start-Process -FilePath '.\.build\Preview.exe' -WindowStyle Hidden -PassThru -Wait
    $log=Get-Item -LiteralPath '.build/native-test.log'
    Get-Content -LiteralPath $log.FullName -Encoding UTF8
    if($p.ExitCode -ne 0 -or $log.LastWriteTime -lt $start -or !((Get-Content -LiteralPath $log.FullName -Raw) -match 'PASSED\s*$')) {
        throw "Desktop test failed ($($p.ExitCode))"
    }
    $expected=if($Scenario -eq 'chat'){@('mia-demo')}else{@('mixed-demo','correction-demo','webcoding-demo')}
    foreach($fixture in $expected) {
        $wave=Get-Item -LiteralPath ".build/$fixture.wav"
        if($wave.LastWriteTime -lt $start -or $wave.Length -lt 44100){throw "Expected new recording: $fixture"}
    }
    Write-Output 'Desktop and export checks passed'
} finally {
    $env:ECHO_TEST=$oldScenario
}

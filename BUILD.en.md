[简体中文](构建说明.md) · **English** · [Home](README.en.md)

# Build Echo English

Run PowerShell 7 from the repository root on 64-bit Windows. Install .NET Framework 4.8 and WebView2 Runtime. Ensure curl.exe and tar.exe are available. The initial setup downloads several gigabytes of dependencies and checks their hashes.

## Windows

```powershell
.\tools\test-rules.ps1
.\tools\prepare.ps1
.\tools\build.ps1
.\tools\test-desktop.ps1 -Scenario suite
.\tools\test-desktop.ps1 -ReuseFixture -Scenario chat
```

The fast rule checks run without model downloads. Keep Echo英语.exe and app together. The desktop tests use a separate WebView2 profile, synthetic speech and muted playback. With Chrome, Node.js and Playwright installed, run `node tests/layout.cjs` and `node tests/guide.cjs`.

## Android

Run the Windows preparation script first for the shared speech models. The Android toolchain is installed under .build/mobile.

```powershell
.\tools\android-setup.ps1
.\tools\android-native.ps1 -Abi arm64-v8a
.\tools\android-native.ps1 -Abi x86_64
.\tools\android-build.ps1
.\tools\verify-package.ps1 -Apk .build/mobile/pack/EchoEnglish.apk -VerifyTools
```

The output is **.build/mobile/pack/EchoEnglish.apk**. A first build creates a local signing key under .signing. Keep the key and Windows-protected password file private. Updates require the same signing identity. A self-built APK uses a different signature from the published APK.

Use the full build for installation. The developer flag `-TestUpdate` assumes the exact models have already been extracted. The ARM64 target needs FP16 and dot product instructions. The x86_64 emulator needs AVX2, FMA, F16C and BMI2.

## Offline checks

Use a disposable emulator. The tests reset app conversations. Run the desktop voice tests first, then run `.\tools\android-test.ps1`. Install the app and .build/mobile/probe/probe.apk on that emulator. Enable airplane mode and run the following in its ADB shell.

```text
am instrument -w -e suite all com.echolearn.probe/.Probe
am instrument -w -e suite spoken com.echolearn.probe/.Probe
am instrument -w -e suite mic com.echolearn.probe/.Probe
```

The suites cover chat, corrections, imported clips and a simulated microphone stream. Check the real permission dialog separately. See [recorded results](tests/离线测试结果.txt).

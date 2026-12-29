<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>
<p align="center"><img src="app/ui/logo.svg" width="74" alt=""></p>
<h1 align="center">Echo English</h1>
<p align="center">Speak Mandarin, English, or a mix of both. Hear Mia reply in American English, then practice saying what you meant.</p>
<p align="center"><strong><a href="https://github.com/w20300827-source/EchoEnglish/releases/download/v1.0.3/EchoEnglish-1.0.3.apk">Download Android APK · 1.0.3 · 1.93 GB</a></strong> · <a href="https://github.com/w20300827-source/EchoEnglish/releases/download/v1.0.3/EchoEnglish-1.0.3.apk.sha256">SHA-256</a></p>
<p align="center"><a href="GUIDE.en.md">User guide</a> · <a href="BUILD.en.md">Build from source</a> · <a href="tests/离线测试结果.txt">Test output</a></p>

<p align="center">
  <img src="安卓对话示例.png" width="30%" alt="Mixed-language voice input">
  <img src="安卓本意纠正.png" width="30%" alt="Explaining bored and boring">
  <img src="安卓查词和跟读.png" width="30%" alt="Vocabulary in context">
</p>

## One sentence, two intentions

**“I am boring.”** is grammatical. If you're describing how you feel, Mia suggests **“I'm bored.”** If you're joking about how others see you, the original works. Tap **精练** under your message to clarify your intent.

| Try saying | What you can learn | Audio |
| --- | --- | --- |
| 我想学 web coding。 | I want to learn how to build websites. | [Mixed speech](中英混说-试听.wav) |
| 这个周末你想去哪里？ | Where would you like to go this weekend? | [Translation](中文翻译-试听.wav) |
| web coding | When would someone say “web development” instead? | [Two contexts](web-coding-试听.wav) |
| I am boring. | I'm bored. | [Meaning and correction](英文纠正-试听.wav) |

Switch to conversation only, ask for another example, or slow down a voice reply and repeat it. Compare the [classic](美式女声-典雅.wav) and [bright](美式女声-明亮.wav) synthetic voices.

## Run offline

The [Android app](https://github.com/w20300827-source/EchoEnglish/releases/download/v1.0.3/EchoEnglish-1.0.3.apk) contains the models. Once installed, it works without a PC, account, subscription, or cloud API. The interface and teaching notes are in simplified Chinese. Both clients keep their own history.

<img src="对话示例.png" width="100%" alt="Echo English on Windows">

### Windows · PowerShell 7

Use 64-bit Windows with .NET Framework 4.8 and WebView2. Run these commands from the repository root. Only the dependency setup needs internet access.

```powershell
.\tools\test-rules.ps1
.\tools\prepare.ps1
.\tools\build.ps1
.\Echo英语.exe
```

### How it works

| Layer | Android | Windows |
| --- | --- | --- |
| Speech recognition | X-ASR | Qwen3-ASR 0.6B |
| Local conversation | Qwen3.5 2B · JNI | Qwen3.5 4B · loopback |
| Speech synthesis | Kokoro + Piper | Kokoro + Piper |
| Interface | WebView | WebView2 |

Both clients share the [chat interface](app/ui) and [reviewed examples](app/lessons.json). The [Android](android/java/Guide.java) and [Windows](src/Details.cs) implementations check details such as time, destination and who sends a message to whom. Generated explanations and transcripts can still be wrong.

## Verification and dependencies

All 655 rule checks passed. Android 1.0.3 was tested on an Android 14 x86_64 emulator in airplane mode with synthetic speech. ARM64 binaries passed format and alignment checks. Physical Android hardware remains untested.

The Mandarin voice uses a dataset with noncommercial terms. Review the [Android](android/NOTICE.md) and [Windows](app/licenses/第三方说明.md) dependency notices before redistribution.

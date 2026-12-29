<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>
<p align="center"><img src="app/ui/logo.svg" width="74" alt=""></p>
<h1 align="center">Echo English · Echo 英语</h1>
<p align="center">用中文、英语或两种语言混着说，听 Mia 用自然的美式英语接话。</p>
<p align="center"><strong><a href="https://github.com/w20300827-source/EchoEnglish/releases/download/v1.0.3/EchoEnglish-1.0.3.apk">下载安卓 APK · 1.0.3 · 1.93 GB</a></strong> · <a href="https://github.com/w20300827-source/EchoEnglish/releases/download/v1.0.3/EchoEnglish-1.0.3.apk.sha256">SHA-256</a></p>
<p align="center"><a href="使用说明.md">使用指南</a> · <a href="构建说明.md">从源码构建</a> · <a href="tests/验证记录.md">实测记录</a></p>

<p align="center">
  <img src="安卓对话示例.png" width="30%" alt="中英混说转成英文">
  <img src="安卓本意纠正.png" width="30%" alt="区分 boring 和 bored">
  <img src="安卓查词和跟读.png" width="30%" alt="查短语并接着跟读">
</p>

## 一句话，两种意思

**“I am boring.”** 语法成立。你想表达自己觉得无聊时，Mia 会建议 **“I'm bored.”** 如果你补充说自己是在自嘲没趣，她会保留原句。点「精练」就能用中文说出本意。

| 试着说 | Mia 给出的说法 | 听一听 |
| --- | --- | --- |
| 我想学 web coding。 | I want to learn how to build websites. | [中英混说](中英混说-试听.wav) |
| 这个周末你想去哪里？ | Where would you like to go this weekend? | [中文翻译](中文翻译-试听.wav) |
| web coding | 学做网站和介绍职业时，什么时候说 web development？ | [两个语境](web-coding-试听.wav) |
| I am boring. | I'm bored. | [本意与纠正](英文纠正-试听.wav) |

切换到「只聊天」可以继续对话。点「给我一句英文」可以围绕刚查过的词跟读。语音支持变速、重播和导出。可试听合成美式女声 [典雅](美式女声-典雅.wav) 和 [明亮](美式女声-明亮.wav)。

## 本地运行

本仓库提供源码、构建脚本和演示素材。首次构建要联网下载模型。生成的安卓安装包可独立运行，电脑可以关机。Windows 版需保留程序旁边的 `app` 目录。使用时无需云端 API 或订阅，两端的聊天记录分别存储。

<img src="对话示例.png" width="100%" alt="Windows 版语音聊天和表达建议">

### Windows · PowerShell 7

在 Windows x64 上安装 .NET Framework 4.8 和 WebView2 Runtime。克隆后从仓库根目录运行如下命令。

```powershell
.\tools\test-rules.ps1
.\tools\prepare.ps1
.\tools\build.ps1
.\Echo英语.exe
```

第一条命令可独立执行，无需下载模型。安卓构建、签名和离线测试步骤见[构建说明](构建说明.md)。只想看效果，可以下载源码后在本地打开 [开始使用.html](开始使用.html)。

### 工作原理

| 功能 | Android | Windows |
| --- | --- | --- |
| 语音识别 | X-ASR | Qwen3-ASR 0.6B |
| 本地对话 | Qwen3.5 2B · JNI | Qwen3.5 4B · 本机回环 |
| 语音合成 | Kokoro + Piper | Kokoro + Piper |
| 界面 | WebView | WebView2 |

两端共用[聊天界面](app/ui)和[精选例句](app/lessons.json)。[安卓](android/java/Guide.java)和 [Windows](src/Details.cs) 会核对时间、目的地、谁给谁发送消息等细节。转写和讲解仍可能出错。

## 验证范围与依赖

655 项规则检查通过。安卓 1.0.3 在 Android 14 x86_64 模拟器上完成飞行模式测试，语音输入使用合成样本。ARM64 已检查二进制格式和对齐，尚未在安卓真机实测。[查看测试输出](tests/离线测试结果.txt)

模型权重、语音数据和第三方组件有独立许可。中文音色涉及非商业使用限制。打包分发前请阅读 [Android 组件说明](android/NOTICE.md) 和 [Windows 组件说明](app/licenses/第三方说明.md)。

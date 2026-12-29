[简体中文](使用说明.md) · **English** · [Home](README.en.md)

# Talking with Mia

Mia is an offline AI conversation partner. The app uses Chinese controls and explanations. The labels below match the buttons you'll see.

## Install on an Android phone

Use Android 10 or later on a 64-bit ARM phone with FP16 and dot product support. Allow at least 6 GB of free space.

1. [Download the APK](https://github.com/w20300827-source/EchoEnglish/releases/download/v1.0.3/EchoEnglish-1.0.3.apk) on your phone. The 1.93 GB file includes the models. The optional [SHA-256 file](https://github.com/w20300827-source/EchoEnglish/releases/download/v1.0.3/EchoEnglish-1.0.3.apk.sha256) lets you check the download.
2. Open the APK in Downloads. Confirm the file came from this project's release. If Android asks, allow installation from that source for this installation. You can revoke the permission afterward.
3. Open **Echo 英语** and wait for model extraction and verification. Tap the blue microphone and allow recording while using the app. Typing and importing audio work without microphone access.
4. Try a conversation in airplane mode. You can remove the downloaded APK once the app is running. To update an earlier installation, install over it. Uninstalling erases local conversations and bookmarks.

## Windows

[Build the desktop app](BUILD.en.md), then open **Echo英语.exe**. Keep the entire **app** folder beside it. A 64-bit Windows 10 or 11 computer with 16 GB RAM is recommended. The local model server uses loopback and shuts down with the app.

## Your first conversation

Tap the blue microphone, wait for the timer, then speak. A pause of about 2.5 seconds ends recording. Tap the red button to finish sooner or the trash icon to cancel. Clips are limited to 60 seconds. Switching apps cancels recording. On Windows, press Space outside the text field to start or stop and Esc to cancel.

Try **我想学 web coding**. Listen for **“I want to learn how to build websites.”** Then say **web coding** alone to hear how the phrase is used in two contexts.

| Control | What it does |
| --- | --- |
| 边聊边学 / 只聊天 | Switch between coaching and casual conversation. |
| 给我一句英文 / 换个话题 | Ask for a sentence to repeat or start a different topic. |
| 译文 / 听讲解 | Show the Chinese translation or replay the full explanation. |
| 精练 | Revisit the original message and explain what you intended. |
| 修改 | Edit a transcript and send it again. |
| 练习记录 / 我的收藏 | Search past exercises or replay saved answers. |

Use the paperclip to choose correction, translation, vocabulary, or audio import. WAV and MP3 are recommended. Imported clips must be at most 20 MB and 60 seconds. Check the transcript before sending. Type up to 480 characters and add up to 160 characters of context.

## Listen and repeat

Tap the speaker to toggle autoplay. Tap a waveform to seek, the speed indicator to choose 0.65× to 1.3×, or the download arrow to save a WAV. Under **⋯ → 练习设置**, use **英文音色** to preview each voice, **只听英文** for English-only playback, or **先核对识别文字** to review speech before sending. Pay particular attention to names, numbers and language switches.

If you say **“I don't care”** but mean that either of two options is fine, tap **精练 → 修改原句或补充本意 → 说出本意**. Explain the situation and try **“Either is fine with me.”**

## Privacy and troubleshooting

The two clients store data separately. Each keeps up to 300 chat turns and 300 exercises by default. Bookmarks are separate. Turning off history does not clear past entries. Original microphone audio is temporary, with up to ten recent chat clips held in memory. Exported WAVs remain where you saved them.

If the first reply takes a while, try a shorter sentence. For recording issues, check microphone permission and update Android System WebView. For playback, check media volume and autoplay. If setup fails, check storage and the APK checksum before retrying. On Windows, check WebView2, .NET Framework 4.8 and the adjacent app folder.

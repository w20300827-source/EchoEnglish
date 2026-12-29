# Echo 英语 安卓版

供个人非商业英语学习使用。全部语音都是合成声音。程序只在手机本地处理录音和文本，不请求联网权限。聊天对象 Mia 是 AI。应用与 Telegram、迪士尼均无隶属关系。

## 随附的本地模型和软件

- 对话使用 [Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B) 的 [Unsloth Q4_K_M](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF) 量化版本。模型许可为 Apache 2.0。推理使用 [llama.cpp b13728](https://github.com/ggml-org/llama.cpp/tree/b13728)，MIT 许可。
- 语音使用 [sherpa-onnx 1.13.8](https://github.com/k2-fsa/sherpa-onnx/tree/v1.13.8)，Apache 2.0 许可，及其随附的 ONNX Runtime，MIT 许可。中英识别使用 [X-ASR](https://github.com/Gilgamesh-J/X-ASR) 的双语标点模型，由 [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) 发布。原仓库带有 Apache 2.0 许可。
- 英语使用 [Kokoro-82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M)，Apache 2.0 许可，来自 [sherpa-onnx 语音合成模型](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models)。本应用修改了 voices.bin 的第 0 和 1 号音色，分别按 35/21/28/16 混合 Sarah、Aoede、Kore、Isabella，以及按 48/25/27 混合 Heart、Sarah、Isabella。使用美式英语发音词典。
- 中文使用 [Piper](https://github.com/rhasspy/piper) 的 zh_CN-xiao_ya-medium。随附的 Mandarin.txt 记录了 BZNSYP 数据集的非商业使用条件。
- [eSpeak NG](https://github.com/espeak-ng/espeak-ng) 及相关数据按 GPL v3 条款提供。这里同时保留了 Piper、Piper Phonemize、Android NDK 和各组件的许可说明。

许可文件在安装包 assets/licenses 目录。模型权重、语音数据和程序代码分别适用原作者的条款。请在对外分发前核查数据许可与对应源码提供要求。


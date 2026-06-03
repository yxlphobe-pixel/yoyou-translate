# YOYO Translate

YOYO 是一个轻量级 Chrome 划词翻译插件。你在网页上选中英文单词、短语或句子后，YOYO 会在选区附近显示中文翻译卡片，并支持播放英文原文语音。

YOYO 默认使用你自己配置的 OpenAI-compatible `/chat/completions` 接口做翻译；英语 TTS 默认接入本机 Piper HTTP 服务，Piper 不可用时可以退回浏览器内置 TTS。

## 功能

- 网页英文划词翻译为简体中文。
- 支持 OpenAI-compatible Chat Completions API。
- 支持播放英文原文。
- 默认支持本地 Piper TTS。
- 支持 Browser TTS 兜底。
- 无构建依赖，直接作为 Manifest V3 未打包扩展加载。

## 安装

1. 下载或 clone 本仓库。
2. 打开 Chrome，进入 `chrome://extensions/`。
3. 打开右上角 **开发者模式**。
4. 点击 **加载已解压的扩展程序**。
5. 选择包含 `manifest.json` 的仓库目录。
6. 打开 YOYO 设置页，填写翻译接口配置。
7. 回到网页，选中英文即可翻译。

## 翻译配置

需要填写：

- `OPENAI_API_KEY`：你的 API key。
- `OPENAI_BASE_URL`：通常填到 `/v1`，例如 `https://api.openai.com/v1`。
- `OPENAI_MODEL`：你要使用的模型名。

YOYO 也兼容完整的 `/chat/completions` 地址。

## 启动 Piper TTS

Chrome 扩展不能直接启动本机 Python 或原生命令，所以 YOYO 通过本地 HTTP 服务调用 Piper。

启动 Piper：

```bash
./tools/start_piper_tts.sh
```

脚本会：

- 在 `~/.yoyou-piper` 创建虚拟环境；
- 安装 `piper-tts[http]`；
- 下载默认英文 voice：`en_US-lessac-medium`；
- 在 `http://127.0.0.1:5000` 启动 Piper HTTP 服务。

启动后，在网页里划词，点击翻译卡片右上角的喇叭按钮即可播放英文原文。

如需切换 voice：

```bash
YOYO_PIPER_VOICE=en_US-amy-medium ./tools/start_piper_tts.sh
```

## 隐私

YOYO 没有分析统计、埋点或自建云端服务。

选中的文本只会发送到你自己配置的翻译接口。如果启用了 Piper TTS，英文原文也会发送到你配置的 Piper endpoint，默认是本机 `127.0.0.1`。

详见 [PRIVACY.md](PRIVACY.md)。

## 开发和测试

语法检查：

```bash
node --check background.js
node --check content.js
node --check options.js
node --check popup.js
```

回归测试：

```bash
node tests/regression.mjs
```

打包：

```bash
./tools/package_extension.sh
```

打包后会生成：

- `dist/yoyou-translate`
- `release/yoyou-translate-v<version>.zip`

## 许可证

MIT。详见 [LICENSE](LICENSE)。

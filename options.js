const STORAGE_KEYS = {
  apiKey: "OPENAI_API_KEY",
  baseUrl: "OPENAI_BASE_URL",
  model: "OPENAI_MODEL",
  ttsProvider: "YOYO_TTS_PROVIDER",
  piperEndpoint: "YOYO_PIPER_ENDPOINT",
  piperVoice: "YOYO_PIPER_VOICE",
  piperLengthScale: "YOYO_PIPER_LENGTH_SCALE",
  piperFallback: "YOYO_PIPER_FALLBACK"
};
const DEFAULT_TTS_CONFIG = {
  ttsProvider: "piper",
  piperEndpoint: "http://127.0.0.1:5000",
  piperVoice: "",
  piperLengthScale: "1",
  piperFallback: true
};

const form = document.getElementById("settings-form");
const apiKeyInput = document.getElementById("api-key");
const baseUrlInput = document.getElementById("base-url");
const modelInput = document.getElementById("model");
const ttsProviderInput = document.getElementById("tts-provider");
const piperEndpointInput = document.getElementById("piper-endpoint");
const piperVoiceInput = document.getElementById("piper-voice");
const piperLengthScaleInput = document.getElementById("piper-length-scale");
const piperFallbackInput = document.getElementById("piper-fallback");
const statusNode = document.getElementById("status");
const testTtsButton = document.getElementById("test-tts-button");
const clearButton = document.getElementById("clear-button");
let testAudio = null;

init();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = {
    [STORAGE_KEYS.apiKey]: apiKeyInput.value.trim(),
    [STORAGE_KEYS.baseUrl]: baseUrlInput.value.trim(),
    [STORAGE_KEYS.model]: modelInput.value.trim(),
    ...buildTtsPayload()
  };

  if (!payload[STORAGE_KEYS.apiKey] || !payload[STORAGE_KEYS.baseUrl] || !payload[STORAGE_KEYS.model]) {
    setStatus("三个字段都需要填写。", true);
    return;
  }

  await chrome.storage.local.set(payload);
  setStatus("配置已保存。现在回到网页划词即可翻译，也可以播放英语原文。");
});

ttsProviderInput.addEventListener("change", updateTtsFieldState);

testTtsButton.addEventListener("click", async () => {
  await chrome.storage.local.set(buildTtsPayload());
  setStatus("正在测试英语播报...");

  try {
    const response = await chrome.runtime.sendMessage({
      type: "synthesize-tts",
      text: "This is YOYO text to speech."
    });

    if (!response?.ok) {
      setStatus(response?.error || "英语播报测试失败。", true);
      return;
    }

    const result = response.result || {};
    if (result.audioDataUrl) {
      await playAudio(result.audioDataUrl);
      setStatus("英语播报测试完成。");
      return;
    }

    if (result.fallback) {
      playWithBrowserSpeech("This is YOYO text to speech.");
      setStatus(result.notice || "已使用浏览器 TTS 完成测试。");
      return;
    }

    setStatus("TTS 服务没有返回可播放音频。", true);
  } catch (error) {
    setStatus(`英语播报测试失败：${error.message}`, true);
  }
});

clearButton.addEventListener("click", async () => {
  await chrome.storage.local.remove(Object.values(STORAGE_KEYS));
  await chrome.storage.sync.remove([STORAGE_KEYS.apiKey, STORAGE_KEYS.baseUrl, STORAGE_KEYS.model]);
  applyStoredConfig({});
  setStatus("已清空配置。", false);
});

async function init() {
  const stored = await chrome.storage.local.get(Object.values(STORAGE_KEYS));
  applyStoredConfig(stored);
}

function setStatus(message, isError = false) {
  statusNode.textContent = message;
  statusNode.classList.toggle("error", isError);
}

function applyStoredConfig(stored) {
  apiKeyInput.value = stored[STORAGE_KEYS.apiKey] || "";
  baseUrlInput.value = stored[STORAGE_KEYS.baseUrl] || "";
  modelInput.value = stored[STORAGE_KEYS.model] || "";
  ttsProviderInput.value = stored[STORAGE_KEYS.ttsProvider] || DEFAULT_TTS_CONFIG.ttsProvider;
  piperEndpointInput.value = stored[STORAGE_KEYS.piperEndpoint] || DEFAULT_TTS_CONFIG.piperEndpoint;
  piperVoiceInput.value = stored[STORAGE_KEYS.piperVoice] || DEFAULT_TTS_CONFIG.piperVoice;
  piperLengthScaleInput.value = stored[STORAGE_KEYS.piperLengthScale] || DEFAULT_TTS_CONFIG.piperLengthScale;
  piperFallbackInput.checked =
    typeof stored[STORAGE_KEYS.piperFallback] === "boolean"
      ? stored[STORAGE_KEYS.piperFallback]
      : DEFAULT_TTS_CONFIG.piperFallback;
  updateTtsFieldState();
}

function buildTtsPayload() {
  return {
    [STORAGE_KEYS.ttsProvider]: ttsProviderInput.value,
    [STORAGE_KEYS.piperEndpoint]: piperEndpointInput.value.trim() || DEFAULT_TTS_CONFIG.piperEndpoint,
    [STORAGE_KEYS.piperVoice]: piperVoiceInput.value.trim(),
    [STORAGE_KEYS.piperLengthScale]: piperLengthScaleInput.value || DEFAULT_TTS_CONFIG.piperLengthScale,
    [STORAGE_KEYS.piperFallback]: piperFallbackInput.checked
  };
}

function updateTtsFieldState() {
  const piperEnabled = ttsProviderInput.value === "piper";
  piperEndpointInput.disabled = !piperEnabled;
  piperVoiceInput.disabled = !piperEnabled;
  piperLengthScaleInput.disabled = !piperEnabled;
  piperFallbackInput.disabled = !piperEnabled;
}

async function playAudio(audioDataUrl) {
  if (testAudio) {
    testAudio.pause();
    testAudio = null;
  }

  testAudio = new Audio(audioDataUrl);
  await testAudio.play();
}

function playWithBrowserSpeech(text) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    throw new Error("当前设置页无法使用浏览器 TTS。");
  }

  window.speechSynthesis.cancel();
  const utterance = new window.SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.rate = 0.95;
  window.speechSynthesis.speak(utterance);
}

const MAX_SELECTION_LENGTH = 600;
const MIN_SELECTION_LENGTH = 1;
const KEYBOARD_SELECTION_DEBOUNCE_MS = 80;

let activeSelectionText = "";
let hideTimer = null;
let requestTimer = null;
let lastRequestedText = "";
let lastSelectionSignature = "";
let latestRequestId = 0;
let latestTtsRequestId = 0;
let currentAudio = null;
let currentSpeechUtterance = null;
let ttsState = "idle";
let ttsMessage = "";

const SPEAKER_ICON = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 9v6h4l5 4V5L8 9H4z"></path>
    <path d="M16 8.5a5 5 0 0 1 0 7"></path>
    <path d="M18.5 6a8 8 0 0 1 0 12"></path>
  </svg>
`;
const STOP_ICON = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8 8h8v8H8z"></path>
  </svg>
`;

const ui = createOverlay();

document.addEventListener("mouseup", handleMouseSelection, true);
document.addEventListener("keyup", handleKeyboardSelection, true);
document.addEventListener("scroll", repositionCard, true);
document.addEventListener("mousedown", handleDocumentMouseDown, true);
window.addEventListener("resize", repositionCard, true);

function handleMouseSelection() {
  clearTimeout(requestTimer);
  processSelection();
}

function handleKeyboardSelection() {
  clearTimeout(requestTimer);
  requestTimer = window.setTimeout(() => {
    processSelection();
  }, KEYBOARD_SELECTION_DEBOUNCE_MS);
}

function processSelection() {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return;
  }

  if (isEditableTarget(document.activeElement)) {
    return;
  }

  const text = selection.toString().trim();
  if (!shouldTranslate(text)) {
    hideCard();
    return;
  }

  const signature = buildSelectionSignature(selection, text);
  if (signature && signature === lastSelectionSignature && text === lastRequestedText) {
    return;
  }

  activeSelectionText = text;
  lastRequestedText = text;
  lastSelectionSignature = signature;
  stopTts();
  showLoading(text);
  requestTranslation(text);
}

function requestTranslation(text) {
  latestRequestId += 1;
  const requestId = latestRequestId;

  chrome.runtime.sendMessage({ type: "translate-selection", text, requestId }, (response) => {
    if (chrome.runtime.lastError) {
      showError("无法连接到扩展后台，请刷新页面后重试。");
      return;
    }

    if (requestId !== latestRequestId || text !== activeSelectionText) {
      return;
    }

    if (!response?.ok) {
      const message = response?.error || "翻译失败，请检查配置。";
      if (message.includes("not configured")) {
        showError("请先在插件设置中填写 OPENAI_API_KEY、OPENAI_BASE_URL 和 OPENAI_MODEL。");
      } else {
        showError(message);
      }
      return;
    }

    showTranslation(text, response.result);
  });
}

function createOverlay() {
  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.top = "0";
  host.style.left = "0";
  host.style.zIndex = "2147483647";
  host.style.pointerEvents = "none";
  host.style.display = "none";

  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    .card {
      width: min(360px, calc(100vw - 24px));
      background: rgba(18, 21, 28, 0.98);
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.18);
      border-radius: 14px;
      box-shadow: 0 16px 45px rgba(15, 23, 42, 0.28);
      padding: 12px 14px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      line-height: 1.55;
      pointer-events: auto;
      backdrop-filter: blur(10px);
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 8px;
    }
    .tag {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: rgba(59, 130, 246, 0.18);
      color: #bfdbfe;
    }
    .tools {
      display: flex;
      align-items: center;
      gap: 6px;
      flex: 0 0 auto;
    }
    .icon-button {
      width: 30px;
      height: 30px;
      display: inline-grid;
      place-items: center;
      border: 1px solid rgba(148, 163, 184, 0.24);
      border-radius: 8px;
      background: rgba(15, 23, 42, 0.68);
      color: #e0f2fe;
      cursor: pointer;
    }
    .icon-button:hover {
      background: rgba(30, 41, 59, 0.92);
      border-color: rgba(125, 211, 252, 0.44);
    }
    .icon-button.is-playing {
      color: #fecaca;
      border-color: rgba(248, 113, 113, 0.52);
    }
    .icon-button svg {
      width: 17px;
      height: 17px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .spinner {
      width: 14px;
      height: 14px;
      border: 2px solid rgba(186, 230, 253, 0.24);
      border-top-color: currentColor;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    .source {
      font-size: 12px;
      color: #cbd5e1;
      margin-bottom: 8px;
      white-space: pre-wrap;
      max-height: 72px;
      overflow: auto;
    }
    .result {
      font-size: 14px;
      color: #ffffff;
      white-space: pre-wrap;
    }
    .error {
      color: #fecaca;
    }
    .hint {
      margin-top: 10px;
      font-size: 11px;
      color: #94a3b8;
    }
    .tts-status {
      margin-top: 8px;
      font-size: 11px;
      color: #bae6fd;
    }
    .tts-status:empty {
      display: none;
    }
    .link {
      color: #93c5fd;
      text-decoration: underline;
      cursor: pointer;
    }
  `;

  const card = document.createElement("div");
  card.className = "card";

  shadow.append(style, card);
  document.documentElement.appendChild(host);

  return { host, card };
}

function showLoading(text) {
  renderCard({
    tag: "Translating",
    source: text,
    result: "正在翻译..."
  });
}

function showTranslation(text, translated) {
  renderCard({
    tag: "English -> Chinese",
    source: text,
    result: translated
  });
  autoHideLater();
}

function showError(message) {
  renderCard({
    tag: "Translation Error",
    source: activeSelectionText,
    result: message,
    isError: true
  });
}

function renderCard({ tag, source, result, isError = false }) {
  const safeSource = escapeHtml(source || "");
  const safeResult = escapeHtml(result || "");
  const canSpeak = Boolean(source);

  ui.card.innerHTML = `
    <div class="topbar">
      <div class="tag">${escapeHtml(tag)}</div>
      <div class="tools">
        ${
          canSpeak
            ? `<button class="icon-button speak-button" type="button" aria-label="播放英语原文" title="播放英语原文"></button>`
            : ""
        }
      </div>
    </div>
    <div class="source">${safeSource}</div>
    <div class="result ${isError ? "error" : ""}">${safeResult}</div>
    <div class="tts-status" aria-live="polite"></div>
    <div class="hint">重新划词可立即更新结果，点击空白处可关闭。</div>
  `;

  const speakButton = ui.card.querySelector(".speak-button");
  if (speakButton) {
    speakButton.addEventListener("click", handleSpeakButtonClick);
  }
  refreshTtsUi();
  ui.host.style.display = "block";
  repositionCard();
}

function repositionCard() {
  if (ui.host.style.display === "none") {
    return;
  }

  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return;
  }

  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) {
    return;
  }

  const spacing = 12;
  const width = 360;
  let top = rect.bottom + spacing;
  let left = rect.left;

  if (left + width > window.innerWidth - spacing) {
    left = Math.max(spacing, window.innerWidth - width - spacing);
  }

  if (top + 180 > window.innerHeight - spacing) {
    top = Math.max(spacing, rect.top - 180 - spacing);
  }

  ui.host.style.top = `${Math.max(spacing, top)}px`;
  ui.host.style.left = `${Math.max(spacing, left)}px`;
}

function autoHideLater() {
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      hideCard();
    }
  }, 12000);
}

function handleDocumentMouseDown(event) {
  const path = event.composedPath();
  if (path.includes(ui.host)) {
    return;
  }

  if (!window.getSelection()?.toString().trim()) {
    hideCard();
  }
}

function hideCard() {
  clearTimeout(hideTimer);
  stopTts();
  ui.host.style.display = "none";
  activeSelectionText = "";
}

function handleSpeakButtonClick(event) {
  event.preventDefault();
  event.stopPropagation();

  if (ttsState === "loading" || ttsState === "playing") {
    stopTts();
    return;
  }

  speakEnglishText(activeSelectionText || lastRequestedText);
}

function speakEnglishText(text) {
  const normalizedText = String(text || "").trim();
  if (!normalizedText) {
    setTtsState("error", "没有可播报的英文内容。");
    return;
  }

  stopCurrentPlayback();
  const requestId = ++latestTtsRequestId;
  setTtsState("loading", "正在准备英语语音...");

  chrome.runtime.sendMessage({ type: "synthesize-tts", text: normalizedText }, (response) => {
    if (requestId !== latestTtsRequestId) {
      return;
    }

    if (chrome.runtime.lastError) {
      playWithBrowserSpeech(normalizedText, requestId, "扩展后台暂不可用，已尝试浏览器 TTS。");
      return;
    }

    if (!response?.ok) {
      setTtsState("error", response?.error || "英语播报失败。");
      return;
    }

    const result = response.result || {};
    if (result.audioDataUrl) {
      playAudioDataUrl(result.audioDataUrl, requestId, result.provider || "piper");
      return;
    }

    if (result.fallback) {
      playWithBrowserSpeech(normalizedText, requestId, result.notice || "使用浏览器 TTS 播放。");
      return;
    }

    setTtsState("error", "TTS 服务没有返回可播放音频。");
  });
}

function playAudioDataUrl(audioDataUrl, requestId, provider) {
  stopCurrentPlayback();
  const audio = new Audio(audioDataUrl);
  currentAudio = audio;
  audio.onplaying = () => {
    if (requestId === latestTtsRequestId) {
      setTtsState("playing", provider === "piper" ? "正在播放 Piper 英语语音。" : "正在播放英语语音。");
    }
  };
  audio.onended = () => {
    if (requestId === latestTtsRequestId) {
      currentAudio = null;
      setTtsState("idle", "");
    }
  };
  audio.onerror = () => {
    if (requestId === latestTtsRequestId) {
      currentAudio = null;
      setTtsState("error", "音频播放失败。");
    }
  };
  audio.play().catch((error) => {
    if (requestId === latestTtsRequestId) {
      currentAudio = null;
      setTtsState("error", `音频播放失败：${error.message}`);
    }
  });
}

function playWithBrowserSpeech(text, requestId, notice = "") {
  stopCurrentPlayback();
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    setTtsState("error", "当前页面无法使用浏览器 TTS。");
    return;
  }

  const utterance = new window.SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.rate = 0.95;
  utterance.onstart = () => {
    if (requestId === latestTtsRequestId) {
      setTtsState("playing", notice || "正在播放浏览器英语语音。");
    }
  };
  utterance.onend = () => {
    if (requestId === latestTtsRequestId) {
      currentSpeechUtterance = null;
      setTtsState("idle", "");
    }
  };
  utterance.onerror = (event) => {
    if (requestId === latestTtsRequestId) {
      currentSpeechUtterance = null;
      setTtsState("error", `浏览器 TTS 播放失败：${event.error || "unknown"}`);
    }
  };

  currentSpeechUtterance = utterance;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function stopTts() {
  latestTtsRequestId += 1;
  stopCurrentPlayback();
  setTtsState("idle", "");
}

function stopCurrentPlayback() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.removeAttribute("src");
    currentAudio.load();
    currentAudio = null;
  }

  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  currentSpeechUtterance = null;
}

function setTtsState(state, message) {
  ttsState = state;
  ttsMessage = message || "";
  refreshTtsUi();
}

function refreshTtsUi() {
  const speakButton = ui.card.querySelector(".speak-button");
  if (!speakButton) {
    return;
  }

  speakButton.classList.toggle("is-playing", ttsState === "playing");
  if (ttsState === "loading") {
    speakButton.innerHTML = `<span class="spinner" aria-hidden="true"></span>`;
    speakButton.title = "停止准备语音";
    speakButton.setAttribute("aria-label", "停止准备语音");
  } else if (ttsState === "playing") {
    speakButton.innerHTML = STOP_ICON;
    speakButton.title = "停止英语播报";
    speakButton.setAttribute("aria-label", "停止英语播报");
  } else {
    speakButton.innerHTML = SPEAKER_ICON;
    speakButton.title = "播放英语原文";
    speakButton.setAttribute("aria-label", "播放英语原文");
  }

  const statusNode = ui.card.querySelector(".tts-status");
  if (statusNode) {
    statusNode.textContent = ttsMessage;
  }
}

function buildSelectionSignature(selection, text) {
  try {
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    return [
      text,
      Math.round(rect.left),
      Math.round(rect.top),
      Math.round(rect.width),
      Math.round(rect.height)
    ].join("|");
  } catch {
    return text;
  }
}

function shouldTranslate(text) {
  if (!text) {
    return false;
  }

  if (text.length < MIN_SELECTION_LENGTH || text.length > MAX_SELECTION_LENGTH) {
    return false;
  }

  if (!/[A-Za-z]/.test(text)) {
    return false;
  }

  return true;
}

function isEditableTarget(target) {
  if (!target) {
    return false;
  }

  const tagName = target.tagName?.toLowerCase();
  return (
    target.isContentEditable ||
    tagName === "input" ||
    tagName === "textarea" ||
    tagName === "select"
  );
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

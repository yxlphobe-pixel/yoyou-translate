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
const TRANSLATION_CACHE = new Map();
const PENDING_TRANSLATIONS = new Map();
const TTS_AUDIO_CACHE = new Map();
const ACTIVE_REQUESTS_BY_TAB = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;
const AUDIO_CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20000;
const TTS_REQUEST_TIMEOUT_MS = 15000;
const MAX_OUTPUT_TOKENS = 120;
const MAX_TTS_LENGTH = 1000;
const SYSTEM_PROMPT =
  "Translate English into natural Simplified Chinese. Return only the Chinese translation.";
const TRANSLATION_STORAGE_KEYS = [STORAGE_KEYS.apiKey, STORAGE_KEYS.baseUrl, STORAGE_KEYS.model];
const ALL_STORAGE_KEYS = Object.values(STORAGE_KEYS);
const DEFAULT_TTS_CONFIG = {
  ttsProvider: "piper",
  piperEndpoint: "http://127.0.0.1:5000",
  piperVoice: "",
  piperLengthScale: "1",
  piperFallback: true
};

let configCache = {
  apiKey: "",
  baseUrl: "",
  model: "",
  ...DEFAULT_TTS_CONFIG
};
let configReadyPromise = initConfigCache();

chrome.runtime.onInstalled.addListener(async () => {
  await configReadyPromise;
  const config = await getConfig();
  if (!isConfigComplete(config)) {
    chrome.runtime.openOptionsPage();
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") {
    return;
  }

  if (changes[STORAGE_KEYS.apiKey]) {
    configCache.apiKey = String(changes[STORAGE_KEYS.apiKey].newValue || "").trim();
  }
  if (changes[STORAGE_KEYS.baseUrl]) {
    configCache.baseUrl = String(changes[STORAGE_KEYS.baseUrl].newValue || "").trim();
  }
  if (changes[STORAGE_KEYS.model]) {
    configCache.model = String(changes[STORAGE_KEYS.model].newValue || "").trim();
  }
  if (changes[STORAGE_KEYS.ttsProvider]) {
    configCache.ttsProvider = normalizeTtsProvider(changes[STORAGE_KEYS.ttsProvider].newValue);
  }
  if (changes[STORAGE_KEYS.piperEndpoint]) {
    configCache.piperEndpoint = normalizePiperEndpoint(changes[STORAGE_KEYS.piperEndpoint].newValue);
  }
  if (changes[STORAGE_KEYS.piperVoice]) {
    configCache.piperVoice = String(changes[STORAGE_KEYS.piperVoice].newValue || "").trim();
  }
  if (changes[STORAGE_KEYS.piperLengthScale]) {
    configCache.piperLengthScale = normalizeLengthScale(changes[STORAGE_KEYS.piperLengthScale].newValue);
  }
  if (changes[STORAGE_KEYS.piperFallback]) {
    configCache.piperFallback = normalizeBoolean(
      changes[STORAGE_KEYS.piperFallback].newValue,
      DEFAULT_TTS_CONFIG.piperFallback
    );
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "translate-selection") {
    handleTranslate(message.text, sender?.tab?.id, message.requestId)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "get-config-status") {
    getConfig().then((config) => {
      sendResponse({
        ok: true,
        configured: isConfigComplete(config),
        config: sanitizeConfig(config)
      });
    });
    return true;
  }

  if (message?.type === "synthesize-tts") {
    handleSynthesizeSpeech(message.text)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return false;
});

async function handleTranslate(text, tabId, requestId) {
  await configReadyPromise;

  const normalizedText = typeof text === "string" ? text.trim() : "";
  if (!normalizedText) {
    throw new Error("No text selected.");
  }

  const cacheKey = normalizeCacheKey(normalizedText);
  const cached = readCache(cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = PENDING_TRANSLATIONS.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const config = await getConfig();
  if (!isConfigComplete(config)) {
    throw new Error("Extension is not configured yet. Please open the settings page first.");
  }

  if (typeof tabId === "number") {
    abortActiveRequestForTab(tabId, requestId);
  }

  const pendingPromise = executeTranslation(normalizedText, config, tabId, requestId);
  PENDING_TRANSLATIONS.set(cacheKey, pendingPromise);

  try {
    const translated = await pendingPromise;
    writeCache(cacheKey, translated);
    return translated;
  } finally {
    PENDING_TRANSLATIONS.delete(cacheKey);
  }
}

async function executeTranslation(normalizedText, config, tabId, requestId) {
  const endpoint = buildChatCompletionsUrl(config.baseUrl);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  if (typeof tabId === "number") {
    ACTIVE_REQUESTS_BY_TAB.set(tabId, { controller, requestId });
  }
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.2,
        max_tokens: MAX_OUTPUT_TOKENS,
        messages: [
          {
            role: "system",
            content: SYSTEM_PROMPT
          },
          {
            role: "user",
            content: normalizedText
          }
        ]
      }),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Translation request was canceled or timed out.");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    if (typeof tabId === "number") {
      clearActiveRequestForTab(tabId, requestId, controller);
    }
  }

  if (!response.ok) {
    const details = await safeReadError(response);
    throw new Error(`Translation request failed (${response.status}): ${details}`);
  }

  const data = await response.json();
  const translated = data?.choices?.[0]?.message?.content?.trim();
  if (!translated) {
    throw new Error("The translation service returned an empty result.");
  }

  return translated;
}

async function handleSynthesizeSpeech(text) {
  await configReadyPromise;

  const normalizedText = typeof text === "string" ? text.trim() : "";
  if (!normalizedText) {
    throw new Error("No text selected for speech.");
  }

  const limitedText = normalizedText.slice(0, MAX_TTS_LENGTH);
  const config = await getConfig();
  if (config.ttsProvider === "off") {
    throw new Error("English TTS is disabled in YOYO settings.");
  }

  if (config.ttsProvider === "browser") {
    return {
      provider: "browser",
      fallback: true
    };
  }

  try {
    return await synthesizeWithPiper(limitedText, config);
  } catch (error) {
    if (config.piperFallback) {
      return {
        provider: "browser",
        fallback: true,
        notice: `Piper is unavailable, using browser TTS instead. ${error.message}`
      };
    }
    throw error;
  }
}

async function synthesizeWithPiper(text, config) {
  const endpoint = normalizePiperEndpoint(config.piperEndpoint);
  const lengthScale = Number(config.piperLengthScale || DEFAULT_TTS_CONFIG.piperLengthScale);
  const cacheKey = [endpoint, config.piperVoice || "", lengthScale, normalizeCacheKey(text)].join("|");
  const cached = readAudioCache(cacheKey);
  if (cached) {
    return cached;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TTS_REQUEST_TIMEOUT_MS);
  let response;
  try {
    const payload = {
      text,
      length_scale: lengthScale
    };
    if (config.piperVoice) {
      payload.voice = config.piperVoice;
    }

    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Piper TTS request timed out.");
    }
    throw new Error(`Piper TTS request failed: ${error.message}`);
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const details = await safeReadError(response);
    throw new Error(`Piper TTS request failed (${response.status}): ${details}`);
  }

  const contentType = response.headers?.get?.("content-type") || "audio/wav";
  const audioBuffer = await response.arrayBuffer();
  if (!audioBuffer.byteLength) {
    throw new Error("Piper TTS returned an empty audio response.");
  }

  const result = {
    provider: "piper",
    audioDataUrl: `data:${contentType};base64,${arrayBufferToBase64(audioBuffer)}`
  };
  writeAudioCache(cacheKey, result);
  return result;
}

function buildChatCompletionsUrl(baseUrl) {
  const raw = String(baseUrl || "").trim();
  if (!raw) {
    throw new Error("OPENAI_BASE_URL is empty.");
  }

  if (/\/chat\/completions\/?$/i.test(raw)) {
    return raw.replace(/\/+$/, "");
  }

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("OPENAI_BASE_URL is not a valid URL.");
  }

  const path = url.pathname.replace(/\/+$/, "");
  if (!path || path === "") {
    url.pathname = "/v1/chat/completions";
    return url.toString();
  }

  if (/\/v1$/i.test(path)) {
    url.pathname = `${path}/chat/completions`;
    return url.toString();
  }

  url.pathname = `${path}/chat/completions`;
  return url.toString();
}

async function safeReadError(response) {
  try {
    const text = await response.text();
    return text.slice(0, 300) || response.statusText;
  } catch {
    return response.statusText || "Unknown error";
  }
}

async function getConfig() {
  return { ...configCache };
}

function isConfigComplete(config) {
  return Boolean(config.apiKey && config.baseUrl && config.model);
}

function sanitizeConfig(config) {
  return {
    hasApiKey: Boolean(config.apiKey),
    baseUrl: config.baseUrl,
    model: config.model,
    ttsProvider: config.ttsProvider,
    piperEndpoint: config.piperEndpoint,
    piperVoice: config.piperVoice,
    piperLengthScale: config.piperLengthScale,
    piperFallback: config.piperFallback
  };
}

function readCache(text) {
  const cached = TRANSLATION_CACHE.get(text);
  if (!cached) {
    return "";
  }

  if (Date.now() - cached.timestamp > CACHE_TTL_MS) {
    TRANSLATION_CACHE.delete(text);
    return "";
  }

  return cached.value;
}

function writeCache(text, value) {
  TRANSLATION_CACHE.set(text, {
    value,
    timestamp: Date.now()
  });
}

function readAudioCache(cacheKey) {
  const cached = TTS_AUDIO_CACHE.get(cacheKey);
  if (!cached) {
    return null;
  }

  if (Date.now() - cached.timestamp > AUDIO_CACHE_TTL_MS) {
    TTS_AUDIO_CACHE.delete(cacheKey);
    return null;
  }

  return cached.value;
}

function writeAudioCache(cacheKey, value) {
  TTS_AUDIO_CACHE.set(cacheKey, {
    value,
    timestamp: Date.now()
  });

  if (TTS_AUDIO_CACHE.size <= 20) {
    return;
  }

  const oldestKey = TTS_AUDIO_CACHE.keys().next().value;
  if (oldestKey) {
    TTS_AUDIO_CACHE.delete(oldestKey);
  }
}

async function initConfigCache() {
  await migrateSyncToLocalIfNeeded();
  const stored = await chrome.storage.local.get(ALL_STORAGE_KEYS);
  configCache = buildConfigFromStored(stored);
}

async function migrateSyncToLocalIfNeeded() {
  const localValues = await chrome.storage.local.get(TRANSLATION_STORAGE_KEYS);
  const hasLocalConfig = Object.values(localValues).some((value) => String(value || "").trim());
  if (hasLocalConfig) {
    return;
  }

  const syncValues = await chrome.storage.sync.get(TRANSLATION_STORAGE_KEYS);
  const hasSyncConfig = Object.values(syncValues).some((value) => String(value || "").trim());
  if (!hasSyncConfig) {
    return;
  }

  await chrome.storage.local.set(syncValues);
}

function normalizeCacheKey(text) {
  return text.replace(/\s+/g, " ").trim();
}

function buildConfigFromStored(stored) {
  return {
    apiKey: String(stored[STORAGE_KEYS.apiKey] || "").trim(),
    baseUrl: String(stored[STORAGE_KEYS.baseUrl] || "").trim(),
    model: String(stored[STORAGE_KEYS.model] || "").trim(),
    ttsProvider: normalizeTtsProvider(stored[STORAGE_KEYS.ttsProvider]),
    piperEndpoint: normalizePiperEndpoint(stored[STORAGE_KEYS.piperEndpoint]),
    piperVoice: String(stored[STORAGE_KEYS.piperVoice] || "").trim(),
    piperLengthScale: normalizeLengthScale(stored[STORAGE_KEYS.piperLengthScale]),
    piperFallback: normalizeBoolean(stored[STORAGE_KEYS.piperFallback], DEFAULT_TTS_CONFIG.piperFallback)
  };
}

function normalizeTtsProvider(value) {
  const provider = String(value || DEFAULT_TTS_CONFIG.ttsProvider).trim().toLowerCase();
  if (["piper", "browser", "off"].includes(provider)) {
    return provider;
  }

  return DEFAULT_TTS_CONFIG.ttsProvider;
}

function normalizePiperEndpoint(value) {
  const raw = String(value || DEFAULT_TTS_CONFIG.piperEndpoint).trim();
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol)) {
      return DEFAULT_TTS_CONFIG.piperEndpoint;
    }
    return url.toString().replace(/\/$/, "");
  } catch {
    return DEFAULT_TTS_CONFIG.piperEndpoint;
  }
}

function normalizeLengthScale(value) {
  const numberValue = Number(value || DEFAULT_TTS_CONFIG.piperLengthScale);
  if (!Number.isFinite(numberValue)) {
    return DEFAULT_TTS_CONFIG.piperLengthScale;
  }

  const clamped = Math.min(2, Math.max(0.5, numberValue));
  return String(clamped);
}

function normalizeBoolean(value, fallback) {
  if (typeof value === "boolean") {
    return value;
  }
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }

  return fallback;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function abortActiveRequestForTab(tabId, incomingRequestId) {
  const activeRequest = ACTIVE_REQUESTS_BY_TAB.get(tabId);
  if (!activeRequest) {
    return;
  }

  if (activeRequest.requestId === incomingRequestId) {
    return;
  }

  activeRequest.controller.abort();
  ACTIVE_REQUESTS_BY_TAB.delete(tabId);
}

function clearActiveRequestForTab(tabId, requestId, controller) {
  const activeRequest = ACTIVE_REQUESTS_BY_TAB.get(tabId);
  if (!activeRequest) {
    return;
  }

  if (activeRequest.requestId === requestId && activeRequest.controller === controller) {
    ACTIVE_REQUESTS_BY_TAB.delete(tabId);
  }
}

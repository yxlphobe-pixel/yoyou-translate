import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function readProjectFile(filePath) {
  return fs.readFileSync(path.join(rootDir, filePath), "utf8");
}

function createChromeMock(initialLocal = {}) {
  const localStore = { ...initialLocal };
  const syncStore = {};
  const storageListeners = [];

  function normalizeKeys(keys) {
    if (!keys) {
      return null;
    }
    return Array.isArray(keys) ? keys : [keys];
  }

  async function getFromStore(store, keys) {
    const normalized = normalizeKeys(keys);
    if (!normalized) {
      return { ...store };
    }

    const result = {};
    for (const key of normalized) {
      if (Object.prototype.hasOwnProperty.call(store, key)) {
        result[key] = store[key];
      }
    }
    return result;
  }

  async function setInStore(store, values, areaName) {
    const changes = {};
    for (const [key, value] of Object.entries(values)) {
      changes[key] = {
        oldValue: store[key],
        newValue: value
      };
      store[key] = value;
    }
    for (const listener of storageListeners) {
      listener(changes, areaName);
    }
  }

  async function removeFromStore(store, keys, areaName) {
    const normalized = normalizeKeys(keys) || Object.keys(store);
    const changes = {};
    for (const key of normalized) {
      changes[key] = {
        oldValue: store[key],
        newValue: undefined
      };
      delete store[key];
    }
    for (const listener of storageListeners) {
      listener(changes, areaName);
    }
  }

  return {
    localStore,
    chrome: {
      runtime: {
        lastError: null,
        onInstalled: {
          addListener() {}
        },
        onMessage: {
          addListener() {}
        },
        openOptionsPage() {}
      },
      storage: {
        local: {
          get: (keys) => getFromStore(localStore, keys),
          set: (values) => setInStore(localStore, values, "local"),
          remove: (keys) => removeFromStore(localStore, keys, "local")
        },
        sync: {
          get: (keys) => getFromStore(syncStore, keys),
          set: (values) => setInStore(syncStore, values, "sync"),
          remove: (keys) => removeFromStore(syncStore, keys, "sync")
        },
        onChanged: {
          addListener(listener) {
            storageListeners.push(listener);
          }
        }
      }
    }
  };
}

function createJsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "OK",
    headers: {
      get: () => "application/json"
    },
    json: async () => data,
    text: async () => JSON.stringify(data)
  };
}

function createAudioResponse(bytes) {
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    headers: {
      get: () => "audio/wav"
    },
    arrayBuffer: async () => arrayBuffer,
    text: async () => ""
  };
}

async function loadBackground(initialLocal, fetchImpl) {
  const { chrome, localStore } = createChromeMock(initialLocal);
  const context = {
    chrome,
    fetch: fetchImpl,
    console,
    URL,
    AbortController,
    Uint8Array,
    ArrayBuffer,
    Map,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Object,
    RegExp,
    Math,
    setTimeout,
    clearTimeout,
    btoa: (value) => Buffer.from(value, "binary").toString("base64")
  };

  vm.createContext(context);
  vm.runInContext(readProjectFile("background.js"), context, {
    filename: "background.js"
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { context, localStore };
}

const manifest = JSON.parse(readProjectFile("manifest.json"));
assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.version, "0.2.0");
assert.match(manifest.description, /TTS/);

const contentSource = readProjectFile("content.js");
assert.match(contentSource, /synthesize-tts/);
assert.match(contentSource, /speak-button/);

const fetchCalls = [];
const { context } = await loadBackground(
  {
    OPENAI_API_KEY: "test-key",
    OPENAI_BASE_URL: "https://api.example.test/v1",
    OPENAI_MODEL: "test-model",
    YOYO_TTS_PROVIDER: "piper",
    YOYO_PIPER_ENDPOINT: "http://127.0.0.1:5000",
    YOYO_PIPER_LENGTH_SCALE: "1",
    YOYO_PIPER_FALLBACK: true
  },
  async (url, options) => {
    fetchCalls.push({ url, options });
    if (String(url).includes("/chat/completions")) {
      return createJsonResponse({
        choices: [
          {
            message: {
              content: "你好，世界"
            }
          }
        ]
      });
    }

    if (String(url) === "http://127.0.0.1:5000") {
      return createAudioResponse(new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]));
    }

    throw new Error(`Unexpected URL ${url}`);
  }
);

assert.equal(
  context.buildChatCompletionsUrl("https://api.example.test/v1"),
  "https://api.example.test/v1/chat/completions"
);
assert.equal(
  context.buildChatCompletionsUrl("https://api.example.test/v1/chat/completions/"),
  "https://api.example.test/v1/chat/completions"
);

const translated = await context.handleTranslate("Hello world", 1, 1);
assert.equal(translated, "你好，世界");
const translationCall = fetchCalls.find((call) => String(call.url).includes("/chat/completions"));
assert.equal(JSON.parse(translationCall.options.body).model, "test-model");

const audioResult = await context.handleSynthesizeSpeech("Hello world");
assert.equal(audioResult.provider, "piper");
assert.match(audioResult.audioDataUrl, /^data:audio\/wav;base64,/);

const { context: fallbackContext } = await loadBackground(
  {
    YOYO_TTS_PROVIDER: "piper",
    YOYO_PIPER_ENDPOINT: "http://127.0.0.1:5000",
    YOYO_PIPER_FALLBACK: true
  },
  async () => {
    throw new Error("server offline");
  }
);
const fallbackResult = await fallbackContext.handleSynthesizeSpeech("Hello world");
assert.equal(fallbackResult.provider, "browser");
assert.equal(fallbackResult.fallback, true);

console.log("YOYO regression tests passed.");

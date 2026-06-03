import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const extensionDir = process.env.YOYO_EXTENSION_DIR
  ? path.resolve(process.env.YOYO_EXTENSION_DIR)
  : rootDir;
const chromePath =
  process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const useHeadless = process.env.YOYO_E2E_HEADLESS !== "0";

class CdpClient {
  constructor(webSocketDebuggerUrl) {
    this.nextId = 1;
    this.pending = new Map();
    this.socket = new WebSocket(webSocketDebuggerUrl);
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener("open", resolve, { once: true });
      this.socket.addEventListener("error", reject, { once: true });
    });
    this.socket.addEventListener("message", (event) => {
      const payload = JSON.parse(event.data);
      if (!payload.id) {
        return;
      }
      const pending = this.pending.get(payload.id);
      if (!pending) {
        return;
      }
      this.pending.delete(payload.id);
      if (payload.error) {
        pending.reject(new Error(payload.error.message));
      } else {
        pending.resolve(payload.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId;
    this.nextId += 1;
    const promise = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
    this.socket.send(JSON.stringify({ id, method, params }));
    return promise;
  }

  close() {
    this.socket.close();
  }
}

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve(server.address().port);
    });
  });
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status}`);
  }
  return response.json();
}

async function waitFor(fn, timeoutMs = 10000, intervalMs = 150) {
  const startedAt = Date.now();
  let lastError;
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const value = await fn();
      if (value) {
        return value;
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw lastError || new Error("Timed out waiting for condition.");
}

const fakeOpenAiServer = http.createServer(async (request, response) => {
  if (request.method !== "POST" || !request.url.endsWith("/v1/chat/completions")) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  for await (const _chunk of request) {
    // Consume request body.
  }

  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(
    JSON.stringify({
      choices: [
        {
          message: {
            content: "这是一个回归测试翻译。"
          }
        }
      ]
    })
  );
});

const pageServer = http.createServer((request, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(`<!doctype html>
    <html>
      <head><title>YOYO Extension E2E</title></head>
      <body>
        <main style="padding: 80px; font-family: sans-serif;">
          <p id="sample">Hello from YOYO extension regression testing.</p>
        </main>
      </body>
    </html>`);
});

let fakePiperRequests = 0;
const silentWav = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45,
  0x66, 0x6d, 0x74, 0x20, 0x10, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00,
  0x44, 0xac, 0x00, 0x00, 0x88, 0x58, 0x01, 0x00, 0x02, 0x00, 0x10, 0x00,
  0x64, 0x61, 0x74, 0x61, 0x00, 0x00, 0x00, 0x00
]);
const fakePiperServer = http.createServer(async (request, response) => {
  if (request.method !== "POST") {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  for await (const _chunk of request) {
    // Consume request body.
  }

  fakePiperRequests += 1;
  response.writeHead(200, { "Content-Type": "audio/wav" });
  response.end(silentWav);
});

const fakeOpenAiPort = await listen(fakeOpenAiServer);
const pagePort = await listen(pageServer);
const fakePiperPort = await listen(fakePiperServer);
const remoteDebuggingPort = 9300 + Math.floor(Math.random() * 500);
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "yoyo-chrome-"));
const chromeArgs = [
  `--user-data-dir=${userDataDir}`,
  `--remote-debugging-port=${remoteDebuggingPort}`,
  `--load-extension=${extensionDir}`,
  "--enable-unsafe-extension-debugging",
  "--disable-features=DisableLoadExtensionCommandLineSwitch",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-popup-blocking",
  "--disable-gpu",
  `http://127.0.0.1:${pagePort}/`
];
if (useHeadless) {
  chromeArgs.splice(chromeArgs.length - 1, 0, "--headless=new");
}

const chrome = spawn(chromePath, chromeArgs, {
  stdio: ["ignore", "pipe", "pipe"]
});

let serviceWorkerClient;
let pageClient;
let chromeStderr = "";
let chromeStdout = "";
try {
  chrome.stderr.on("data", (chunk) => {
    chromeStderr += chunk.toString();
  });
  chrome.stdout.on("data", (chunk) => {
    chromeStdout += chunk.toString();
  });
  try {
    await waitFor(async () => {
      if (chrome.exitCode !== null) {
        throw new Error(`Chrome exited with code ${chrome.exitCode}.`);
      }
      return fetchJson(`http://127.0.0.1:${remoteDebuggingPort}/json/version`);
    }, 15000);
  } catch (error) {
    throw new Error(
      `Chrome CDP endpoint did not start: ${error.message}\nSTDOUT:\n${chromeStdout}\nSTDERR:\n${chromeStderr}`
    );
  }

  const serviceWorkerTarget = await waitFor(async () => {
    const targets = await fetchJson(`http://127.0.0.1:${remoteDebuggingPort}/json/list`);
    const backgroundTargets = targets.filter(
      (target) => target.type === "service_worker" && target.url.endsWith("/background.js")
    );
    for (const target of backgroundTargets) {
      const client = new CdpClient(target.webSocketDebuggerUrl);
      try {
        const manifestName = await client.send("Runtime.evaluate", {
          expression: `chrome.runtime.getManifest().name`,
          returnByValue: true
        });
        if (manifestName.result.value === "YOYO") {
          return target;
        }
      } catch {
        // Ignore non-YOYO extension targets.
      } finally {
        client.close();
      }
    }
    return null;
  }, 15000);
  serviceWorkerClient = new CdpClient(serviceWorkerTarget.webSocketDebuggerUrl);
  await serviceWorkerClient.send("Runtime.evaluate", {
    expression: `chrome.storage.local.set(${JSON.stringify({
      OPENAI_API_KEY: "test-key",
      OPENAI_BASE_URL: `http://127.0.0.1:${fakeOpenAiPort}/v1`,
      OPENAI_MODEL: "test-model",
      YOYO_TTS_PROVIDER: "piper",
      YOYO_PIPER_ENDPOINT: `http://127.0.0.1:${fakePiperPort}`,
      YOYO_PIPER_LENGTH_SCALE: "1",
      YOYO_PIPER_FALLBACK: true
    })})`,
    awaitPromise: true
  });

  const pageTarget = await waitFor(async () => {
    const targets = await fetchJson(`http://127.0.0.1:${remoteDebuggingPort}/json/list`);
    return targets.find((target) => target.type === "page" && target.url.includes(`:${pagePort}/`));
  }, 15000);
  pageClient = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await pageClient.send("Page.enable");
  await pageClient.send("Page.reload", { ignoreCache: true });
  await waitFor(async () => {
    const readyState = await pageClient.send("Runtime.evaluate", {
      expression: `document.readyState`,
      returnByValue: true
    });
    return readyState.result.value === "complete";
  }, 10000);
  try {
    await waitFor(async () => {
      const result = await pageClient.send("Runtime.evaluate", {
        expression: `(() => {
          for (const element of document.querySelectorAll("*")) {
            if (element.shadowRoot?.querySelector(".card")) {
              return true;
            }
          }
          return false;
        })()`,
        returnByValue: true
      });
      return result.result.value;
    }, 10000);
  } catch (error) {
    const targets = await fetchJson(`http://127.0.0.1:${remoteDebuggingPort}/json/list`);
    const pageInfo = await pageClient.send("Runtime.evaluate", {
      expression: `({ href: location.href, readyState: document.readyState, bodyText: document.body.textContent })`,
      returnByValue: true
    });
    throw new Error(
      `YOYO content script was not injected: ${error.message}\nTargets:\n${JSON.stringify(
        targets,
        null,
        2
      )}\nPage:\n${JSON.stringify(pageInfo.result.value, null, 2)}`
    );
  }

  const selectedText = await pageClient.send("Runtime.evaluate", {
    expression: `(() => {
      const node = document.getElementById("sample").firstChild;
      const range = document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, node.textContent.length);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, view: window }));
      return selection.toString();
    })()`,
    returnByValue: true
  });
  assert.equal(selectedText.result.value, "Hello from YOYO extension regression testing.");

  const overlay = await waitFor(async () => {
    const result = await pageClient.send("Runtime.evaluate", {
      expression: `(() => {
        for (const element of document.querySelectorAll("*")) {
          if (!element.shadowRoot) {
            continue;
          }
          const card = element.shadowRoot.querySelector(".card");
          if (!card) {
            continue;
          }
          return {
            text: card.textContent,
            hasSpeakButton: Boolean(element.shadowRoot.querySelector(".speak-button")),
            source: element.shadowRoot.querySelector(".source")?.textContent || "",
            result: element.shadowRoot.querySelector(".result")?.textContent || ""
          };
        }
        return null;
      })()`,
      returnByValue: true
    });
    return result.result.value?.result?.includes("回归测试") ? result.result.value : null;
  }, 15000);

  assert.equal(overlay.hasSpeakButton, true);
  assert.equal(overlay.source, "Hello from YOYO extension regression testing.");
  assert.equal(overlay.result, "这是一个回归测试翻译。");

  const buttonRect = await pageClient.send("Runtime.evaluate", {
    expression: `(() => {
      for (const element of document.querySelectorAll("*")) {
        const button = element.shadowRoot?.querySelector(".speak-button");
        if (button) {
          const rect = button.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
      return null;
    })()`,
    returnByValue: true
  });
  assert.ok(buttonRect.result.value);
  await pageClient.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: buttonRect.result.value.x,
    y: buttonRect.result.value.y,
    button: "left",
    clickCount: 1
  });
  await pageClient.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: buttonRect.result.value.x,
    y: buttonRect.result.value.y,
    button: "left",
    clickCount: 1
  });
  await waitFor(() => fakePiperRequests > 0, 10000);

  console.log("YOYO extension E2E passed.");
} finally {
  pageClient?.close();
  serviceWorkerClient?.close();
  chrome.kill("SIGTERM");
  await new Promise((resolve) => {
    if (chrome.exitCode !== null) {
      resolve();
      return;
    }
    chrome.once("exit", resolve);
    setTimeout(resolve, 1000);
  });
  fakeOpenAiServer.close();
  pageServer.close();
  fakePiperServer.close();
  fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

const summaryNode = document.getElementById("summary");
const openSettingsButton = document.getElementById("open-settings");

init();

openSettingsButton.addEventListener("click", async () => {
  await chrome.runtime.openOptionsPage();
  window.close();
});

async function init() {
  const response = await chrome.runtime.sendMessage({ type: "get-config-status" });
  if (!response?.ok) {
    summaryNode.textContent = "无法读取配置状态。";
    return;
  }

  if (!response.configured) {
    summaryNode.textContent = "首次使用请先填写 OPENAI_API_KEY、OPENAI_BASE_URL 和 OPENAI_MODEL。";
    return;
  }

  const model = response.config?.model || "unknown";
  const baseUrl = response.config?.baseUrl || "";
  const ttsProvider = response.config?.ttsProvider || "piper";
  const ttsLabel = {
    piper: "Piper local HTTP",
    browser: "Browser TTS",
    off: "已关闭"
  }[ttsProvider] || ttsProvider;
  summaryNode.textContent = `已配置模型 ${model}。回到网页选中英文即可翻译，点击浮层喇叭按钮可播放英语原文。翻译接口：${baseUrl}。TTS：${ttsLabel}`;
}

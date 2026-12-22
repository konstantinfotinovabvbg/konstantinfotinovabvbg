const DB_NAME = "ScreenAIAgentWebDB";
const DB_VERSION = 1;
const STORE_NAME = "steps";
const QUOTA_STORAGE_KEY = "screen_ai_web_quota_v1";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "step" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveStepToDB(record) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllStepsFromDB() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result || []).sort((a, b) => a.step - b.step));
    req.onerror = () => reject(req.error);
  });
}

export async function getNextStepFromDB() {
  const all = await getAllStepsFromDB();
  if (!all.length) return 1;
  return (all[all.length - 1].step || 0) + 1;
}

export async function pickSaveDirectory() {
  if (!("showDirectoryPicker" in window)) {
    throw new Error("Този браузър не поддържа директен запис в папка (ползвайте Chrome или Edge).");
  }
  return await window.showDirectoryPicker({ mode: "readwrite" });
}

export async function saveStepToDiskFolder(dirHandle, { step, ts, modelId, presetLabel, pngBlob, answerText }) {
  if (!dirHandle) return false;
  const pad = String(step).padStart(4, "0");
  const screenshotsDir = await dirHandle.getDirectoryHandle("screenshots", { create: true });
  const answersDir = await dirHandle.getDirectoryHandle("answers", { create: true });

  const imgName = `step_${pad}_${ts}.png`;
  const imgHandle = await screenshotsDir.getFileHandle(imgName, { create: true });
  const imgStream = await imgHandle.createWritable();
  await imgStream.write(pngBlob);
  await imgStream.close();

  const txtName = `step_${pad}_${ts}.txt`;
  const txtHandle = await answersDir.getFileHandle(txtName, { create: true });
  const txtStream = await txtHandle.createWritable();
  const content =
    `Стъпка: #${pad}\nДата/Час: ${ts}\nПрофил: ${presetLabel}\nМодел: ${modelId}\nСнимка: ${imgName}\n` +
    `${"-".repeat(50)}\n${answerText}\n`;
  await txtStream.write(content);
  await txtStream.close();
  return true;
}

export class QuotaStore {
  constructor() {
    this.data = this._load();
  }
  _today() {
    return new Date().toISOString().slice(0, 10);
  }
  _load() {
    const today = this._today();
    try {
      const raw = localStorage.getItem(QUOTA_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.date === today) return parsed;
      }
    } catch (_) {}
    return { date: today, total: 0, errors429: 0, byModel: {} };
  }
  _save() {
    try { localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(this.data)); } catch (_) {}
  }
  _rollDay() {
    const today = this._today();
    if (this.data.date !== today) {
      this.data = { date: today, total: 0, errors429: 0, byModel: {} };
    }
  }
  record(modelId, is429) {
    this._rollDay();
    const m = (this.data.byModel[modelId] ||= { ok: 0, e429: 0 });
    if (is429) {
      this.data.errors429 += 1;
      m.e429 += 1;
    } else {
      this.data.total += 1;
      m.ok += 1;
    }
    this._save();
  }
  summaryText() {
    this._rollDay();
    return `📊 Днес: ${this.data.total} (429: ${this.data.errors429})`;
  }
  detailedText() {
    this._rollDay();
    const lines = [
      `Дата: ${this.data.date}`,
      `Успешни заявки: ${this.data.total}`,
      `Лимити (429): ${this.data.errors429}`,
      "------------------------------------"
    ];
    for (const [id, st] of Object.entries(this.data.byModel)) {
      lines.push(`• ${id}: ${st.ok} OK / ${st.e429} (429)`);
    }
    if (!Object.keys(this.data.byModel).length) lines.push("Все още няма заявки днес.");
    return lines.join("\n");
  }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function exportHtmlReport() {
  const steps = await getAllStepsFromDB();
  if (!steps.length) return false;
  const ts = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const cards = steps.map((s) => `
    <div class="card">
      <div class="meta">Стъпка #${String(s.step).padStart(4, "0")} &bull; ${escapeHtml(s.timestamp)} &bull; <b>${escapeHtml(s.model)}</b></div>
      ${s.imageDataUrl ? `<div class="img-wrap"><img src="${s.imageDataUrl}" /></div>` : ""}
      <div class="answer">${escapeHtml(s.answer).replace(/\n/g, "<br>")}</div>
    </div>`).join("\n");

  const doc = `<!DOCTYPE html><html lang="bg"><head><meta charset="UTF-8"><title>Screen AI Report</title>
  <style>
    body{font-family:Segoe UI,sans-serif;background:#f4f6f9;color:#1f2937;margin:24px;}
    h1{color:#1e3a8a;}.card{background:#fff;border:1px solid #d1d5db;border-radius:10px;padding:16px;margin-bottom:16px;page-break-inside:avoid;}
    .meta{font-size:13px;color:#4b5563;margin-bottom:8px;}.img-wrap img{max-width:100%;max-height:360px;border-radius:6px;border:1px solid #e5e7eb;}
    .answer{margin-top:10px;padding:12px;background:#f0fdf4;border-left:4px solid #16a34a;font-size:14px;}
  </style></head><body><h1>Screen AI Agent — Отчет (${ts})</h1>${cards}</body></html>`;

  triggerDownload(new Blob([doc], { type: "text/html;charset=utf-8" }), `ScreenAI_Report_${ts}.html`);
  return true;
}

export async function exportMarkdownReport() {
  const steps = await getAllStepsFromDB();
  if (!steps.length) return false;
  const ts = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const lines = [`# Screen AI Agent — Отчет (${ts})\n`];
  for (const s of steps) {
    lines.push(`## Стъпка #${String(s.step).padStart(4, "0")} (${s.timestamp}) — \`${s.model}\`\n`);
    lines.push(`**Отговор:**\n\n${s.answer}\n\n---\n`);
  }
  triggerDownload(new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }), `ScreenAI_Report_${ts}.md`);
  return true;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBlob(filesMap) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, content] of Object.entries(filesMap)) {
    const nameBytes = enc.encode(name);
    const dataBytes = enc.encode(content);
    const crc = crc32(dataBytes);

    const lfh = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(lfh.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(4, 20, true);
    ldv.setUint16(6, 0x0800, true);
    ldv.setUint16(8, 0, true);
    ldv.setUint16(10, 0x5421, true);
    ldv.setUint16(12, 0x5821, true);
    ldv.setUint32(14, crc, true);
    ldv.setUint32(18, dataBytes.length, true);
    ldv.setUint32(22, dataBytes.length, true);
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(cdh.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, 0, true);
    cdv.setUint16(12, 0x5421, true);
    cdv.setUint16(14, 0x5821, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, dataBytes.length, true);
    cdv.setUint32(24, dataBytes.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, dataBytes);
    centralParts.push(cdh);
    offset += lfh.length + dataBytes.length;
  }

  const cdSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  const count = Object.keys(filesMap).length;
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, count, true);
  edv.setUint16(10, count, true);
  edv.setUint32(12, cdSize, true);
  edv.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, eocd], { type: "application/zip" });
}

export function downloadExtensionInstallerZip() {
  const manifestJson = JSON.stringify({
    manifest_version: 3,
    name: "Screen AI Agent — Обединен Жив маркер",
    version: "2.0.1",
    description: "Обединен видим Жив маркер за избор на област, единично/слепено заснемане и отговори.",
    permissions: ["activeTab", "scripting", "storage", "tabs"],
    host_permissions: ["<all_urls>", "http://127.0.0.1/*", "ws://127.0.0.1/*"],
    background: { service_worker: "background.js" },
    action: { default_popup: "popup.html" },
    content_scripts: [{
      matches: ["<all_urls>"],
      js: ["content.js"],
      all_frames: true,
      run_at: "document_idle"
    }]
  }, null, 2);

  const popupHtml = `<!DOCTYPE html><html lang="bg"><head><meta charset="UTF-8"><style>
body{width:295px;margin:0;padding:12px;background:#181825;color:#CDD6F4;font-family:Segoe UI,sans-serif;font-size:13px;}
.t{font-size:14px;font-weight:bold;color:#89B4FA;margin-bottom:8px;}
.s{background:#242436;padding:8px;border-radius:6px;margin-bottom:10px;line-height:1.4;}
button{width:100%;padding:8px;margin-bottom:7px;border:none;border-radius:6px;font-weight:bold;cursor:pointer;font-size:12px;}
.b0{background:#A6E3A1;color:#11111B;}.b1{background:#74C7EC;color:#11111B;}.b2{background:#F9E2AF;color:#11111B;}.b3{background:#313244;color:#CDD6F4;}
.p{background:#11111B;border:1px solid #313244;border-radius:6px;padding:8px;max-height:90px;overflow-y:auto;font-size:12px;color:#A6E3A1;white-space:pre-wrap;}
</style></head><body>
<div class="t">Screen AI — Жив маркер</div>
<div class="s" id="statusBox">Проверка...</div>
<button class="b0" id="markerBtn">👁 Отвори / Скрий Жив маркер</button>
<button class="b1" id="pickBtn">🎯 Избери конкретно поле</button>
<button class="b2" id="injectBtn">📋 Постави последния отговор</button>
<button class="b3" id="clearBtn">🔓 Освободи полето</button>
<div class="p" id="previewBox">Няма получен отговор.</div>
<script src="popup.js"></script></body></html>`;

  const popupJs = `function render(data){
  const t = data.targetInfo;
  const mode = data.webTabId ? "🟢 Свързан с Web App" : (data.wsConnected ? "🟢 Свързан с Desktop" : "🟡 Самостоятелен режим");
  const fld = t && t.label ? (t.locked ? "🔒 Поле: " + t.label : "👁 Последно: " + t.label) : "Ползвайте 👁 Жив маркер";
  document.getElementById("statusBox").innerHTML = mode + "<br>" + fld;
  document.getElementById("previewBox").textContent = data.lastAnswer || "Няма получен отговор.";
}
function showErr(msg){
  const box = document.getElementById("statusBox");
  box.style.color = "#F38BA8";
  box.textContent = "⚠ " + msg;
}
document.addEventListener("DOMContentLoaded", () => {
  chrome.runtime.sendMessage({ type: "GET_STATUS" }, (res) => render(res || {}));
  document.getElementById("markerBtn").onclick = () => {
    chrome.runtime.sendMessage({ type: "TOGGLE_PAGE_MARKER" }, (res) => {
      if (chrome.runtime.lastError) { showErr(chrome.runtime.lastError.message); return; }
      if (res && !res.ok) { showErr(res.error || "Не може да се отвори на тази страница."); return; }
      window.close();
    });
  };
  document.getElementById("pickBtn").onclick = () => {
    chrome.runtime.sendMessage({ type: "START_PICKER" }, (res) => {
      if (res && !res.ok) { showErr(res.error || "Отворете уеб страница."); return; }
      window.close();
    });
  };
  document.getElementById("injectBtn").onclick = () => chrome.runtime.sendMessage({ type: "INJECT_LAST" }, () => window.close());
  document.getElementById("clearBtn").onclick = () => chrome.runtime.sendMessage({ type: "CLEAR_TARGET" }, () => chrome.runtime.sendMessage({ type: "GET_STATUS" }, (res) => render(res || {})));
});`;

  const backgroundJs = `const HEALTH_URL = "http://127.0.0.1:8766/health";
const WS_URL = "ws://127.0.0.1:8765";
let ws = null;
let targetFrame = { tabId: null, frameId: 0, locked: false, label: "" };

async function tryConnectDesktop() {
  if (ws && ws.readyState === WebSocket.OPEN) return true;
  try {
    const r = await fetch(HEALTH_URL, { cache: "no-store" });
    if (!r.ok) return false;
    ws = new WebSocket(WS_URL);
    ws.onclose = () => { ws = null; };
    return true;
  } catch (_) { return false; }
}

async function sendToTabEnsureInjected(tab, msg) {
  if (!tab || !tab.id) return { ok: false, error: "Няма активен таб." };
  const url = String(tab.url || "");
  if (/^(chrome|edge|about|chrome-extension|extension):/i.test(url)) {
    return { ok: false, error: "Отворете уеб страница (не страница с настройки)." };
  }
  if (url.startsWith("file://")) {
    try {
      await chrome.tabs.sendMessage(tab.id, msg, { frameId: 0 });
      return { ok: true };
    } catch (_) {
      return { ok: false, error: "За file:// включете 'Allow access to file URLs' в Details на разширението или ползвайте http://localhost:8080" };
    }
  }
  try {
    await chrome.tabs.sendMessage(tab.id, msg, { frameId: 0 });
    return { ok: true };
  } catch (_) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, files: ["content.js"] });
      await chrome.tabs.sendMessage(tab.id, msg, { frameId: 0 });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: "Презаредете страницата (F5): " + err.message };
    }
  }
}

async function forwardToTarget(type, payload, excludeTabId = null) {
  if (targetFrame.tabId === null) {
    const stored = await chrome.storage.local.get(["targetInfo"]);
    if (stored?.targetInfo?.tabId != null) targetFrame = stored.targetInfo;
  }
  if (targetFrame.tabId !== null && targetFrame.tabId !== excludeTabId) {
    try {
      const res = await chrome.tabs.sendMessage(targetFrame.tabId, { type, ...payload }, { frameId: targetFrame.frameId });
      if (res && res.ok) return true;
    } catch (_) {}
  }
  const tabs = await chrome.tabs.query({ lastFocusedWindow: true });
  const fallbackTab = tabs.find((t) => t.active && t.id !== excludeTabId)
    || tabs.find((t) => t.id !== excludeTabId && !String(t.url || "").startsWith("edge://") && !String(t.url || "").startsWith("chrome://"));
  if (!fallbackTab) return false;
  try {
    await chrome.tabs.sendMessage(fallbackTab.id, { type, ...payload });
    return true;
  } catch (_) { return false; }
}

async function callGeminiDirect(base64Png) {
  const { syncedSettings } = await chrome.storage.local.get(["syncedSettings"]);
  const cfg = syncedSettings || {};
  if (!cfg.apiKey) throw new Error("Отворете Screen AI Web App таба или въведете API Key там.");

  const modelId = cfg.visionModel || "gemini-3.8-flash";
  const prompt = "Разгледай изображението. Върни СТРОГО валиден JSON: {\\"kind\\":\\"choice\\" или \\"text\\", \\"answer\\":\\"кратък точен отговор\\", \\"targets\\":[{\\"label\\":\\"текст на верния отговор\\", \\"box_2d\\":[ymin,xmin,ymax,xmax]}]}. Ако е избор, сложи в targets всяка вярна опция (0..1000).";
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelId) + ":generateContent?key=" + encodeURIComponent(cfg.apiKey);
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: "image/png", data: base64Png } }] }] })
  });
  if (!res.ok) throw new Error("API HTTP " + res.status);
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const raw = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("\\n").trim();
  const m = raw.match(/\\{[\\s\\S]*\\}/);
  let parsed = { kind: "text", answer: raw, targets: [], fields: [] };
  if (m) { try { parsed = { kind: "text", targets: [], fields: [], ...JSON.parse(m[0]) }; } catch (_) {} }
  return { parsed, modelId };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "GET_STATUS") {
    tryConnectDesktop().then((ok) => {
      chrome.storage.local.get(["lastAnswer", "targetInfo", "webAppTabId"], (d) => {
        sendResponse({ wsConnected: ok, webTabId: d.webAppTabId || null, targetInfo: d.targetInfo || targetFrame, lastAnswer: d.lastAnswer || "" });
      });
    });
    return true;
  }

  if (msg.type === "REGISTER_WEB_APP") {
    chrome.storage.local.set({ webAppTabId: sender.tab?.id || null });
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "SYNC_SETTINGS") {
    chrome.storage.local.set({ syncedSettings: msg.settings, webAppTabId: sender.tab?.id || null });
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "ACTIVE_TARGET_SET") {
    targetFrame = { tabId: sender.tab?.id ?? null, frameId: sender.frameId ?? 0, locked: !!msg.locked, label: msg.label || "" };
    chrome.storage.local.set({ targetInfo: targetFrame });
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "CLEAR_TARGET") {
    targetFrame = { tabId: null, frameId: 0, locked: false, label: "" };
    chrome.storage.local.set({ targetInfo: targetFrame });
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) chrome.tabs.sendMessage(tabs[0].id, { type: "CLEAR_LOCKED_ELEMENT" }).catch(() => {});
    });
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "TOGGLE_PAGE_MARKER") {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }, async (tabs) => {
      const res = await sendToTabEnsureInjected(tabs[0], { type: "TOGGLE_PAGE_MARKER" });
      sendResponse(res);
    });
    return true;
  }

  if (msg.type === "START_PICKER") {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }, async (tabs) => {
      const res = await sendToTabEnsureInjected(tabs[0], { type: "START_PICKER" });
      sendResponse(res);
    });
    return true;
  }

  if (msg.type === "CAPTURE_VISIBLE_TAB") {
    chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: "png" }, (dataUrl) => {
      if (chrome.runtime.lastError || !dataUrl) {
        sendResponse({ ok: false, error: chrome.runtime.lastError?.message || "Capture failed" });
      } else {
        sendResponse({ ok: true, dataUrl });
      }
    });
    return true;
  }

  if (msg.type === "PROCESS_MARKER_IMAGE") {
    (async () => {
      const { webAppTabId } = await chrome.storage.local.get(["webAppTabId"]);
      const targetTabId = sender.tab?.id;
      const targetFrameId = sender.frameId ?? 0;

      if (webAppTabId && webAppTabId !== targetTabId) {
        try {
          await chrome.tabs.sendMessage(webAppTabId, {
            type: "FWD_TO_WEB_APP",
            base64: msg.base64,
            dataUrl: msg.dataUrl,
            targetTabId,
            targetFrameId,
            markerRect: msg.markerRect
          }, { frameId: 0 });
          sendResponse({ ok: true, via: "webapp" });
          return;
        } catch (_) {
          chrome.storage.local.set({ webAppTabId: null });
        }
      }

      try {
        const { parsed, modelId } = await callGeminiDirect(msg.base64);
        await chrome.storage.local.set({ lastAnswer: parsed.answer });
        await chrome.tabs.sendMessage(targetTabId, {
          type: "SHOW_MARKER_RESULT",
          parsed,
          modelId,
          markerRect: msg.markerRect
        }, { frameId: targetFrameId });
        sendResponse({ ok: true, via: "direct" });
      } catch (err) {
        await chrome.tabs.sendMessage(targetTabId, {
          type: "SHOW_MARKER_ERROR",
          error: err.message
        }, { frameId: targetFrameId }).catch(() => {});
        sendResponse({ ok: false, error: err.message });
      }
    })();
    return true;
  }

  if (msg.type === "WEB_LIVE_MARKER_RESULT") {
    chrome.storage.local.set({ lastAnswer: msg.parsed?.answer || "" });
    if (msg.targetTabId) {
      chrome.tabs.sendMessage(msg.targetTabId, {
        type: "SHOW_MARKER_RESULT",
        parsed: msg.parsed,
        modelId: msg.modelId,
        markerRect: msg.markerRect
      }, { frameId: msg.targetFrameId || 0 }).catch(() => {});
    }
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "WEB_INJECT_ANSWER") {
    chrome.storage.local.set({ lastAnswer: msg.answer });
    forwardToTarget("INJECT_ANSWER", { answer: msg.answer, pressEnter: !!msg.pressEnter }, sender.tab?.id).then((ok) => sendResponse({ ok }));
    return true;
  }
  if (msg.type === "WEB_INJECT_FORM") {
    forwardToTarget("INJECT_FORM", { fields: msg.fields || [] }, sender.tab?.id).then((ok) => sendResponse({ ok }));
    return true;
  }
  if (msg.type === "WEB_HIGHLIGHT_MATCHES") {
    forwardToTarget("HIGHLIGHT_MATCHES", { answers: msg.answers || [] }, sender.tab?.id).then((ok) => sendResponse({ ok }));
    return true;
  }
  if (msg.type === "INJECT_LAST") {
    chrome.storage.local.get(["lastAnswer"], async (d) => {
      if (d.lastAnswer) await forwardToTarget("INJECT_ANSWER", { answer: d.lastAnswer, pressEnter: false });
      sendResponse({ ok: !!d.lastAnswer });
    });
    return true;
  }
});`;

  const contentJs = `(() => {
  if (window.__SCREEN_AI_CONTENT_LOADED__) return;
  window.__SCREEN_AI_CONTENT_LOADED__ = true;

  let lockedEl = null, lastEl = null, picker = false, hovered = null, prevOut = "", badge = null;
  let markerWrap = null, markerInner = null, hudEl = null, hudTimer = null;
  let stitchFrames = [], stitchBtn = null, lastMarkerRect = null;
  const markEls = [];

  function isEdit(el) {
    if (!el || el.nodeType !== 1) return false;
    const t = el.tagName.toLowerCase();
    if (t === "textarea" || t === "select") return !el.disabled && !el.readOnly;
    if (t === "input") return !["hidden","submit","button","reset","file","image"].includes((el.type||"text").toLowerCase()) && !el.disabled && !el.readOnly;
    return el.isContentEditable || el.getAttribute("role") === "textbox";
  }

  function findEdit(el) {
    if (!el) return null;
    if (isEdit(el)) return el;
    return el.querySelector?.("input,textarea,select,[contenteditable='true'],[role='textbox']") || el.closest?.("input,textarea,select,[contenteditable='true'],[role='textbox']");
  }

  function toast(txt, col = "#00E5FF") {
    const d = document.createElement("div");
    d.textContent = txt;
    Object.assign(d.style, { position:"fixed", bottom:"20px", right:"20px", zIndex:"2147483647", background:"#181825", color:col, border:"2px solid "+col, borderRadius:"8px", padding:"10px 14px", fontFamily:"Segoe UI,sans-serif", fontSize:"13px", fontWeight:"bold", pointerEvents:"none" });
    (document.body || document.documentElement).appendChild(d);
    setTimeout(() => d.remove(), 2600);
  }

  function inject(el, text) {
    if (!el) return false;
    el.focus();
    const tag = el.tagName.toLowerCase();
    if (tag === "select") {
      const v = String(text).trim().toLowerCase();
      for (const o of el.options) {
        if (o.value.toLowerCase() === v || o.text.trim().toLowerCase().includes(v)) {
          el.value = o.value; el.dispatchEvent(new Event("change", { bubbles: true })); return true;
        }
      }
      return false;
    }
    if (tag === "input" || tag === "textarea") {
      const proto = tag === "input" ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, "value");
      if (desc?.set) desc.set.call(el, text); else el.value = text;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      el.innerText = text;
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text }));
    }
    return true;
  }

  function clearPageMarks() {
    while (markEls.length) {
      const m = markEls.pop();
      try { m.el.style.outline = m.prevOut; m.el.style.borderBottom = m.prevBot; } catch (_) {}
      try { m.badge?.remove(); } catch (_) {}
    }
  }

  function showHudNearMarker(text, rect) {
    if (hudTimer) clearTimeout(hudTimer);
    if (hudEl) hudEl.remove();
    hudEl = document.createElement("div");
    Object.assign(hudEl.style, {
      position:"fixed", zIndex:"2147483646", background:"rgba(11,15,25,0.93)", color:"#F8FAFC",
      border:"2px solid #00E5FF", borderRadius:"10px", padding:"10px 14px", maxWidth:"300px",
      fontFamily:"Segoe UI,sans-serif", fontSize:"14px", fontWeight:"bold", lineHeight:"1.4",
      boxShadow:"0 10px 28px rgba(0,0,0,0.5)", cursor:"pointer"
    });
    hudEl.innerHTML = "<div style='font-size:11px;color:#00E5FF;margin-bottom:4px;'>💡 Отговор (10 сек)</div>" +
      String(text).replace(/</g,"&lt;").replace(/\\n/g,"<br>");
    (document.body || document.documentElement).appendChild(hudEl);
    const hw = hudEl.offsetWidth || 280;
    const left = (rect && rect.left - hw - 12 >= 8) ? (rect.left - hw - 12) : Math.max(8, (rect?.left || 16));
    const top = Math.max(8, rect ? rect.top : 16);
    hudEl.style.left = left + "px";
    hudEl.style.top = top + "px";
    hudEl.onclick = () => { hudEl?.remove(); hudEl = null; };
    hudTimer = setTimeout(() => { hudEl?.remove(); hudEl = null; }, 10000);
  }

  function markElementGreen(el, label, isFirst) {
    const prevOut = el.style.outline, prevBot = el.style.borderBottom;
    el.style.outline = "3px solid #00FF88";
    el.style.borderBottom = "4px solid #00FF88";
    if (isFirst) {
      try { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.focus?.(); } catch (_) {}
    }
    const r = el.getBoundingClientRect();
    const b = document.createElement("div");
    b.textContent = label;
    Object.assign(b.style, {
      position:"fixed", left:Math.max(4, r.left - 4) + "px", top:Math.max(4, r.top - 22) + "px",
      zIndex:"2147483645", background:"#00FF88", color:"#0B0F19", padding:"2px 7px",
      borderRadius:"4px", fontSize:"11px", fontWeight:"bold", fontFamily:"Segoe UI,sans-serif", pointerEvents:"none"
    });
    (document.body || document.documentElement).appendChild(b);
    markEls.push({ el, prevOut, prevBot, badge: b });
  }

  function highlightMatches(answers, targets, rect) {
    clearPageMarks();
    let count = 0;
    if (targets?.length && rect?.width > 0 && rect?.height > 0) {
      for (const t of targets) {
        if (!Array.isArray(t.box_2d)) continue;
        const [ymin, xmin, ymax, xmax] = t.box_2d;
        const vx = rect.left + ((xmin + xmax) / 2000) * rect.width;
        const vy = rect.top + ((ymin + ymax) / 2000) * rect.height;
        const els = document.elementsFromPoint(vx, vy).filter((e) => !e.closest("#screen-ai-marker-wrap"));
        const target = els.find((e) => e.tagName === "LABEL" || e.tagName === "BUTTON" || e.getAttribute("role") === "radio" || e.getAttribute("role") === "checkbox") || els[0];
        if (target && !markEls.some((m) => m.el === target)) {
          count++;
          markElementGreen(target, count === 1 ? "👆 1" : "✓" + count, count === 1);
        }
      }
    }
    if (count === 0 && answers?.length) {
      const candidates = Array.from(document.querySelectorAll("label, button, li, [role='radio'], [role='checkbox'], [role='option'], div, span"));
      for (const ans of answers) {
        const norm = String(ans).trim().toLowerCase();
        if (!norm) continue;
        for (const el of candidates) {
          if (el.closest("#screen-ai-marker-wrap") || el.children.length > 4) continue;
          const txt = (el.innerText || "").trim().toLowerCase();
          if (txt && (txt === norm || (txt.length < 120 && txt.includes(norm)))) {
            count++;
            markElementGreen(el, count === 1 ? "👆 1" : "✓" + count, count === 1);
            break;
          }
        }
      }
    }
    if (count) setTimeout(clearPageMarks, 10000);
    return count > 0;
  }

  async function captureMarkerRegion() {
    if (!markerWrap || !markerInner) return null;
    const rect = markerInner.getBoundingClientRect();
    lastMarkerRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    markerWrap.style.visibility = "hidden";
    await new Promise((r) => setTimeout(r, 60));
    const cap = await chrome.runtime.sendMessage({ type: "CAPTURE_VISIBLE_TAB" });
    markerWrap.style.visibility = "visible";
    if (!cap || !cap.ok) { toast("❌ Грешка при заснемане", "#F38BA8"); return null; }

    return await new Promise((resolve) => {
      const im = new Image();
      im.onload = () => {
        const scale = im.naturalWidth / window.innerWidth;
        const c = document.createElement("canvas");
        c.width = Math.max(10, Math.round(rect.width * scale));
        c.height = Math.max(10, Math.round(rect.height * scale));
        c.getContext("2d").drawImage(im, Math.round(rect.left * scale), Math.round(rect.top * scale), c.width, c.height, 0, 0, c.width, c.height);
        const dataUrl = c.toDataURL("image/png");
        resolve({ dataUrl, base64: dataUrl.split(",")[1], width: c.width, height: c.height, rect: lastMarkerRect });
      };
      im.src = cap.dataUrl;
    });
  }

  async function sendSingleSnap() {
    const snap = await captureMarkerRegion();
    if (!snap) return;
    toast("⏳ Анализиране...", "#00E5FF");
    chrome.runtime.sendMessage({ type: "PROCESS_MARKER_IMAGE", base64: snap.base64, dataUrl: snap.dataUrl, markerRect: snap.rect });
  }

  async function addStitchFrame() {
    const snap = await captureMarkerRegion();
    if (!snap) return;
    stitchFrames.push(snap);
    if (stitchBtn) stitchBtn.textContent = "📜 +Добави (" + stitchFrames.length + ")";
    toast("✓ Добавен кадър #" + stitchFrames.length, "#CBA6F7");
  }

  async function sendStitched() {
    if (!stitchFrames.length) { toast("Добавете поне 1 кадър с +Добави", "#F9E2AF"); return; }
    const frames = [...stitchFrames];
    stitchFrames = [];
    if (stitchBtn) stitchBtn.textContent = "📜 +Добави (0)";

    const imgs = await Promise.all(frames.map((f) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = f.dataUrl; })));
    const maxW = Math.max(...imgs.map((i) => i.width));
    const totalH = imgs.reduce((s, i) => s + i.height, 0) + (imgs.length - 1) * 4;
    const c = document.createElement("canvas");
    c.width = maxW; c.height = totalH;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#181825"; ctx.fillRect(0, 0, maxW, totalH);
    let y = 0;
    for (const i of imgs) { ctx.drawImage(i, 0, y); y += i.height + 4; }
    const dataUrl = c.toDataURL("image/png");
    toast("⏳ Слепено! Анализиране...", "#00E5FF");
    chrome.runtime.sendMessage({ type: "PROCESS_MARKER_IMAGE", base64: dataUrl.split(",")[1], dataUrl, markerRect: lastMarkerRect });
  }

  function togglePageMarker() {
    if (markerWrap) {
      markerWrap.remove(); markerWrap = null; markerInner = null; stitchFrames = [];
      clearPageMarks();
      return;
    }
    markerWrap = document.createElement("div");
    markerWrap.id = "screen-ai-marker-wrap";
    const initW = Math.min(580, Math.max(300, window.innerWidth - 80));
    const initH = Math.min(340, Math.max(200, window.innerHeight - 140));
    Object.assign(markerWrap.style, {
      position:"fixed", left:"40px", top:"70px", width:initW + "px", height:initH + "px",
      zIndex:"2147483640", border:"3px solid #00E5FF", borderRadius:"8px",
      boxSizing:"border-box", display:"flex", flexDirection:"column", pointerEvents:"none"
    });

    const bar = document.createElement("div");
    Object.assign(bar.style, {
      background:"#1E1E2E", color:"#00E5FF", padding:"4px 8px", display:"flex",
      alignItems:"center", gap:"6px", fontFamily:"Segoe UI,sans-serif", fontSize:"12px",
      fontWeight:"bold", cursor:"move", pointerEvents:"auto", userSelect:"none"
    });

    const title = document.createElement("span");
    title.textContent = "⋮⋮ 👁 Жив маркер";
    title.style.marginRight = "auto";

    const mkBtn = (txt, bg, fg, fn) => {
      const b = document.createElement("button");
      b.textContent = txt;
      Object.assign(b.style, { background:bg, color:fg, border:"none", borderRadius:"4px", padding:"4px 8px", fontWeight:"bold", fontSize:"11px", cursor:"pointer" });
      b.onclick = (e) => { e.stopPropagation(); fn(); };
      return b;
    };

    const snapBtn = mkBtn("📸 Снимай", "#A6E3A1", "#11111B", sendSingleSnap);
    stitchBtn = mkBtn("📜 +Добави (0)", "#CBA6F7", "#11111B", addStitchFrame);
    const sendAllBtn = mkBtn("🚀 Слепи", "#89B4FA", "#11111B", sendStitched);
    const closeBtn = mkBtn("✕", "#313244", "#F38BA8", togglePageMarker);
    bar.append(title, snapBtn, stitchBtn, sendAllBtn, closeBtn);

    markerInner = document.createElement("div");
    Object.assign(markerInner.style, { flex:"1", background:"transparent", pointerEvents:"none" });

    const grip = document.createElement("div");
    grip.textContent = "◢";
    Object.assign(grip.style, {
      position:"absolute", right:"0", bottom:"0", background:"#00E5FF", color:"#11111B",
      fontSize:"11px", fontWeight:"bold", padding:"1px 4px", cursor:"nwse-resize", pointerEvents:"auto"
    });

    markerWrap.append(bar, markerInner, grip);
    (document.body || document.documentElement).appendChild(markerWrap);

    let dx = 0, dy = 0, moving = false;
    bar.onmousedown = (e) => { if (e.target.tagName === "BUTTON") return; moving = true; dx = e.clientX - markerWrap.offsetLeft; dy = e.clientY - markerWrap.offsetTop; };
    let rx = 0, ry = 0, rw = 0, rh = 0, resizing = false;
    grip.onmousedown = (e) => { e.stopPropagation(); resizing = true; rx = e.clientX; ry = e.clientY; rw = markerWrap.offsetWidth; rh = markerWrap.offsetHeight; };

    window.addEventListener("mousemove", (e) => {
      if (moving && markerWrap) { markerWrap.style.left = (e.clientX - dx) + "px"; markerWrap.style.top = (e.clientY - dy) + "px"; }
      if (resizing && markerWrap) { markerWrap.style.width = Math.max(240, rw + e.clientX - rx) + "px"; markerWrap.style.height = Math.max(140, rh + e.clientY - ry) + "px"; }
    });
    window.addEventListener("mouseup", () => { moving = false; resizing = false; });
  }

  document.addEventListener("focusin", (e) => {
    if (isEdit(e.target) && !document.querySelector("meta[name='screen-ai-web-app']") && !e.target.closest("#screen-ai-marker-wrap")) {
      lastEl = e.target;
      if (!lockedEl) {
        const lbl = e.target.getAttribute("aria-label") || e.target.placeholder || e.target.name || e.target.tagName;
        chrome.runtime.sendMessage({ type: "ACTIVE_TARGET_SET", locked: false, label: String(lbl).slice(0, 35) }).catch(() => {});
      }
    }
  }, true);

  window.addEventListener("message", (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== "SCREEN_AI_WEB_APP") return;
    const d = ev.data;
    if (d.type === "PING_EXTENSION") {
      chrome.runtime.sendMessage({ type: "REGISTER_WEB_APP" }).catch(() => {});
      window.postMessage({ source: "SCREEN_AI_EXTENSION", type: "PONG_EXTENSION" }, "*");
    } else if (d.type === "SYNC_SETTINGS_TO_EXT") {
      chrome.runtime.sendMessage({ type: "SYNC_SETTINGS", settings: d.settings }).catch(() => {});
    } else if (d.type === "WEB_LIVE_MARKER_RESULT") {
      chrome.runtime.sendMessage({ type: "WEB_LIVE_MARKER_RESULT", ...d }).catch(() => {});
    } else if (d.type === "WEB_INJECT_ANSWER") {
      chrome.runtime.sendMessage({ type: "WEB_INJECT_ANSWER", answer: d.answer, pressEnter: d.pressEnter });
    } else if (d.type === "WEB_INJECT_FORM") {
      chrome.runtime.sendMessage({ type: "WEB_INJECT_FORM", fields: d.fields });
    } else if (d.type === "WEB_HIGHLIGHT_MATCHES") {
      chrome.runtime.sendMessage({ type: "WEB_HIGHLIGHT_MATCHES", answers: d.answers });
    }
  });

  function stopPicker() {
    picker = false;
    if (hovered) { hovered.style.outline = prevOut; hovered = null; }
    if (badge) { badge.remove(); badge = null; }
    document.removeEventListener("mousemove", onMove, true);
    document.removeEventListener("click", onClick, true);
  }
  function onMove(e) {
    const c = findEdit(e.target);
    if (hovered && hovered !== c) { hovered.style.outline = prevOut; hovered = null; }
    if (c && c !== hovered) { hovered = c; prevOut = c.style.outline; c.style.outline = "3px solid #00E5FF"; }
  }
  function onClick(e) {
    const c = findEdit(e.target);
    if (c) {
      e.preventDefault(); e.stopPropagation(); lockedEl = c; stopPicker();
      const lbl = c.getAttribute("aria-label") || c.placeholder || c.name || c.tagName;
      chrome.runtime.sendMessage({ type: "ACTIVE_TARGET_SET", locked: true, label: String(lbl).slice(0, 35) }).catch(() => {});
      toast("✓ Избрано поле: " + lbl, "#A6E3A1");
    }
  }

  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg.type === "TOGGLE_PAGE_MARKER") { togglePageMarker(); sendResponse({ ok: true }); return; }
    if (msg.type === "FWD_TO_WEB_APP") {
      window.postMessage({ source: "SCREEN_AI_EXTENSION", type: "EXT_RUN_MARKER_VISION", ...msg }, "*");
      sendResponse({ ok: true }); return;
    }
    if (msg.type === "SHOW_MARKER_ERROR") { toast("❌ " + msg.error, "#F38BA8"); sendResponse({ ok: true }); return; }
    if (msg.type === "SHOW_MARKER_RESULT") {
      const p = msg.parsed || {};
      const rect = msg.markerRect || lastMarkerRect;
      showHudNearMarker(p.answer || "", rect);
      if (p.kind === "choice") {
        const list = p.targets?.length ? p.targets.map((t) => t.label).filter(Boolean) : [p.answer];
        highlightMatches(list, p.targets, rect);
      } else if (p.kind === "form" && p.fields?.length) {
        const inputs = Array.from(document.querySelectorAll("input,textarea,select,[contenteditable='true']")).filter((el) => isEdit(el) && el.offsetParent !== null);
        const used = new Set();
        for (const f of p.fields) {
          const lbl = String(f.label || "").toLowerCase();
          for (const el of inputs) {
            if (used.has(el)) continue;
            const hint = ((el.getAttribute("aria-label")||"")+" "+(el.placeholder||"")+" "+(el.name||"")+" "+(el.closest("div,tr,li")?.innerText||"")).toLowerCase();
            if (lbl && hint.includes(lbl)) { if (inject(el, f.value)) { used.add(el); break; } }
          }
        }
      } else if (p.kind === "text") {
        let target = lockedEl || (isEdit(document.activeElement) ? document.activeElement : null) || lastEl;
        if (!target && rect) {
          const allEd = Array.from(document.querySelectorAll("input,textarea,[contenteditable='true']"));
          target = allEd.find((el) => { const r = el.getBoundingClientRect(); return r.left >= rect.left - 10 && r.right <= rect.left + rect.width + 10 && r.top >= rect.top - 10 && r.bottom <= rect.top + rect.height + 10; });
        }
        if (target && document.contains(target)) inject(target, p.answer);
      }
      sendResponse({ ok: true }); return;
    }
    if (msg.type === "START_PICKER") {
      if (!picker) {
        picker = true;
        if (window === window.top) {
          badge = document.createElement("div");
          badge.textContent = "🎯 Кликнете върху полето за отговори";
          Object.assign(badge.style, { position:"fixed", top:"14px", left:"50%", transform:"translateX(-50%)", zIndex:"2147483647", background:"#181825", color:"#00E5FF", border:"2px solid #00E5FF", borderRadius:"8px", padding:"8px 16px", fontWeight:"bold", pointerEvents:"none" });
          (document.body || document.documentElement).appendChild(badge);
        }
        document.addEventListener("mousemove", onMove, true);
        document.addEventListener("click", onClick, true);
      }
      sendResponse({ ok: true }); return;
    }
    if (msg.type === "CLEAR_LOCKED_ELEMENT") { lockedEl = null; sendResponse({ ok: true }); return; }
    if (msg.type === "HIGHLIGHT_MATCHES") { sendResponse({ ok: highlightMatches(msg.answers, null, null) }); return; }
    if (msg.type === "INJECT_ANSWER") {
      const t = lockedEl || (isEdit(document.activeElement) ? document.activeElement : null) || lastEl;
      const ok = t && document.contains(t) ? inject(t, msg.answer) : false;
      if (ok) toast("✓ Въведено от Screen AI", "#A6E3A1");
      sendResponse({ ok });
    }
  });
})();`;

  const zipBlob = buildZipBlob({
    "manifest.json": manifestJson,
    "popup.html": popupHtml,
    "popup.js": popupJs,
    "background.js": backgroundJs,
    "content.js": contentJs
  });
  triggerDownload(zipBlob, "ScreenAI_Extension.zip");
}
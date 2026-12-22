import {
  DEFAULT_VISION_MODELS,
  DEFAULT_LIVE_VOICE_MODELS,
  PRESET_PROMPTS,
  WHISPER_VOICES,
  buildPrompt,
  parseSmartResponse,
  generateVisionAnswer,
  fetchLiveApiModels,
  speakWithLiveOrLocal,
  askVoiceQuestionLive,
  stopPlayingVoice
} from "./gemini_api.js";

import {
  saveStepToDB,
  getAllStepsFromDB,
  getNextStepFromDB,
  pickSaveDirectory,
  saveStepToDiskFolder,
  QuotaStore,
  exportHtmlReport,
  exportMarkdownReport,
  downloadExtensionInstallerZip
} from "./storage_and_zip.js";

const appMeta = document.createElement("meta");
appMeta.name = "screen-ai-web-app";
appMeta.content = "1";
document.head.appendChild(appMeta);

const els = {
  apiKeyInput: document.getElementById("apiKeyInput"),
  toggleKeyBtn: document.getElementById("toggleKeyBtn"),
  visionModelSelect: document.getElementById("visionModelSelect"),
  refreshModelsBtn: document.getElementById("refreshModelsBtn"),
  liveVoiceSelect: document.getElementById("liveVoiceSelect"),
  startShareBtn: document.getElementById("startShareBtn"),
  snipBtn: document.getElementById("snipBtn"),
  togglePipBtn: document.getElementById("togglePipBtn"),
  reprocessBtn: document.getElementById("reprocessBtn"),
  secondOpinionBtn: document.getElementById("secondOpinionBtn"),
  stitchAddBtn: document.getElementById("stitchAddBtn"),
  stitchSendBtn: document.getElementById("stitchSendBtn"),
  micBtn: document.getElementById("micBtn"),
  sendToExtBtn: document.getElementById("sendToExtBtn"),
  pickFolderBtn: document.getElementById("pickFolderBtn"),
  historyBtn: document.getElementById("historyBtn"),
  installExtBtn: document.getElementById("installExtBtn"),
  presetSelect: document.getElementById("presetSelect"),
  answerModeSelect: document.getElementById("answerModeSelect"),
  voiceSelect: document.getElementById("voiceSelect"),
  speedSelect: document.getElementById("speedSelect"),
  volumeRange: document.getElementById("volumeRange"),
  whisperChk: document.getElementById("whisperChk"),
  autoPasteChk: document.getElementById("autoPasteChk"),
  autoFallbackChk: document.getElementById("autoFallbackChk"),
  previewHeader: document.getElementById("previewHeader"),
  clearRegionBtn: document.getElementById("clearRegionBtn"),
  liveCaptureBtn: document.getElementById("liveCaptureBtn"),
  previewStage: document.getElementById("previewStage"),
  screenVideo: document.getElementById("screenVideo"),
  previewCanvas: document.getElementById("previewCanvas"),
  cropCanvas: document.getElementById("cropCanvas"),
  emptyPlaceholder: document.getElementById("emptyPlaceholder"),
  customPromptInput: document.getElementById("customPromptInput"),
  copyAnswerBtn: document.getElementById("copyAnswerBtn"),
  answerBox: document.getElementById("answerBox"),
  statusText: document.getElementById("statusText"),
  folderStatusLabel: document.getElementById("folderStatusLabel"),
  latencyLabel: document.getElementById("latencyLabel"),
  quotaLabel: document.getElementById("quotaLabel"),
  extStatusLabel: document.getElementById("extStatusLabel"),
  historyModal: document.getElementById("historyModal"),
  exportHtmlBtn: document.getElementById("exportHtmlBtn"),
  exportMdBtn: document.getElementById("exportMdBtn"),
  closeHistoryBtn: document.getElementById("closeHistoryBtn"),
  historyList: document.getElementById("historyList"),
  historyMeta: document.getElementById("historyMeta"),
  historyImg: document.getElementById("historyImg"),
  historyAnswer: document.getElementById("historyAnswer"),
  extModal: document.getElementById("extModal"),
  closeExtBtn: document.getElementById("closeExtBtn"),
  downloadExtZipBtn: document.getElementById("downloadExtZipBtn"),
  copyChromeUrlBtn: document.getElementById("copyChromeUrlBtn")
};

const quota = new QuotaStore();
let visionModels = [...DEFAULT_VISION_MODELS];
let liveVoiceModels = [...DEFAULT_LIVE_VOICE_MODELS];

let mediaStream = null;
let liveLoopId = null;
let liveStreaming = false;
let cropRegion = null;
let currentSnapshotDataUrl = "";
let currentSnapshotBase64 = "";
let currentSnapshotBlob = null;
let lastUsedModelId = "";
let stepCounter = 1;
let saveDirHandle = null;
let stitchCanvases = [];
let extConnected = false;
let pipWindow = null;
let pipCanvas = null;
let pipAnswerBox = null;

// Таймер за време на връзка с AI модела
let aiTimerStart = 0;
let aiTimerInterval = null;
let lastLatencySec = 0;
const aiLatencies = [];

const CFG_KEY = "screen_ai_web_cfg_v1";

function startAiTimer() {
  if (aiTimerInterval) {
    clearInterval(aiTimerInterval);
    aiTimerInterval = null;
  }
  aiTimerStart = performance.now();
  if (els.latencyLabel) {
    els.latencyLabel.style.color = "#89DCEB";
    els.latencyLabel.textContent = "⏱ AI: 0.0 сек...";
  }
  aiTimerInterval = setInterval(() => {
    const sec = (performance.now() - aiTimerStart) / 1000;
    if (els.latencyLabel) els.latencyLabel.textContent = `⏱ AI: ${sec.toFixed(1)} сек...`;
  }, 100);
}

function stopAiTimer(ok = true) {
  if (aiTimerInterval) {
    clearInterval(aiTimerInterval);
    aiTimerInterval = null;
  }
  const sec = aiTimerStart > 0 ? (performance.now() - aiTimerStart) / 1000 : 0;
  lastLatencySec = sec;
  if (els.latencyLabel) {
    if (ok) {
      aiLatencies.push(sec);
      els.latencyLabel.style.color = sec < 2.5 ? "#A6E3A1" : (sec < 5.0 ? "#F9E2AF" : "#FAB387");
      els.latencyLabel.textContent = `⏱ AI: ${sec.toFixed(2)} сек`;
    } else {
      els.latencyLabel.style.color = "#F38BA8";
      els.latencyLabel.textContent = `⏱ Грешка (${sec.toFixed(2)} сек)`;
    }
  }
  return sec;
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    if (!raw) return;
    const c = JSON.parse(raw);
    if (c.apiKey) els.apiKeyInput.value = c.apiKey;
    if (c.visionModel) els.visionModelSelect.value = c.visionModel;
    if (c.liveVoice) els.liveVoiceSelect.value = c.liveVoice;
    if (c.preset) els.presetSelect.value = c.preset;
    if (c.answerMode) els.answerModeSelect.value = c.answerMode;
    if (c.voice) els.voiceSelect.value = c.voice;
    if (c.speed) els.speedSelect.value = c.speed;
    if (c.volume) els.volumeRange.value = c.volume;
    if (typeof c.whisper === "boolean") els.whisperChk.checked = c.whisper;
    if (typeof c.autoPaste === "boolean") els.autoPasteChk.checked = c.autoPaste;
    if (typeof c.autoFallback === "boolean") els.autoFallbackChk.checked = c.autoFallback;
  } catch (_) {}
}

function saveSettings() {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify({
      apiKey: els.apiKeyInput.value.trim(),
      visionModel: els.visionModelSelect.value,
      liveVoice: els.liveVoiceSelect.value,
      preset: els.presetSelect.value,
      answerMode: els.answerModeSelect.value,
      voice: els.voiceSelect.value,
      speed: els.speedSelect.value,
      volume: els.volumeRange.value,
      whisper: els.whisperChk.checked,
      autoPaste: els.autoPasteChk.checked,
      autoFallback: els.autoFallbackChk.checked
    }));
  } catch (_) {}
  syncSettingsToExtension();
}

function syncSettingsToExtension() {
  sendToExtension("SYNC_SETTINGS_TO_EXT", {
    settings: {
      apiKey: els.apiKeyInput.value.trim(),
      visionModel: els.visionModelSelect.value,
      presetKey: els.presetSelect.value,
      answerMode: els.answerModeSelect.value,
      autoFallback: els.autoFallbackChk.checked
    }
  });
}

function populateSelects() {
  els.visionModelSelect.innerHTML = visionModels
    .map((m) => `<option value="${m.id}">${m.label}</option>`).join("");
  els.liveVoiceSelect.innerHTML = liveVoiceModels
    .map((m) => `<option value="${m.id}">${m.label}</option>`).join("");
  els.presetSelect.innerHTML = Object.entries(PRESET_PROMPTS)
    .map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
  els.voiceSelect.innerHTML = WHISPER_VOICES
    .map((v) => `<option value="${v.id}">${v.label}</option>`).join("");
}

function setStatus(msg) {
  els.statusText.textContent = msg;
}

function updateQuotaUI(modelId, is429) {
  if (modelId) quota.record(modelId, is429);
  els.quotaLabel.textContent = quota.summaryText();
}

// --- Мост към браузърното разширение ---
window.addEventListener("message", async (ev) => {
  if (ev.source !== window || !ev.data) return;

  if (ev.data.source === "SCREEN_AI_EXTENSION" && ev.data.type === "PONG_EXTENSION") {
    extConnected = true;
    els.extStatusLabel.textContent = "🟢 Разширение: свързано";
    els.extStatusLabel.classList.add("badge-ok");
    syncSettingsToExtension();
    return;
  }

  if (ev.data.source === "SCREEN_AI_EXTENSION" && ev.data.type === "EXT_RUN_MARKER_VISION") {
    const { base64, dataUrl, targetTabId, targetFrameId, markerRect } = ev.data;
    await handleExternalMarkerCapture({ base64, dataUrl, targetTabId, targetFrameId, markerRect });
  }
});

function pingExtension() {
  window.postMessage({ source: "SCREEN_AI_WEB_APP", type: "PING_EXTENSION" }, "*");
}

function sendToExtension(type, payload) {
  window.postMessage({ source: "SCREEN_AI_WEB_APP", type, ...payload }, "*");
}

async function handleExternalMarkerCapture({ base64, dataUrl, targetTabId, targetFrameId, markerRect }) {
  stopLiveLoop();
  els.emptyPlaceholder.classList.add("hidden");

  const im = new Image();
  im.onload = () => {
    els.previewCanvas.width = im.naturalWidth;
    els.previewCanvas.height = im.naturalHeight;
    els.previewCanvas.getContext("2d").drawImage(im, 0, 0);
  };
  im.src = dataUrl;

  let blob = null;
  try { blob = await (await fetch(dataUrl)).blob(); } catch (_) {}

  currentSnapshotDataUrl = dataUrl;
  currentSnapshotBase64 = base64;
  currentSnapshotBlob = blob;

  const step = stepCounter++;
  const ts = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  els.previewHeader.textContent = `Жив маркер — Стъпка #${String(step).padStart(4, "0")}`;

  const result = await runVisionPipeline({
    step, ts, base64, dataUrl, blob, structured: true, fromMarkerRelay: true
  });

  if (result) {
    sendToExtension("WEB_LIVE_MARKER_RESULT", {
      targetTabId,
      targetFrameId,
      markerRect,
      parsed: result.parsed,
      modelId: result.modelId
    });
  }
}

// --- Заснемане на екран (getDisplayMedia) ---
async function startScreenShare() {
  try {
    if (mediaStream) mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: "always" },
      audio: false
    });
    els.screenVideo.srcObject = mediaStream;
    await els.screenVideo.play();

    cropRegion = null;
    els.clearRegionBtn.classList.add("hidden");
    els.emptyPlaceholder.classList.add("hidden");
    els.liveCaptureBtn.classList.remove("hidden");

    mediaStream.getVideoTracks()[0].onended = () => {
      stopLiveLoop();
      setStatus("Споделянето на екрана беше спряно.");
    };

    startLiveLoop();
    setStatus("Екранът се предава на живо. Натиснете 📸 Заснеми кадър или ✂ Изрежи област.");
  } catch (err) {
    setStatus("Отказан или неуспешен достъп до екрана: " + err.message);
  }
}

function drawCurrentVideoFrame(targetCanvas) {
  const v = els.screenVideo;
  if (!v.videoWidth || !v.videoHeight) return false;
  const sx = cropRegion ? cropRegion.sx : 0;
  const sy = cropRegion ? cropRegion.sy : 0;
  const sw = cropRegion ? cropRegion.sw : v.videoWidth;
  const sh = cropRegion ? cropRegion.sh : v.videoHeight;

  targetCanvas.width = sw;
  targetCanvas.height = sh;
  targetCanvas.getContext("2d").drawImage(v, sx, sy, sw, sh, 0, 0, sw, sh);
  return true;
}

function startLiveLoop() {
  liveStreaming = true;
  els.liveCaptureBtn.textContent = "📸 Заснеми кадър";
  els.previewHeader.textContent = cropRegion ? "🔴 LIVE (избрана област)" : "🔴 LIVE екран";

  const tick = () => {
    if (!liveStreaming) return;
    if (drawCurrentVideoFrame(els.previewCanvas)) {
      if (pipCanvas && pipWindow && !pipWindow.closed) drawCurrentVideoFrame(pipCanvas);
    }
    liveLoopId = setTimeout(() => requestAnimationFrame(tick), 80);
  };
  tick();
}

function stopLiveLoop() {
  liveStreaming = false;
  if (liveLoopId) { clearTimeout(liveLoopId); liveLoopId = null; }
}

function canvasToPngData(canvas) {
  return new Promise((resolve) => {
    const dataUrl = canvas.toDataURL("image/png");
    const base64 = dataUrl.split(",")[1];
    canvas.toBlob((blob) => resolve({ dataUrl, base64, blob }), "image/png");
  });
}

async function captureAndProcess(customCanvas = null, fromLive = true) {
  const srcCanvas = customCanvas || document.createElement("canvas");
  if (!customCanvas) {
    if (!mediaStream || !drawCurrentVideoFrame(srcCanvas)) {
      alert("За директно снимане в браузъра ползвайте '👁 Жив маркер' от разширението, или натиснете '🖥 Сподели екран'.");
      return;
    }
    stopLiveLoop();
    els.previewCanvas.width = srcCanvas.width;
    els.previewCanvas.height = srcCanvas.height;
    els.previewCanvas.getContext("2d").drawImage(srcCanvas, 0, 0);
    els.liveCaptureBtn.textContent = "▶ Продължи Live";
  }

  const { dataUrl, base64, blob } = await canvasToPngData(srcCanvas);
  currentSnapshotDataUrl = dataUrl;
  currentSnapshotBase64 = base64;
  currentSnapshotBlob = blob;

  const step = stepCounter++;
  const ts = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  els.previewHeader.textContent = `Стъпка #${String(step).padStart(4, "0")} (${srcCanvas.width}x${srcCanvas.height})`;

  await runVisionPipeline({ step, ts, base64, dataUrl, blob, structured: fromLive, fromMarkerRelay: false });
}

// --- Интерактивно изрязване ---
function startCropSelection() {
  if (!mediaStream || !els.screenVideo.videoWidth) {
    alert("Първо натиснете '🖥 Сподели екран' (или ползвайте '👁 Жив маркер' направо в таба на теста).");
    return;
  }
  stopLiveLoop();
  cropRegion = null;
  drawCurrentVideoFrame(els.previewCanvas);

  const stageRect = els.previewStage.getBoundingClientRect();
  const c = els.cropCanvas;
  c.width = stageRect.width;
  c.height = stageRect.height;
  c.classList.remove("hidden");

  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(0, 0, c.width, c.height);

  let startX = 0, startY = 0, dragging = false;

  const onDown = (e) => {
    const r = c.getBoundingClientRect();
    startX = e.clientX - r.left;
    startY = e.clientY - r.top;
    dragging = true;
  };
  const onMove = (e) => {
    if (!dragging) return;
    const r = c.getBoundingClientRect();
    const curX = e.clientX - r.left, curY = e.clientY - r.top;
    const x = Math.min(startX, curX), y = Math.min(startY, curY);
    const w = Math.abs(curX - startX), h = Math.abs(curY - startY);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.clearRect(x, y, w, h);
    ctx.strokeStyle = "#00E5FF";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  };
  const onUp = async (e) => {
    if (!dragging) return;
    dragging = false;
    c.removeEventListener("mousedown", onDown);
    c.removeEventListener("mousemove", onMove);
    c.removeEventListener("mouseup", onUp);
    c.classList.add("hidden");

    const r = c.getBoundingClientRect();
    const pRect = els.previewCanvas.getBoundingClientRect();
    const endX = e.clientX - r.left, endY = e.clientY - r.top;
    const selLeft = Math.min(startX, endX) + r.left, selTop = Math.min(startY, endY) + r.top;
    const selW = Math.abs(endX - startX), selH = Math.abs(endY - startY);

    if (selW < 12 || selH < 12) { startLiveLoop(); return; }

    const scaleX = els.screenVideo.videoWidth / pRect.width;
    const scaleY = els.screenVideo.videoHeight / pRect.height;
    const sx = Math.max(0, Math.round((selLeft - pRect.left) * scaleX));
    const sy = Math.max(0, Math.round((selTop - pRect.top) * scaleY));
    const sw = Math.min(els.screenVideo.videoWidth - sx, Math.round(selW * scaleX));
    const sh = Math.min(els.screenVideo.videoHeight - sy, Math.round(selH * scaleY));

    if (sw > 12 && sh > 12) {
      cropRegion = { sx, sy, sw, sh };
      els.clearRegionBtn.classList.remove("hidden");
      await captureAndProcess(null, true);
    } else {
      startLiveLoop();
    }
  };

  c.addEventListener("mousedown", onDown);
  c.addEventListener("mousemove", onMove);
  c.addEventListener("mouseup", onUp);
}

// --- Основна Vision обработка ---
async function runVisionPipeline({ step, ts, base64, dataUrl, blob, structured, fromMarkerRelay }) {
  const apiKey = els.apiKeyInput.value.trim();
  if (!apiKey) {
    const msg = "Моля, въведете вашия Google API Key в уеб приложението.";
    setStatus(msg);
    if (fromMarkerRelay) {
      return { modelId: "none", parsed: { kind: "text", answer: "❌ " + msg, targets: [], fields: [] } };
    }
    alert(msg);
    return null;
  }
  saveSettings();

  const presetKey = els.presetSelect.value;
  const prompt = buildPrompt({
    presetKey,
    answerMode: els.answerModeSelect.value,
    customPrompt: els.customPromptInput.value,
    structured: structured || presetKey === "form"
  });

  const startIndex = Math.max(0, els.visionModelSelect.selectedIndex);
  els.answerBox.value = "⏳ Агентът анализира изображението...";
  startAiTimer();

  try {
    const { modelId, rawText } = await generateVisionAnswer({
      apiKey,
      models: visionModels,
      startIndex,
      autoFallback: els.autoFallbackChk.checked,
      prompt,
      base64Png: base64,
      onStatus: setStatus,
      onQuota: updateQuotaUI
    });

    const elapsed = stopAiTimer(true);
    const latencySec = Number(elapsed.toFixed(2));
    lastUsedModelId = modelId;

    const parsed = (structured || presetKey === "form")
      ? parseSmartResponse(rawText)
      : { kind: "text", answer: rawText, targets: [], fields: [] };

    const answerText = parsed.answer || rawText;
    els.answerBox.value = answerText;
    try { await navigator.clipboard.writeText(answerText); } catch (_) {}

    await saveStepToDB({
      step, timestamp: ts, model: modelId,
      latencySec,
      preset: PRESET_PROMPTS[presetKey]?.label || presetKey,
      imageDataUrl: dataUrl, answer: answerText, parsed
    });

    if (saveDirHandle && blob) {
      try {
        await saveStepToDiskFolder(saveDirHandle, {
          step, ts, modelId,
          presetLabel: PRESET_PROMPTS[presetKey]?.label || presetKey,
          pngBlob: blob, answerText
        });
      } catch (_) {}
    }

    if (pipAnswerBox && pipWindow && !pipWindow.closed) pipAnswerBox.textContent = answerText;

    if (els.whisperChk.checked) {
      speakWithLiveOrLocal({
        apiKey,
        modelId: els.liveVoiceSelect.value,
        text: answerText,
        voiceName: els.voiceSelect.value,
        speedKey: els.speedSelect.value,
        volumePct: Number(els.volumeRange.value),
        onQuota: updateQuotaUI
      });
    }

    if (!fromMarkerRelay && els.autoPasteChk.checked && extConnected) {
      if (parsed.kind === "form" && parsed.fields.length) {
        sendToExtension("WEB_INJECT_FORM", { fields: parsed.fields });
      } else if (parsed.kind === "choice") {
        const answersList = parsed.targets.length
          ? parsed.targets.map((t) => t.label).filter(Boolean)
          : [answerText];
        sendToExtension("WEB_HIGHLIGHT_MATCHES", { answers: answersList });
      } else {
        sendToExtension("WEB_INJECT_ANSWER", { answer: answerText, pressEnter: false });
      }
    }

    setStatus(`Готово (${modelId}, ${latencySec} сек)! Стъпка #${String(step).padStart(4, "0")} е запазена.`);
    return { modelId, parsed };
  } catch (err) {
    stopAiTimer(false);
    els.answerBox.value = `❌ Грешка: ${err.message}`;
    setStatus(`Грешка: ${err.message}`);
    if (fromMarkerRelay) {
      return { modelId: "error", parsed: { kind: "text", answer: "❌ " + err.message, targets: [], fields: [] } };
    }
    return null;
  }
}

// --- Второ мнение ---
async function runSecondOpinion() {
  if (!currentSnapshotBase64) { alert("Първо направете снимка."); return; }
  const apiKey = els.apiKeyInput.value.trim();
  if (!apiKey) return;

  const altIndex = (lastUsedModelId === visionModels[0].id && visionModels.length > 1) ? 1 : 0;
  const firstAns = els.answerBox.value.trim();
  const firstModel = lastUsedModelId || "първи модел";
  setStatus(`⚖ Запитване за второ мнение към ${visionModels[altIndex].label}...`);
  startAiTimer();

  try {
    const prompt = buildPrompt({
      presetKey: els.presetSelect.value,
      answerMode: els.answerModeSelect.value,
      customPrompt: els.customPromptInput.value,
      structured: false
    });
    const { modelId, rawText } = await generateVisionAnswer({
      apiKey, models: visionModels, startIndex: altIndex, autoFallback: false,
      prompt, base64Png: currentSnapshotBase64, onStatus: setStatus, onQuota: updateQuotaUI
    });
    const elapsed = stopAiTimer(true);
    const match = firstAns.toLowerCase() === rawText.trim().toLowerCase();
    const verdict = match ? "✅ Моделите съвпадат!" : "⚠ Има разлика — проверете.";
    els.answerBox.value = `1️⃣ ${firstModel}:\n${firstAns}\n\n2️⃣ ⚖ ${modelId}:\n${rawText}\n\n${verdict}`;
    if (pipAnswerBox && pipWindow && !pipWindow.closed) pipAnswerBox.textContent = rawText;
    setStatus(`⚖ Второ мнение готово (${modelId}, ${elapsed.toFixed(2)} сек).`);
  } catch (err) {
    stopAiTimer(false);
    setStatus(`Грешка при второ мнение: ${err.message}`);
  }
}

// --- Дълъг скрол ---
function addStitchFrame() {
  const c = document.createElement("canvas");
  if (mediaStream && drawCurrentVideoFrame(c)) {
    stitchCanvases.push(c);
  } else if (els.previewCanvas.width > 0) {
    c.width = els.previewCanvas.width;
    c.height = els.previewCanvas.height;
    c.getContext("2d").drawImage(els.previewCanvas, 0, 0);
    stitchCanvases.push(c);
  } else {
    alert("Първо споделете екрана или направете снимка.");
    return;
  }
  els.stitchAddBtn.textContent = `📜 +Скрол (${stitchCanvases.length})`;
  setStatus(`Добавен кадър #${stitchCanvases.length}.`);
}

async function sendStitchedFrames() {
  if (!stitchCanvases.length) { alert("Няма добавени кадри за слепване."); return; }
  const frames = [...stitchCanvases];
  stitchCanvases = [];
  els.stitchAddBtn.textContent = "📜 +Скрол (0)";

  const maxW = Math.max(...frames.map((f) => f.width));
  const totalH = frames.reduce((s, f) => s + f.height, 0) + (frames.length - 1) * 4;
  const master = document.createElement("canvas");
  master.width = maxW;
  master.height = totalH;
  const ctx = master.getContext("2d");
  ctx.fillStyle = "#181825";
  ctx.fillRect(0, 0, maxW, totalH);
  let y = 0;
  for (const f of frames) { ctx.drawImage(f, 0, y); y += f.height + 4; }

  stopLiveLoop();
  els.previewCanvas.width = master.width;
  els.previewCanvas.height = master.height;
  els.previewCanvas.getContext("2d").drawImage(master, 0, 0);
  await captureAndProcess(master, false);
}

// --- Гласов въпрос ---
let micStream = null, micCtx = null, micProcessor = null, micChunksB64 = [], isRecordingMic = false;

function uint8ToBase64(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s);
}

async function toggleMicQuestion() {
  if (!isRecordingMic) {
    stopPlayingVoice();
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micCtx = new AudioContext();
      const src = micCtx.createMediaStreamSource(micStream);
      micProcessor = micCtx.createScriptProcessor(4096, 1, 1);
      micChunksB64 = [];

      micProcessor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        const ratio = micCtx.sampleRate / 16000;
        const outLen = Math.max(1, Math.floor(input.length / ratio));
        const pcm = new Int16Array(outLen);
        for (let i = 0; i < outLen; i++) {
          const sample = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)]));
          pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        }
        micChunksB64.push(uint8ToBase64(new Uint8Array(pcm.buffer)));
      };

      src.connect(micProcessor);
      micProcessor.connect(micCtx.destination);
      isRecordingMic = true;
      els.micBtn.textContent = "⏹ Спри и питай";
      els.micBtn.className = "btn btn-yellow";
      setStatus("🔴 Слушам въпроса ви... Натиснете бутона пак, когато сте готови.");
    } catch (err) {
      alert("Грешка с микрофона: " + err.message);
    }
  } else {
    isRecordingMic = false;
    els.micBtn.textContent = "🎙 Питай на глас";
    els.micBtn.className = "btn btn-red";

    try { micProcessor?.disconnect(); } catch (_) {}
    try { micStream?.getTracks().forEach((t) => t.stop()); } catch (_) {}
    try { await micCtx?.close(); } catch (_) {}

    const apiKey = els.apiKeyInput.value.trim();
    if (!apiKey) { alert("Въведете API Key."); return; }

    let jpegB64 = "";
    const tempC = document.createElement("canvas");
    if (mediaStream && drawCurrentVideoFrame(tempC)) {
      jpegB64 = tempC.toDataURL("image/jpeg", 0.85).split(",")[1];
    } else if (els.previewCanvas.width > 0) {
      jpegB64 = els.previewCanvas.toDataURL("image/jpeg", 0.85).split(",")[1];
    }

    setStatus("🎙 Изпращане на гласа и екрана към Gemini Live...");
    els.answerBox.value = "🎙 Обработка на гласовия въпрос...";
    startAiTimer();

    try {
      const { modelId, transcript } = await askVoiceQuestionLive({
        apiKey,
        modelId: els.liveVoiceSelect.value,
        pcm16kBase64Chunks: micChunksB64,
        jpegBase64: jpegB64,
        voiceName: els.voiceSelect.value,
        speedKey: els.speedSelect.value,
        volumePct: Number(els.volumeRange.value),
        onQuota: updateQuotaUI
      });
      const elapsed = stopAiTimer(true);
      const text = transcript || "(Гласовият отговор беше възпроизведен.)";
      els.answerBox.value = text;
      if (pipAnswerBox && pipWindow && !pipWindow.closed) pipAnswerBox.textContent = text;
      setStatus(`🎙 Отговор от ${modelId} за ${elapsed.toFixed(2)} сек!`);
    } catch (err) {
      stopAiTimer(false);
      els.answerBox.value = `❌ ${err.message}`;
      setStatus(`Грешка от Live Voice: ${err.message}`);
    }
  }
}

// --- Плаващ HUD (PiP) ---
async function toggleFloatingPip() {
  if (pipWindow && !pipWindow.closed) { pipWindow.close(); pipWindow = null; return; }
  if (!("documentPictureInPicture" in window)) {
    alert("Вашият браузър не поддържа Document Picture-in-Picture (ползвайте Chrome/Edge).");
    return;
  }
  try {
    pipWindow = await window.documentPictureInPicture.requestWindow({ width: 380, height: 420 });
    const d = pipWindow.document;
    d.body.style.cssText = "margin:0;padding:10px;background:#181825;color:#CDD6F4;font-family:Segoe UI,sans-serif;display:flex;flex-direction:column;gap:8px;height:100vh;box-sizing:border-box;";
    d.body.innerHTML = `
      <div style="display:flex;gap:6px;">
        <button id="pipSnap" style="flex:1;padding:7px;background:#A6E3A1;color:#11111B;border:none;border-radius:6px;font-weight:bold;cursor:pointer;">📸 Снимай и питай</button>
        <button id="pipLive" style="padding:7px 10px;background:#313244;color:#00E5FF;border:none;border-radius:6px;font-weight:bold;cursor:pointer;">▶ Live</button>
      </div>
      <canvas id="pipCanvas" style="width:100%;max-height:170px;background:#11111B;border-radius:6px;object-fit:contain;"></canvas>
      <div id="pipAns" style="flex:1;overflow:auto;background:#0B0F19;border:2px solid #00E5FF;border-radius:6px;padding:10px;color:#F8FAFC;font-size:14px;font-weight:bold;white-space:pre-wrap;">Готовност...</div>
    `;
    pipCanvas = d.getElementById("pipCanvas");
    pipAnswerBox = d.getElementById("pipAns");
    if (els.answerBox.value.trim()) pipAnswerBox.textContent = els.answerBox.value.trim();

    d.getElementById("pipSnap").onclick = () => captureAndProcess(null, true);
    d.getElementById("pipLive").onclick = () => { if (mediaStream) startLiveLoop(); };
    pipWindow.addEventListener("pagehide", () => { pipWindow = null; pipCanvas = null; pipAnswerBox = null; });
  } catch (err) {
    setStatus("Грешка при отваряне на плаващ HUD: " + err.message);
  }
}

// --- История ---
async function openHistoryModal() {
  const steps = await getAllStepsFromDB();
  els.historyList.innerHTML = "";
  els.historyModal.classList.remove("hidden");

  if (!steps.length) {
    els.historyMeta.textContent = "Няма записани стъпки все още.";
    els.historyImg.classList.add("hidden");
    els.historyAnswer.textContent = "";
    return;
  }

  const rev = [...steps].reverse();
  rev.forEach((s, idx) => {
    const div = document.createElement("div");
    const latStr = s.latencySec != null ? ` (${s.latencySec}с)` : "";
    div.className = "history-item" + (idx === 0 ? " active" : "");
    div.textContent = `#${String(s.step).padStart(4, "0")} | ${s.model}${latStr} | ${(s.answer || "").slice(0, 26)}`;
    div.onclick = () => {
      document.querySelectorAll(".history-item").forEach((el) => el.classList.remove("active"));
      div.classList.add("active");
      showHistoryDetail(s);
    };
    els.historyList.appendChild(div);
  });
  showHistoryDetail(rev[0]);
}

function showHistoryDetail(s) {
  const latStr = s.latencySec != null ? ` • ⏱ ${s.latencySec} сек` : "";
  els.historyMeta.textContent = `Стъпка #${String(s.step).padStart(4, "0")} • ${s.timestamp} • ${s.model}${latStr}`;
  els.historyAnswer.textContent = s.answer || "";
  if (s.imageDataUrl) {
    els.historyImg.src = s.imageDataUrl;
    els.historyImg.classList.remove("hidden");
  } else {
    els.historyImg.classList.add("hidden");
  }
}

// --- Инициализация ---
async function init() {
  populateSelects();
  loadSettings();
  stepCounter = await getNextStepFromDB();
  updateQuotaUI(null, false);
  pingExtension();
  setInterval(() => { if (!extConnected) pingExtension(); }, 4000);

  els.toggleKeyBtn.onclick = () => {
    els.apiKeyInput.type = els.apiKeyInput.type === "password" ? "text" : "password";
  };
  els.apiKeyInput.addEventListener("change", saveSettings);
  [
    els.visionModelSelect, els.liveVoiceSelect, els.presetSelect, els.answerModeSelect,
    els.voiceSelect, els.speedSelect, els.volumeRange, els.whisperChk, els.autoPasteChk, els.autoFallbackChk
  ].forEach((el) => el.addEventListener("change", saveSettings));

  els.refreshModelsBtn.onclick = async () => {
    const key = els.apiKeyInput.value.trim();
    if (!key) { alert("Въведете Google API Key."); return; }
    setStatus("Извличане на Vision и Live Voice моделите...");
    try {
      const res = await fetchLiveApiModels(key);
      visionModels = res.vision;
      liveVoiceModels = res.liveVoice;
      populateSelects();
      saveSettings();
      setStatus(`Обновени ${visionModels.length} Vision и ${liveVoiceModels.length - 1} Live Voice модела!`);
    } catch (err) {
      setStatus("Грешка при обновяване на модели: " + err.message);
    }
  };

  els.startShareBtn.onclick = startScreenShare;
  els.snipBtn.onclick = startCropSelection;
  els.togglePipBtn.onclick = toggleFloatingPip;
  els.clearRegionBtn.onclick = () => {
    cropRegion = null;
    els.clearRegionBtn.classList.add("hidden");
    if (mediaStream) startLiveLoop();
  };
  els.liveCaptureBtn.onclick = () => {
    if (liveStreaming) captureAndProcess(null, true);
    else if (mediaStream) startLiveLoop();
  };
  els.previewCanvas.onclick = () => { if (liveStreaming) captureAndProcess(null, true); };

  els.reprocessBtn.onclick = async () => {
    if (!currentSnapshotBase64) { alert("Няма текуща снимка."); return; }
    const step = stepCounter++;
    const ts = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
    await runVisionPipeline({
      step, ts, base64: currentSnapshotBase64, dataUrl: currentSnapshotDataUrl,
      blob: currentSnapshotBlob, structured: false, fromMarkerRelay: false
    });
  };

  els.secondOpinionBtn.onclick = runSecondOpinion;
  els.stitchAddBtn.onclick = addStitchFrame;
  els.stitchSendBtn.onclick = sendStitchedFrames;
  els.micBtn.onclick = toggleMicQuestion;

  els.sendToExtBtn.onclick = () => {
    const ans = els.answerBox.value.trim();
    if (!ans) return;
    if (!extConnected) {
      navigator.clipboard.writeText(ans).catch(() => {});
      setStatus("Разширението не е свързано — отговорът е копиран в клипборда.");
      return;
    }
    sendToExtension("WEB_INJECT_ANSWER", { answer: ans, pressEnter: false });
    setStatus("Отговорът е изпратен към разширението!");
  };

  els.copyAnswerBtn.onclick = () => {
    const ans = els.answerBox.value.trim();
    if (ans) {
      navigator.clipboard.writeText(ans);
      setStatus("Отговорът е копиран.");
    }
  };

  els.pickFolderBtn.onclick = async () => {
    try {
      saveDirHandle = await pickSaveDirectory();
      els.folderStatusLabel.textContent = `📁 Папка: ${saveDirHandle.name}`;
      els.folderStatusLabel.classList.add("badge-ok");
      setStatus(`Избрана папка за запис: ${saveDirHandle.name}`);
    } catch (err) {
      setStatus(err.message);
    }
  };

  if (els.latencyLabel) {
    els.latencyLabel.onclick = () => {
      if (!aiLatencies.length) {
        alert("Все още няма завършени заявки в тази сесия.");
        return;
      }
      const avg = aiLatencies.reduce((a, b) => a + b, 0) / aiLatencies.length;
      alert(
        `Завършени заявки: ${aiLatencies.length}\n` +
        `Последно време: ${lastLatencySec.toFixed(2)} сек\n` +
        `Средно време: ${avg.toFixed(2)} сек\n` +
        `Най-бърз: ${Math.min(...aiLatencies).toFixed(2)} сек\n` +
        `Най-бавен: ${Math.max(...aiLatencies).toFixed(2)} сек`
      );
    };
  }

  els.quotaLabel.onclick = () => alert(quota.detailedText());

  els.historyBtn.onclick = openHistoryModal;
  els.closeHistoryBtn.onclick = () => els.historyModal.classList.add("hidden");
  els.exportHtmlBtn.onclick = exportHtmlReport;
  els.exportMdBtn.onclick = exportMarkdownReport;

  els.installExtBtn.onclick = () => els.extModal.classList.remove("hidden");
  els.closeExtBtn.onclick = () => els.extModal.classList.add("hidden");
  els.downloadExtZipBtn.onclick = downloadExtensionInstallerZip;
  els.copyChromeUrlBtn.onclick = () => {
    navigator.clipboard.writeText("chrome://extensions");
    setStatus("Копирано: chrome://extensions — поставете го в нов таб.");
  };
}

init();
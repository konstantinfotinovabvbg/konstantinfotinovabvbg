export const DEFAULT_VISION_MODELS = [
  { label: "1. Gemini Helium (Най-мощен / 1M)", id: "gemini-helium" },
  { label: "2. Gemini 4 Hydrogen (Мощен / 1M)", id: "gemini-4-hydrogen" },
  { label: "3. Gemini 3.8 Flash (Силен Flash / 1M)", id: "gemini-3.8-flash" },
  { label: "4. Gemini 3.6 Flash (Стабилен Flash / 1M)", id: "gemini-3.6-flash" },
  { label: "5. Gemini 3 Flash Preview (Flash / 1M)", id: "gemini-3-flash-preview" },
  { label: "6. Gemma 4 31B IT (Отворен топ / 256K)", id: "gemma-4-31b-it" },
  { label: "7. Gemma 4 26B A4B IT (Бърз MoE / 256K)", id: "gemma-4-26b-a4b-it" },
  { label: "8. Gemini 3.5 Flash-Lite (Бърз Lite / 1M)", id: "gemini-3.5-flash-lite" },
  { label: "9. Gemini 3.1 Flash-Lite (Лек Lite / 1M)", id: "gemini-3.1-flash-lite" },
  { label: "10. Gemma 4 12B IT (Компактен / 256K)", id: "gemma-4-12b-it" },
  { label: "11. Gemini 2.5 Flash-Lite (Най-слаб / Legacy)", id: "gemini-2.5-flash-lite" }
];

export const DEFAULT_LIVE_VOICE_MODELS = [
  { label: "1. Gemini Live 1 (BG / 70+ езика)", id: "gemini-live-1" },
  { label: "2. Gemini 4 Live (BG / Най-нов Live)", id: "gemini-4-live" },
  { label: "3. Gemini 3.8 Live (BG / Многоезичен)", id: "gemini-3.8-live" },
  { label: "4. Gemini Live Duplex 1 (v1beta Duplex)", id: "gemini-live-duplex-1" },
  { label: "5. Gemini 2.5 Native Audio (Legacy)", id: "gemini-2.5-flash-native-audio-preview-12-2025" },
  { label: "6. Локален глас на браузъра (Офлайн)", id: "browser-speech-local" }
];

export const PRESET_PROMPTS = {
  test: {
    label: "1. Точен тест / Формуляр",
    text: "Разгледай внимателно изображението. Ако има въпрос с избор, дай директно верните опции. Ако е текстови отговор, дай точната дума, число или кратко изречение без излишни уводи."
  },
  qa: {
    label: "2. QA Проверка (PASS / FAIL)",
    text: "Работи като прецизен QA инженер. Провери показаното на екрана спрямо логика, консистенция и грешки. Започни отговора директно с 'PASS:' или 'FAIL:' и посочи в 1-2 изречения конкретната причина."
  },
  code: {
    label: "3. Грешка в код / Терминал",
    text: "Анализирай кода или логовете за грешки на изображението. Посочи точната причина за проблема и дай директно коригирания ред или команда."
  },
  math: {
    label: "4. Математика / Логика (Двойна проверка)",
    text: "Реши задачата внимателно и направи вътрешна двойна проверка на всички изчисления и логически стъпки, след което върни краткия окончателен и верен резултат."
  },
  form: {
    label: "5. Попълване на цяла форма (Много полета)",
    text: "Анализирай всички видими празни или попълваеми полета на формата на изображението и определи най-точната стойност за всяко поле."
  },
  translate: {
    label: "6. Преводач (към Български)",
    text: "Прочети текста от изображението и го преведи точно, естествено и четивно на български език."
  }
};

export const WHISPER_VOICES = [
  { label: "Kore (Женски, уверен)", id: "Kore" },
  { label: "Aoede (Женски, мек)", id: "Aoede" },
  { label: "Zephyr (Женски, ясен)", id: "Zephyr" },
  { label: "Charon (Мъжки, спокоен)", id: "Charon" },
  { label: "Puck (Мъжки, бодър)", id: "Puck" },
  { label: "Fenrir (Мъжки, плътен)", id: "Fenrir" }
];

const SPEED_HINTS = {
  slow: "бавно, спокойно и отчетливо",
  normal: "с нормално и ясно темпо",
  fast: "бързо и стегнато"
};

const NON_VISION_KEYWORDS = [
  "embedding", "imagen", "veo", "lyria", "tts", "audio",
  "live", "transcribe", "aqa", "gemma-3-1b", "gemma-2", "bisect"
];

export function buildPrompt({ presetKey, answerMode, customPrompt, structured }) {
  const preset = PRESET_PROMPTS[presetKey] || PRESET_PROMPTS.test;
  let base = "";

  if (presetKey === "form") {
    base = `${preset.text}
Върни СТРОГО валиден JSON обект без излишен текст:
{"kind": "form", "answer": "кратко резюме на попълненото", "fields": [{"label": "име/етикет на полето от екрана", "value": "точна стойност за попълване"}]}`;
  } else if (structured) {
    base = `${preset.text}
Върни СТРОГО валиден JSON обект без излишен текст около него:
{"kind": "choice" или "text", "answer": "точният кратък отговор", "targets": [{"label": "текст на верния елемент", "box_2d": [ymin, xmin, ymax, xmax]}]}
Правила:
1) Ако има опции за избор (бутони, радио-бутони, чекбоксове, A/B/C/D), задай "kind": "choice", в "answer" напиши верните отговори, а в "targets" сложи координатите [ymin, xmin, ymax, xmax] (0..1000) на ВСЯКА вярна опция.
2) Ако отговорът е свободен текст (дума, число, изречение), задай "kind": "text" и в "answer" дай точния текст (на езика на въпроса или български).`;
    if (answerMode === "detailed") {
      base += `\n3) В "answer" добави кратко и ясно обяснение.`;
    }
  } else if (answerMode === "direct") {
    base = `${preset.text}\nАко на изображението има въпрос или форма, дай директно точния и коректен отговор без излишни уводи, на езика на въпроса (или на български).`;
  } else {
    base = `${preset.text}\nОтговори ясно, точно и обосновано на езика на въпроса (или на български).`;
  }

  if (customPrompt && customPrompt.trim()) {
    base += `\n\nДопълнителна инструкция от потребителя: ${customPrompt.trim()}`;
  }
  return base;
}

export function parseSmartResponse(rawText) {
  let cleaned = (rawText || "").trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const obj = JSON.parse(match[0]);
      if (obj && typeof obj === "object") {
        const targets = Array.isArray(obj.targets)
          ? obj.targets.filter((t) => t && Array.isArray(t.box_2d) && t.box_2d.length === 4)
              .map((t) => ({ label: String(t.label || ""), box_2d: t.box_2d.map(Number) }))
          : [];
        const fields = Array.isArray(obj.fields)
          ? obj.fields.filter((f) => f && f.label != null)
              .map((f) => ({ label: String(f.label || ""), value: String(f.value ?? "") }))
          : [];
        let answer = String(obj.answer || "").trim();
        if (!answer && fields.length) {
          answer = fields.map((f) => `${f.label}: ${f.value}`).join("\n");
        }
        return {
          kind: String(obj.kind || "text").toLowerCase(),
          answer,
          targets,
          fields
        };
      }
    } catch (_) {}
  }
  return { kind: "text", answer: (rawText || "").trim(), targets: [], fields: [] };
}

function extractRestText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const clean = parts.filter((p) => p.text && !p.thought).map((p) => p.text);
  if (clean.length) return clean.join("\n").trim();
  return parts.map((p) => p.text || "").join("\n").trim();
}

export async function generateVisionAnswer({
  apiKey,
  models,
  startIndex,
  autoFallback,
  prompt,
  base64Png,
  onStatus,
  onQuota
}) {
  const candidates = autoFallback ? models.slice(startIndex) : [models[startIndex]];
  let lastErr = null;

  for (const m of candidates) {
    try {
      if (onStatus) onStatus(`Заявка към ${m.label}...`);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m.id)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inlineData: { mimeType: "image/png", data: base64Png } }
              ]
            }
          ]
        })
      });

      if (!res.ok) {
        const errBody = await res.text();
        if (res.status === 429 && onQuota) onQuota(m.id, true);
        const err = new Error(`HTTP ${res.status}: ${errBody.slice(0, 220)}`);
        if (autoFallback && [429, 404, 500, 503].includes(res.status)) {
          lastErr = err;
          continue;
        }
        throw err;
      }

      const data = await res.json();
      const text = extractRestText(data);
      if (!text) throw new Error("Празен отговор от модела.");
      if (onQuota) onQuota(m.id, false);
      return { modelId: m.id, rawText: text };
    } catch (err) {
      lastErr = err;
      if (!autoFallback) break;
    }
  }
  throw lastErr || new Error("Неуспешна заявка към Gemini API.");
}

export async function fetchLiveApiModels(apiKey) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const list = data.models || [];

  const visionRank = new Map(DEFAULT_VISION_MODELS.map((m, i) => [m.id, i]));
  const liveRank = new Map(DEFAULT_LIVE_VOICE_MODELS.map((m, i) => [m.id, i]));

  const vision = [];
  const liveVoice = [];

  for (const m of list) {
    const id = (m.name || "").replace(/^models\//, "");
    const low = id.toLowerCase();
    const methods = m.supportedGenerationMethods || [];
    const disp = m.displayName || id;

    if (!id || low.includes("tts") || low.includes("translate")) continue;

    if (methods.includes("bidiGenerateContent") || low.includes("live") || low.includes("native-audio")) {
      liveVoice.push({ label: disp + ` (${id})`, id });
      continue;
    }

    if (NON_VISION_KEYWORDS.some((k) => low.includes(k))) continue;
    if (methods.length && !methods.includes("generateContent")) continue;

    const ctx = m.inputTokenLimit >= 1000 ? ` / ${Math.round(m.inputTokenLimit / 1000)}K` : "";
    vision.push({ label: `${disp} (${id}${ctx})`, id });
  }

  vision.sort((a, b) => (visionRank.get(a.id) ?? 999) - (visionRank.get(b.id) ?? 999));
  liveVoice.sort((a, b) => (liveRank.get(a.id) ?? 999) - (liveRank.get(b.id) ?? 999));

  const rankedVision = vision.map((m, i) => ({ label: `${i + 1}. ${m.label}`, id: m.id }));
  const rankedLive = liveVoice.map((m, i) => ({ label: `${i + 1}. ${m.label}`, id: m.id }));
  rankedLive.push(DEFAULT_LIVE_VOICE_MODELS[DEFAULT_LIVE_VOICE_MODELS.length - 1]);

  return {
    vision: rankedVision.length ? rankedVision : [...DEFAULT_VISION_MODELS],
    liveVoice: rankedLive.length > 1 ? rankedLive : [...DEFAULT_LIVE_VOICE_MODELS]
  };
}

function pcmChunksToWavBlob(chunks, volumePct) {
  const totalLen = chunks.reduce((acc, u8) => acc + u8.length, 0);
  const pcm = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    pcm.set(c, offset);
    offset += c.length;
  }

  if (volumePct < 98) {
    const factor = Math.max(0.05, Math.min(1, volumePct / 100));
    const view = new DataView(pcm.buffer);
    for (let i = 0; i + 1 < pcm.length; i += 2) {
      const val = view.getInt16(i, true);
      view.setInt16(i, Math.round(val * factor), true);
    }
  }

  const wavBuf = new ArrayBuffer(44 + pcm.length);
  const dv = new DataView(wavBuf);
  const writeStr = (pos, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(pos + i, s.charCodeAt(i)); };

  writeStr(0, "RIFF");
  dv.setUint32(4, 36 + pcm.length, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, 24000, true);
  dv.setUint32(28, 48000, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  writeStr(36, "data");
  dv.setUint32(40, pcm.length, true);
  new Uint8Array(wavBuf, 44).set(pcm);

  return new Blob([wavBuf], { type: "audio/wav" });
}

function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function runLiveWsSession({ apiKey, modelId, voiceName, speedKey, systemText, onSetupReady }) {
  const speedHint = SPEED_HINTS[speedKey] || SPEED_HINTS.normal;
  const fullSys = `RESPOND IN BULGARIAN. YOU MUST RESPOND UNMISTAKABLY IN BULGARIAN. Говори ${speedHint}. ${systemText}`;
  const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pcmChunks = [];
    let transcript = "";
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        try { ws.close(); } catch (_) {}
        resolve({ pcmChunks, transcript: transcript.trim() });
      }
    }, 22000);

    ws.onopen = () => {
      ws.send(JSON.stringify({
        setup: {
          model: `models/${modelId}`,
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              languageCode: "bg"
            }
          },
          outputAudioTranscription: {},
          systemInstruction: { parts: [{ text: fullSys }] }
        }
      }));
    };

    ws.onmessage = async (event) => {
      try {
        const raw = event.data instanceof Blob ? await event.data.text() : event.data;
        const msg = JSON.parse(raw);

        if (msg.setupComplete) {
          onSetupReady(ws);
          return;
        }
        const sc = msg.serverContent;
        if (sc) {
          const parts = sc.modelTurn?.parts || [];
          for (const p of parts) {
            if (p.inlineData?.data) {
              pcmChunks.push(base64ToUint8(p.inlineData.data));
            }
          }
          if (sc.outputTranscription?.text) {
            transcript += sc.outputTranscription.text;
          }
          if (sc.turnComplete && !finished) {
            finished = true;
            clearTimeout(timer);
            try { ws.close(); } catch (_) {}
            resolve({ pcmChunks, transcript: transcript.trim() });
          }
        }
      } catch (_) {}
    };

    ws.onerror = () => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        reject(new Error("WebSocket грешка към Gemini Live API."));
      }
    };

    ws.onclose = (ev) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        if (pcmChunks.length || transcript) {
          resolve({ pcmChunks, transcript: transcript.trim() });
        } else {
          reject(new Error(`Live сесията прекъсна (${ev.reason || ev.code}).`));
        }
      }
    };
  });
}

let activeAudio = null;

export function stopPlayingVoice() {
  if (activeAudio) {
    try { activeAudio.pause(); } catch (_) {}
    activeAudio = null;
  }
  if ("speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch (_) {}
  }
}

export async function speakWithLiveOrLocal({ apiKey, modelId, text, voiceName, speedKey, volumePct, onQuota }) {
  stopPlayingVoice();
  const clean = (text || "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (!clean) return;

  if (modelId !== "browser-speech-local" && apiKey) {
    try {
      const { pcmChunks } = await runLiveWsSession({
        apiKey,
        modelId,
        voiceName,
        speedKey,
        systemText: "Прочети директно на български език точния отговор без уводи и коментари.",
        onSetupReady: (ws) => {
          ws.send(JSON.stringify({
            clientContent: {
              turns: [{ role: "user", parts: [{ text: `Прочети на български ясно само следния отговор:\n${clean}` }] }],
              turnComplete: true
            }
          }));
        }
      });

      if (pcmChunks.length) {
        if (onQuota) onQuota(modelId, false);
        const wavBlob = pcmChunksToWavBlob(pcmChunks, volumePct);
        const url = URL.createObjectURL(wavBlob);
        activeAudio = new Audio(url);
        activeAudio.onended = () => URL.revokeObjectURL(url);
        await activeAudio.play();
        return;
      }
    } catch (_) {
      if (onQuota) onQuota(modelId, true);
    }
  }

  // Резерв: локален гласов синтез на браузъра
  if ("speechSynthesis" in window) {
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = "bg-BG";
    u.volume = Math.max(0.1, Math.min(1, volumePct / 100));
    u.rate = speedKey === "slow" ? 0.85 : speedKey === "fast" ? 1.25 : 1.0;
    window.speechSynthesis.speak(u);
  }
}

export async function askVoiceQuestionLive({ apiKey, modelId, pcm16kBase64Chunks, jpegBase64, voiceName, speedKey, volumePct, onQuota }) {
  stopPlayingVoice();
  const effectiveModel = modelId === "browser-speech-local" ? "gemini-live-1" : modelId;

  const { pcmChunks, transcript } = await runLiveWsSession({
    apiKey,
    modelId: effectiveModel,
    voiceName,
    speedKey,
    systemText: "Виждаш изображението от екрана и чуваш гласовия въпрос на потребителя. Отговори точно, кратко и ясно на български.",
    onSetupReady: (ws) => {
      if (jpegBase64) {
        ws.send(JSON.stringify({
          realtimeInput: { video: { mimeType: "image/jpeg", data: jpegBase64 } }
        }));
      }
      for (const b64 of pcm16kBase64Chunks) {
        ws.send(JSON.stringify({
          realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: b64 } }
        }));
      }
      ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    }
  });

  if (onQuota) onQuota(effectiveModel, false);
  if (pcmChunks.length) {
    const wavBlob = pcmChunksToWavBlob(pcmChunks, volumePct);
    const url = URL.createObjectURL(wavBlob);
    activeAudio = new Audio(url);
    activeAudio.onended = () => URL.revokeObjectURL(url);
    await activeAudio.play();
  }
  return { modelId: effectiveModel, transcript };
}
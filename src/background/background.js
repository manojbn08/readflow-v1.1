/**
 * ReadFlow Background Service Worker
 * Handles: alarm scheduling, API proxy, cross-tab state
 */

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const CONFIG = {
  GEMINI_PROXY_BASE: "https://your-proxy-server.com", // Replace with your proxy URL
  SCORE_INTERVAL_SECONDS: 30,
  DIFFICULTY_THRESHOLD_OCCASIONAL: 60,   // 0–100 scale
  DIFFICULTY_THRESHOLD_PASSIVE: 45,
};

// ─── ALARM: every 30s trigger score evaluation ───────────────────────────────
chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("scoreEval", { periodInMinutes: 0.5 });
  initDefaultSettings();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "scoreEval") {
    broadcastScoreEvaluation();
  }
});

async function broadcastScoreEvaluation() {
  const tabs = await chrome.tabs.query({ active: true });
  for (const tab of tabs) {
    try {
      chrome.tabs.sendMessage(tab.id, { type: "EVALUATE_SCORE" });
    } catch (_) {}
  }
}

// ─── DEFAULT SETTINGS ─────────────────────────────────────────────────────────
async function initDefaultSettings() {
  const existing = await chrome.storage.sync.get("readflowSettings");
  if (!existing.readflowSettings) {
    await chrome.storage.sync.set({
      readflowSettings: {
        profile: "occasional",
        font: "lexend",
        overlay: true,
        overlayColor: "#FFF8E7",
        overlayOpacity: 0.15,
        letterSpacing: "0.12em",
        lineHeight: "1.7",
        readerMode: false,
        enabled: true,
        apiKey: "",
        // Paragraph chunking
        chunkingEnabled: false,
        chunkMaxSentences: 3,
        // Reading ruler
        rulerEnabled: false,
        rulerHeight: 36,
        rulerOpacity: 0.12,
        rulerColor: "#63b3ed",
        rulerMode: "follow",
        // Focus mode
        focusEnabled: false,
        focusStyle: "both",
        focusBlur: 4,
        focusDimOpacity: 0.55,
        focusTransition: 220,
        // Vocabulary tooltips
        vocabEnabled: false,
        vocabTopN: 5,
        // TTS
        ttsEnabled: false,
        ttsRate: 1.0,
        ttsPitch: 1.0,
        ttsVoiceURI: "",
        ttsHighlight: true,
      }
    });
  }
}

// ─── MESSAGE ROUTER ───────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  switch (msg.type) {
    case "GET_SETTINGS":
      chrome.storage.sync.get("readflowSettings").then(r => sendResponse(r.readflowSettings));
      return true;

    case "SET_SETTINGS":
      chrome.storage.sync.set({ readflowSettings: msg.settings }).then(() => sendResponse({ ok: true }));
      return true;

    case "AI_SIMPLIFY":
      handleAiRequest("simplify", msg.text, msg.apiKey).then(sendResponse);
      return true;

    case "AI_DEFINE":
      handleAiRequest("define", msg.word, msg.apiKey).then(sendResponse);
      return true;

    default:
      break;
  }
});

// ─── AI PROXY CALLS ───────────────────────────────────────────────────────────
async function handleAiRequest(endpoint, input, apiKey) {
  const prompts = {
    simplify: `Rewrite the following complex text in plain, clear English (max grade 8 reading level). 
Keep all key information. Be concise. Return only the rewritten text, no preamble.

Text: """${input}"""`,

    define: `Define the word "${input}" in one clear, simple sentence (max 20 words). 
No dictionary jargon. Just plain English. Return only the definition.`
  };

  try {
    // Uses Gemini via your backend proxy — swap URL for direct Gemini if preferred
    const res = await fetch(`${CONFIG.GEMINI_PROXY_BASE}/${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { "X-API-Key": apiKey } : {})
      },
      body: JSON.stringify({
        model: "gemini-2.0-flash",
        prompt: prompts[endpoint],
        max_tokens: endpoint === "simplify" ? 400 : 60
      })
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return { ok: true, result: data.text || data.result || "" };
  } catch (err) {
    // Fallback: direct Gemini API if proxy unavailable and key provided
    if (apiKey) {
      return await callGeminiDirect(prompts[endpoint], apiKey, endpoint === "simplify" ? 400 : 60);
    }
    return { ok: false, error: err.message };
  }
}

async function callGeminiDirect(prompt, apiKey, maxTokens) {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: maxTokens, temperature: 0.3 }
        })
      }
    );
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return { ok: true, result: text.trim() };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * ReadFlow Popup Script
 * Binds all UI controls to chrome.storage settings
 */

let settings = {};

// ─── RENDER FROM SETTINGS ─────────────────────────────────────────────────────
function renderUI() {
  // Enable toggle
  document.getElementById("enabledToggle").checked = settings.enabled;

  // Profile
  document.querySelectorAll(".rf-profile-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.profile === settings.profile);
  });

  // Font
  document.querySelectorAll(".rf-font-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.font === settings.font);
  });

  // Typography
  const ls = document.getElementById("letterSpacing");
  ls.value = parseFloat(settings.letterSpacing) || 0.12;
  document.getElementById("letterSpacingVal").textContent = ls.value + "em";

  const lh = document.getElementById("lineHeight");
  lh.value = parseFloat(settings.lineHeight) || 1.7;
  document.getElementById("lineHeightVal").textContent = lh.value;

  // Overlay
  document.getElementById("overlayToggle").checked = settings.overlay;

  document.querySelectorAll(".rf-color-swatch").forEach(sw => {
    sw.classList.toggle("active", sw.dataset.color === settings.overlayColor);
  });

  const op = document.getElementById("overlayOpacity");
  op.value = settings.overlayOpacity || 0.15;
  document.getElementById("overlayOpacityVal").textContent =
    Math.round((settings.overlayOpacity || 0.15) * 100) + "%";

  // API key
  const apiKey = document.getElementById("apiKey");
  if (settings.apiKey) apiKey.value = settings.apiKey;

  // Paragraph chunking
  document.getElementById("chunkingToggle").checked = !!settings.chunkingEnabled;
  const cms = document.getElementById("chunkMaxSentences");
  cms.value = settings.chunkMaxSentences ?? 3;
  document.getElementById("chunkMaxSentencesVal").textContent = cms.value;

  // Reading ruler
  document.getElementById("rulerToggle").checked = !!settings.rulerEnabled;

  document.querySelectorAll(".rf-mode-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.mode === (settings.rulerMode || "follow"));
  });

  const rh = document.getElementById("rulerHeight");
  rh.value = settings.rulerHeight ?? 36;
  document.getElementById("rulerHeightVal").textContent = rh.value + "px";

  const ro = document.getElementById("rulerOpacity");
  ro.value = settings.rulerOpacity ?? 0.12;
  document.getElementById("rulerOpacityVal").textContent =
    Math.round((settings.rulerOpacity ?? 0.12) * 100) + "%";

  document.querySelectorAll("#rulerColorPresets .rf-color-swatch").forEach(sw => {
    sw.classList.toggle("active", sw.dataset.color === (settings.rulerColor || "#63b3ed"));
  });

  updateRulerPreview();

  // Focus mode
  document.getElementById("focusToggle").checked = !!settings.focusEnabled;

  const focusStyle = settings.focusStyle || "both";
  document.querySelectorAll("[data-focus-style]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.focusStyle === focusStyle);
  });

  const fd = document.getElementById("focusDimOpacity");
  fd.value = settings.focusDimOpacity ?? 0.55;
  document.getElementById("focusDimOpacityVal").textContent =
    Math.round((settings.focusDimOpacity ?? 0.55) * 100) + "%";

  const fb = document.getElementById("focusBlur");
  fb.value = settings.focusBlur ?? 4;
  document.getElementById("focusBlurVal").textContent = (settings.focusBlur ?? 4) + "px";

  const ft = document.getElementById("focusTransition");
  ft.value = settings.focusTransition ?? 220;
  document.getElementById("focusTransitionVal").textContent = (settings.focusTransition ?? 220) + "ms";

  // Show/hide blur row based on style
  updateBlurRowVisibility(focusStyle);
  updateFocusPreview();

  // Vocabulary tooltips
  document.getElementById("vocabToggle").checked = !!settings.vocabEnabled;
  const vn = document.getElementById("vocabTopN");
  vn.value = settings.vocabTopN ?? 5;
  document.getElementById("vocabTopNVal").textContent = vn.value;

  // TTS
  document.getElementById("ttsToggle").checked = !!settings.ttsEnabled;
  const tr = document.getElementById("ttsRate");
  tr.value = settings.ttsRate ?? 1.0;
  document.getElementById("ttsRateVal").textContent = parseFloat(tr.value).toFixed(1) + "×";

  const tp = document.getElementById("ttsPitch");
  tp.value = settings.ttsPitch ?? 1.0;
  document.getElementById("ttsPitchVal").textContent = parseFloat(tp.value).toFixed(1);

  document.getElementById("ttsHighlight").checked = settings.ttsHighlight !== false;

  // Populate voice list from active tab
  populateTTSVoices(settings.ttsVoiceURI || "");
}

// ─── BIND EVENTS ──────────────────────────────────────────────────────────────
function bindEvents() {
  // Enable toggle
  document.getElementById("enabledToggle").addEventListener("change", e => {
    save({ enabled: e.target.checked });
  });

  // Profile
  document.querySelectorAll(".rf-profile-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".rf-profile-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      save({ profile: btn.dataset.profile });
    });
  });

  // Font
  document.querySelectorAll(".rf-font-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".rf-font-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      save({ font: btn.dataset.font });
    });
  });

  // Letter spacing
  document.getElementById("letterSpacing").addEventListener("input", e => {
    const v = parseFloat(e.target.value).toFixed(2);
    document.getElementById("letterSpacingVal").textContent = v + "em";
    save({ letterSpacing: v + "em" });
  });

  // Line height
  document.getElementById("lineHeight").addEventListener("input", e => {
    const v = parseFloat(e.target.value).toFixed(2);
    document.getElementById("lineHeightVal").textContent = v;
    save({ lineHeight: v });
  });

  // Overlay toggle
  document.getElementById("overlayToggle").addEventListener("change", e => {
    save({ overlay: e.target.checked });
  });

  // Color swatches
  document.querySelectorAll(".rf-color-swatch").forEach(sw => {
    sw.addEventListener("click", () => {
      document.querySelectorAll(".rf-color-swatch").forEach(s => s.classList.remove("active"));
      sw.classList.add("active");
      save({ overlayColor: sw.dataset.color });
    });
  });

  // Overlay opacity
  document.getElementById("overlayOpacity").addEventListener("input", e => {
    const v = parseFloat(e.target.value);
    document.getElementById("overlayOpacityVal").textContent = Math.round(v * 100) + "%";
    save({ overlayOpacity: v });
  });

  // Reader mode button
  document.getElementById("readerModeBtn").addEventListener("click", async () => {
    const newVal = !settings.readerMode;
    await save({ readerMode: newVal });
    const btn = document.getElementById("readerModeBtn");
    btn.textContent = newVal ? "📖 Reader Mode: ON" : "📖 Activate Reader Mode";
    // Push to active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      chrome.tabs.sendMessage(tab.id, { type: "SETTINGS_CHANGED", settings });
    }
  });

  // API key save
  document.getElementById("apiSave").addEventListener("click", () => {
    const key = document.getElementById("apiKey").value.trim();
    save({ apiKey: key });
    const btn = document.getElementById("apiSave");
    btn.textContent = "✓ Saved";
    setTimeout(() => btn.textContent = "Save", 1500);
  });

  // ─── PARAGRAPH CHUNKING ─────────────────────────────────────────────────
  document.getElementById("chunkingToggle").addEventListener("change", e => {
    save({ chunkingEnabled: e.target.checked });
  });

  document.getElementById("chunkMaxSentences").addEventListener("input", e => {
    const v = parseInt(e.target.value);
    document.getElementById("chunkMaxSentencesVal").textContent = v;
    updateChunkPreview(v);
    save({ chunkMaxSentences: v });
  });

  // ─── FOCUS MODE ──────────────────────────────────────────────────────────
  document.getElementById("focusToggle").addEventListener("change", e => {
    save({ focusEnabled: e.target.checked });
  });

  document.querySelectorAll("[data-focus-style]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-focus-style]").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const style = btn.dataset.focusStyle;
      updateBlurRowVisibility(style);
      updateFocusPreview();
      save({ focusStyle: style });
    });
  });

  document.getElementById("focusDimOpacity").addEventListener("input", e => {
    const v = parseFloat(e.target.value);
    document.getElementById("focusDimOpacityVal").textContent = Math.round(v * 100) + "%";
    updateFocusPreview();
    save({ focusDimOpacity: v });
  });

  document.getElementById("focusBlur").addEventListener("input", e => {
    const v = parseInt(e.target.value);
    document.getElementById("focusBlurVal").textContent = v + "px";
    updateFocusPreview();
    save({ focusBlur: v });
  });

  document.getElementById("focusTransition").addEventListener("input", e => {
    const v = parseInt(e.target.value);
    document.getElementById("focusTransitionVal").textContent = v + "ms";
    save({ focusTransition: v });
  });

  // ─── VOCABULARY TOOLTIPS ─────────────────────────────────────────────────
  document.getElementById("vocabToggle").addEventListener("change", e => {
    save({ vocabEnabled: e.target.checked });
  });

  document.getElementById("vocabTopN").addEventListener("input", e => {
    const v = parseInt(e.target.value);
    document.getElementById("vocabTopNVal").textContent = v;
    save({ vocabTopN: v });
  });

  // ─── TTS ─────────────────────────────────────────────────────────────────
  document.getElementById("ttsToggle").addEventListener("change", e => {
    save({ ttsEnabled: e.target.checked });
  });

  document.getElementById("ttsRate").addEventListener("input", e => {
    const v = parseFloat(e.target.value).toFixed(2);
    document.getElementById("ttsRateVal").textContent = parseFloat(v).toFixed(1) + "×";
    save({ ttsRate: parseFloat(v) });
  });

  document.getElementById("ttsPitch").addEventListener("input", e => {
    const v = parseFloat(e.target.value).toFixed(2);
    document.getElementById("ttsPitchVal").textContent = parseFloat(v).toFixed(1);
    save({ ttsPitch: parseFloat(v) });
  });

  document.getElementById("ttsHighlight").addEventListener("change", e => {
    save({ ttsHighlight: e.target.checked });
  });

  document.getElementById("ttsVoiceSelect").addEventListener("change", e => {
    save({ ttsVoiceURI: e.target.value });
  });

  document.getElementById("ttsTestBtn").addEventListener("click", async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;
    chrome.tabs.sendMessage(tab.id, { type: "TTS_TEST" }).catch(() => {});
  });
}

// ─── READING RULER BINDINGS (continued) ──────────────────────────────────────
function bindRulerEvents() {
  const rulerToggle = document.getElementById("rulerToggle");
  if (!rulerToggle || rulerToggle.dataset.bound) return;
  rulerToggle.dataset.bound = "1";

  rulerToggle.addEventListener("change", e => {
    save({ rulerEnabled: e.target.checked });
  });

  document.querySelectorAll(".rf-mode-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".rf-mode-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      save({ rulerMode: btn.dataset.mode });
    });
  });

  document.getElementById("rulerHeight").addEventListener("input", e => {
    const v = parseInt(e.target.value);
    document.getElementById("rulerHeightVal").textContent = v + "px";
    updateRulerPreview();
    save({ rulerHeight: v });
  });

  document.getElementById("rulerOpacity").addEventListener("input", e => {
    const v = parseFloat(e.target.value);
    document.getElementById("rulerOpacityVal").textContent = Math.round(v * 100) + "%";
    updateRulerPreview();
    save({ rulerOpacity: v });
  });

  document.querySelectorAll("#rulerColorPresets .rf-color-swatch").forEach(sw => {
    sw.addEventListener("click", () => {
      document.querySelectorAll("#rulerColorPresets .rf-color-swatch")
        .forEach(s => s.classList.remove("active"));
      sw.classList.add("active");
      updateRulerPreview();
      save({ rulerColor: sw.dataset.color });
    });
  });
}

// ─── SAVE & NOTIFY ────────────────────────────────────────────────────────────
async function save(patch) {
  settings = { ...settings, ...patch };
  await new Promise(r =>
    chrome.runtime.sendMessage({ type: "SET_SETTINGS", settings }, r)
  );

  // Notify active tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    chrome.tabs.sendMessage(tab.id, { type: "SETTINGS_CHANGED", settings }).catch(() => {});
  }
}

// ─── LOAD SCORE FROM STORAGE ──────────────────────────────────────────────────
async function loadCurrentScore() {
  const stored = await chrome.storage.session.get("lastScore").catch(() => ({}));
  if (stored?.lastScore) {
    renderScore(stored.lastScore);
  }
}

// ─── LISTEN FOR SCORE UPDATES ─────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "SCORE_UPDATE") {
    renderScore(msg);
    chrome.storage.session.set({ lastScore: msg }).catch(() => {});
  }
});

function renderScore({ score, breakdown }) {
  const num = document.getElementById("scoreNum");
  const title = document.getElementById("scoreTitle");
  const breakdownEl = document.getElementById("scoreBreakdown");
  const ring = document.getElementById("ringFill");

  num.textContent = score;

  if (score >= 60) {
    title.textContent = "High difficulty detected";
    num.style.color = "#FC8181";
    ring.style.stroke = "#FC8181";
  } else if (score >= 35) {
    title.textContent = "Moderate difficulty";
    num.style.color = "#ECC94B";
    ring.style.stroke = "#ECC94B";
  } else {
    title.textContent = "Reading comfortably";
    num.style.color = "#48bb78";
    ring.style.stroke = "#48bb78";
  }

  // Animate ring: circumference = 2πr = ~213.6
  const offset = 213.6 - (score / 100) * 213.6;
  ring.style.strokeDashoffset = offset;

  if (breakdown) {
    breakdownEl.innerHTML = `
      <span>↔ Scroll regressions: ${breakdown.scrollRegressions}</span>
      <span>⏱ Avg hover dwell: ${breakdown.avgHoverDwell}ms</span>
      <span>📋 Copies: ${breakdown.copies}</span>
    `;
  }
}

// ─── LIVE PREVIEW HELPERS ─────────────────────────────────────────────────────

function updateRulerPreview() {
  const band = document.getElementById("rulerPreviewBand");
  if (!band) return;
  const color = document.querySelector("#rulerColorPresets .rf-color-swatch.active")
    ?.dataset.color || "#63b3ed";
  const opacity = parseFloat(document.getElementById("rulerOpacity")?.value || 0.12);
  const height = parseInt(document.getElementById("rulerHeight")?.value || 36);

  band.style.background = hexToRgbaPopup(color, opacity);
  band.style.height = Math.min(height, 30) + "px";
}

function updateBlurRowVisibility(style) {
  const row = document.getElementById("focusBlurRow");
  if (!row) return;
  row.style.display = (style === "dim") ? "none" : "flex";
}

function updateFocusPreview() {
  const activeStyle = document.querySelector("[data-focus-style].active")?.dataset.focusStyle || "both";
  const dimOpacity  = parseFloat(document.getElementById("focusDimOpacity")?.value || 0.55);
  const blurPx      = parseInt(document.getElementById("focusBlur")?.value || 4);

  const inactiveOpacity = Math.max(0.08, 1 - dimOpacity * 1.1);
  const blurVal = activeStyle !== "dim" ? blurPx : 0;
  const dimVal  = activeStyle !== "blur" ? inactiveOpacity : 1;

  document.querySelectorAll(".rf-focus-prev-inactive").forEach(el => {
    el.style.opacity = dimVal;
    el.style.filter  = blurVal > 0 ? `blur(${Math.min(blurPx * 0.3, 1.5)}px)` : "none";
  });
}

function updateChunkPreview(maxSentences) {
  const preview = document.getElementById("chunkPreview");
  if (!preview) return;
  const allBlocks = [
    "Long articles are exhausting when they never break.",
    "Your eyes lose their place in the middle of a paragraph.",
    "ReadFlow splits the wall of text into smaller pieces.",
    "Each block gets a breath of space so you can track it.",
    "Reading becomes easier one chunk at a time.",
    "You decide how many sentences fit in each block."
  ];
  const chunks = [];
  for (let i = 0; i < allBlocks.length; i += maxSentences) {
    chunks.push(allBlocks.slice(i, i + maxSentences).join(" "));
  }
  preview.innerHTML = chunks.map(c =>
    `<div class="rf-chunk-block">${c}</div>`
  ).join("");
}

function hexToRgbaPopup(hex, opacity) {
  const c = hex.replace("#", "");
  const r = parseInt(c.slice(0,2),16), g = parseInt(c.slice(2,4),16), b = parseInt(c.slice(4,6),16);
  return `rgba(${r},${g},${b},${opacity})`;
}

// ─── TTS VOICE POPULATION ─────────────────────────────────────────────────────
function populateTTSVoices(selectedURI) {
  const sel = document.getElementById("ttsVoiceSelect");
  if (!sel) return;

  // Ask active tab for available voices via a quick probe
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab) return;
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => speechSynthesis.getVoices().map(v => ({ name: v.name, uri: v.voiceURI, lang: v.lang }))
    }, (results) => {
      const voices = results?.[0]?.result || [];
      if (!voices.length) return;

      sel.innerHTML = '<option value="">Default</option>';
      voices
        .filter(v => v.lang.startsWith("en"))
        .forEach(v => {
          const opt = document.createElement("option");
          opt.value = v.uri;
          opt.textContent = `${v.name} (${v.lang})`;
          opt.selected = v.uri === selectedURI;
          sel.appendChild(opt);
        });
    });
  });
}

// ─── GO ───────────────────────────────────────────────────────────────────────
async function init() {
  settings = await new Promise(r =>
    chrome.runtime.sendMessage({ type: "GET_SETTINGS" }, r)
  );
  if (!settings) return;
  renderUI();
  bindEvents();
  bindRulerEvents();
  loadCurrentScore();
}

init();

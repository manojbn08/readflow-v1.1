/**
 * ReadFlow Content Script
 * Orchestrates: BehaviorTracker + StyleEngine + SpaObserver + WordHelper
 */

(async () => {
  // ─── LOAD SETTINGS ─────────────────────────────────────────────────────────
  let settings = await new Promise(resolve => {
    chrome.runtime.sendMessage({ type: "GET_SETTINGS" }, resolve);
  });

  if (!settings || !settings.enabled) return;

  ReadFlowWords.updateSettings(settings);
  ReadFlowChunker.updateSettings(settings);
  ReadFlowRuler.updateSettings(settings);
  ReadFlowFocus.updateSettings(settings);
  ReadFlowVocab.updateSettings(settings);
  ReadFlowTTS.updateSettings(settings);

  // ─── PROFILE LOGIC ────────────────────────────────────────────────────────
  // dyslexic = always on; occasional = on when score >= 60; passive = ML decides
  const PROFILE_THRESHOLDS = {
    dyslexic: 0,
    occasional: 60,
    passive: 45,
  };

  let stylesApplied = false;

  function shouldApplyStyles(score) {
    const threshold = PROFILE_THRESHOLDS[settings.profile] ?? 60;
    return score >= threshold;
  }

  function applyAll() {
    if (stylesApplied) return;
    ReadFlowStyle.applyStyles(settings);
    if (settings.overlay) {
      ReadFlowStyle.applyOverlay(settings.overlayColor, settings.overlayOpacity);
    }
    ReadFlowWords.processTextNodes();
    if (settings.readerMode) {
      ReadFlowStyle.enableReaderMode();
    }
    // Paragraph chunking
    if (settings.chunkingEnabled) {
      ReadFlowChunker.chunkDocument();
    }
    // Reading ruler
    if (settings.rulerEnabled) {
      ReadFlowRuler.enable(settings);
    }
    // Focus mode
    if (settings.focusEnabled) {
      ReadFlowFocus.enable(settings);
    }
    // Vocabulary tooltips — runs after wordHelper has wrapped spans
    if (settings.vocabEnabled) {
      ReadFlowVocab.enable();
    }
    // TTS is always available once enabled; no explicit activation needed
    stylesApplied = true;
  }

  function removeAll() {
    if (!stylesApplied) return;
    ReadFlowStyle.removeStyles();
    ReadFlowStyle.removeOverlay();
    ReadFlowStyle.disableReaderMode();
    ReadFlowRuler.disable();
    ReadFlowFocus.disable();
    ReadFlowTTS.stop();
    ReadFlowVocab.reset();
    stylesApplied = false;
  }

  // ─── INITIAL APPLY (for dyslexic profile) ─────────────────────────────────
  if (settings.profile === "dyslexic") {
    applyAll();
  }

  // ─── SCORE EVALUATION (every 30s via alarm) ───────────────────────────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type !== "EVALUATE_SCORE") return;

    const { total, breakdown } = ReadFlowTracker.calculateScore();
    ReadFlowTracker.resetWindow();

    ReadFlowStyle.showScoreBadge(total);

    const apply = shouldApplyStyles(total);
    if (apply) {
      applyAll();
    } else if (settings.profile !== "dyslexic") {
      // For occasional/passive, don't force-remove if user is currently reading fine
      // but don't add styles if score is low
    }

    // Notify popup of new score
    chrome.runtime.sendMessage({
      type: "SCORE_UPDATE",
      score: total,
      breakdown,
      url: location.href
    }).catch(() => {});
  });

  // ─── SETTINGS UPDATE FROM POPUP ───────────────────────────────────────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type !== "SETTINGS_CHANGED") return;
    settings = msg.settings;
    ReadFlowWords.updateSettings(settings);
    ReadFlowChunker.updateSettings(settings);
    ReadFlowRuler.updateSettings(settings);
    ReadFlowFocus.updateSettings(settings);
    ReadFlowVocab.updateSettings(settings);
    ReadFlowTTS.updateSettings(settings);

    if (!settings.enabled) {
      removeAll();
      return;
    }

    if (settings.profile === "dyslexic" || stylesApplied) {
      ReadFlowStyle.applyStyles(settings);
      if (settings.overlay) {
        ReadFlowStyle.applyOverlay(settings.overlayColor, settings.overlayOpacity);
      } else {
        ReadFlowStyle.removeOverlay();
      }
    }

    // Ruler — can be toggled independently
    if (settings.rulerEnabled) {
      ReadFlowRuler.enable(settings);
    } else {
      ReadFlowRuler.disable();
    }

    // Focus mode — can be toggled independently
    if (settings.focusEnabled) {
      ReadFlowFocus.enable(settings);
    } else {
      ReadFlowFocus.disable();
    }

    // Chunking — apply to any new content (already-chunked nodes are skipped)
    if (settings.chunkingEnabled && stylesApplied) {
      ReadFlowChunker.chunkDocument();
    }

    // Vocab tooltips
    if (settings.vocabEnabled && stylesApplied) {
      ReadFlowVocab.enable();
    } else if (!settings.vocabEnabled) {
      ReadFlowVocab.reset();
    }
  });

  // ─── TTS TEST MESSAGE FROM POPUP ──────────────────────────────────────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type !== "TTS_TEST") return;
    const firstPara = document.querySelector("p, article p, main p");
    if (firstPara) ReadFlowTTS.speak(firstPara);
  });

  // ─── CONTEXT MENU: SIMPLIFY ────────────────────────────────────────────────
  document.addEventListener("mouseup", async () => {
    const selected = window.getSelection()?.toString().trim();
    if (!selected || selected.length < 20 || selected.length > 2000) return;

    // Show a small "Simplify" button near selection
    const oldBtn = document.getElementById("rf-simplify-btn");
    if (oldBtn) oldBtn.remove();

    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    const btn = document.createElement("button");
    btn.id = "rf-simplify-btn";
    btn.textContent = "✨ Simplify";
    btn.style.cssText = `
      position: fixed;
      top: ${rect.bottom + window.scrollY + 6}px;
      left: ${rect.left + window.scrollX}px;
      z-index: 2147483646;
      background: #1a1a2e;
      color: #e8e8f0;
      border: 1px solid rgba(99,179,237,0.5);
      border-radius: 6px;
      padding: 5px 12px;
      font-size: 13px;
      cursor: pointer;
      font-family: 'Lexend', sans-serif;
      letter-spacing: 0.05em;
    `;

    btn.style.top = `${rect.bottom + 8}px`;
    btn.style.left = `${rect.left}px`;
    btn.style.position = "fixed";

    document.body.appendChild(btn);

    btn.onclick = async () => {
      btn.textContent = "⏳ Simplifying…";
      btn.disabled = true;

      const res = await new Promise(r =>
        chrome.runtime.sendMessage({ type: "AI_SIMPLIFY", text: selected, apiKey: settings.apiKey || "" }, r)
      );

      btn.remove();

      if (res?.ok) {
        // Replace selection with simplified text visually
        showSimplifiedOverlay(selected, res.result, rect);
      } else {
        showSimplifiedOverlay(selected, "⚠️ Simplification failed. Please add your Gemini API key in ReadFlow settings.", rect);
      }
    };

    // Auto-hide after 4s
    setTimeout(() => btn?.remove(), 4000);
  });

  function showSimplifiedOverlay(original, simplified, rect) {
    const old = document.getElementById("rf-simplified-box");
    if (old) old.remove();

    const box = document.createElement("div");
    box.id = "rf-simplified-box";
    box.style.cssText = `
      position: fixed;
      top: ${Math.min(rect.bottom + 8, window.innerHeight - 200)}px;
      left: ${Math.max(8, Math.min(rect.left, window.innerWidth - 360))}px;
      z-index: 2147483646;
      background: #1a1a2e;
      color: #e8e8f0;
      border: 1px solid rgba(99,179,237,0.4);
      border-radius: 12px;
      padding: 16px 18px;
      max-width: 340px;
      font-family: 'Lexend', sans-serif;
      font-size: 14px;
      line-height: 1.7;
      box-shadow: 0 12px 40px rgba(0,0,0,0.5);
    `;
    box.innerHTML = `
      <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.1em;color:#63b3ed;margin-bottom:8px">
        ✨ Simplified
      </div>
      <div style="color:#e8e8f0">${simplified}</div>
      <div style="margin-top:12px;display:flex;gap:8px">
        <button id="rf-copy-simplified" style="background:rgba(99,179,237,0.15);color:#63b3ed;border:1px solid rgba(99,179,237,0.3);border-radius:6px;padding:4px 10px;font-size:12px;cursor:pointer;font-family:inherit">
          Copy
        </button>
        <button id="rf-close-simplified" style="background:rgba(255,255,255,0.06);color:#aaa;border:1px solid rgba(255,255,255,0.1);border-radius:6px;padding:4px 10px;font-size:12px;cursor:pointer;font-family:inherit">
          Close
        </button>
      </div>
    `;

    document.body.appendChild(box);
    document.getElementById("rf-copy-simplified").onclick = () => {
      navigator.clipboard.writeText(simplified);
    };
    document.getElementById("rf-close-simplified").onclick = () => box.remove();

    setTimeout(() => box?.remove(), 20000);
  }

  // ─── SPA OBSERVER ─────────────────────────────────────────────────────────
  ReadFlowSPA.startObserving((reason) => {
    if (!stylesApplied) return;
    setTimeout(() => {
      ReadFlowWords.processTextNodes();
      if (settings.chunkingEnabled) ReadFlowChunker.chunkDocument();
      if (settings.overlay) ReadFlowStyle.applyOverlay(settings.overlayColor, settings.overlayOpacity);
      if (settings.vocabEnabled) ReadFlowVocab.enable();
      if (settings.focusEnabled && reason === "navigation") {
        ReadFlowFocus.disable();
        setTimeout(() => ReadFlowFocus.enable(settings), 300);
      }
      // Stop any in-flight TTS on page navigation
      if (reason === "navigation") ReadFlowTTS.stop();
    }, 600);
  });

})();

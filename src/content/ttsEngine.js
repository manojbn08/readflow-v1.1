/**
 * ReadFlow TTS Engine
 *
 * Text-to-speech via the Web SpeechSynthesis API with real-time word
 * highlight synchronisation.
 *
 * Two sync strategies, chosen automatically:
 *
 *   A) Boundary events  — the browser fires `boundary` with charIndex each
 *      time a new word starts. We map charIndex → rf-word span and highlight.
 *      Supported in Chrome/Edge. Reliable and frame-accurate.
 *
 *   B) Timer fallback   — Safari and some Firefox builds never fire boundary
 *      events. We detect this after the first 600 ms of speech and switch to
 *      a per-word setTimeout chain. Each word's delay is estimated from the
 *      average reading rate adjusted for the current speech rate setting.
 *
 * Public API (attached to window.ReadFlowTTS):
 *   speak(element)        — speak all text inside an element, sync highlights
 *   speakWord(word)       — speak a single word (used by vocab tooltip)
 *   speakSelection()      — speak current window selection
 *   pause() / resume()   — toggle pause
 *   stop()               — cancel speech and clear all highlights
 *   updateSettings(s)    — live-update rate/pitch/voice/enabled
 *   isPlaying()          — boolean
 *
 * Settings:
 *   ttsEnabled     {boolean}
 *   ttsRate        {number}   0.5 – 2.0  (default 1.0)
 *   ttsPitch       {number}   0.5 – 2.0  (default 1.0)
 *   ttsVoiceURI    {string}   SpeechSynthesisVoice.voiceURI  (default "")
 *   ttsHighlight   {boolean}  whether to highlight words  (default true)
 */

window.ReadFlowTTS = (() => {

  // ─── STATE ────────────────────────────────────────────────────────────────
  let cfg = {
    rate: 1.0,
    pitch: 1.0,
    voiceURI: "",
    highlight: true,
    enabled: true,
  };

  let synth        = window.speechSynthesis;
  let utterance    = null;
  let playing      = false;
  let paused       = false;

  // Word map: [{word, span, charStart, charEnd}]
  let wordMap      = [];
  let currentIdx   = -1;

  // Fallback timer
  let fallbackTimers = [];
  let boundaryFired  = false;
  let boundaryCheckTimer = null;

  // Floating TTS bar
  let barEl = null;

  // ─── VOICE LOADING ────────────────────────────────────────────────────────
  function getVoice() {
    const voices = synth.getVoices();
    if (!voices.length) return null;
    if (cfg.voiceURI) {
      return voices.find(v => v.voiceURI === cfg.voiceURI) || voices[0];
    }
    // Prefer a natural English voice
    return (
      voices.find(v => v.lang.startsWith("en") && v.localService) ||
      voices.find(v => v.lang.startsWith("en")) ||
      voices[0]
    );
  }

  // ─── BUILD WORD MAP FROM ELEMENT ─────────────────────────────────────────
  /**
   * Walk the element's rf-word spans and build a flat array pairing each
   * word string to its span and its char offset within the full text string
   * we'll pass to the utterance.
   */
  function buildWordMap(el) {
    const spans = [...el.querySelectorAll("span.rf-word")];
    if (spans.length === 0) return { text: el.innerText || "", map: [] };

    const parts = [];
    const map   = [];
    let charPos = 0;

    // We reconstruct the text by walking ALL child nodes in order so that
    // spacing between spans is preserved and charIndex lines up correctly.
    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.textContent);
        charPos += node.textContent.length;
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.classList.contains("rf-word")) {
          const word = node.textContent;
          const start = charPos;
          parts.push(word);
          map.push({ word, span: node, charStart: start, charEnd: start + word.length });
          charPos += word.length;
        } else {
          // Non-word span (e.g. rf-chunk-dot) — still walk children
          for (const child of node.childNodes) walk(child);
        }
      }
    }

    for (const child of el.childNodes) walk(child);

    return { text: parts.join(""), map };
  }

  // ─── HIGHLIGHT WORD ───────────────────────────────────────────────────────
  function highlightWord(idx) {
    if (!cfg.highlight) return;

    // Clear previous
    if (currentIdx >= 0 && wordMap[currentIdx]) {
      wordMap[currentIdx].span?.classList.remove("rf-tts-active");
    }
    currentIdx = idx;
    if (idx >= 0 && idx < wordMap.length) {
      wordMap[idx].span?.classList.add("rf-tts-active");

      // Scroll into view if needed
      const span = wordMap[idx].span;
      if (span) {
        const rect = span.getBoundingClientRect();
        if (rect.bottom > window.innerHeight || rect.top < 0) {
          span.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      }
    }

    updateBarProgress(idx);
  }

  function clearHighlights() {
    wordMap.forEach(w => w.span?.classList.remove("rf-tts-active"));
    currentIdx = -1;
  }

  // ─── BOUNDARY EVENT → WORD INDEX ─────────────────────────────────────────
  function charIndexToWordIdx(charIndex) {
    // Binary search for the word whose charStart ≤ charIndex < charEnd
    let lo = 0, hi = wordMap.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (wordMap[mid].charEnd <= charIndex) lo = mid + 1;
      else if (wordMap[mid].charStart > charIndex) hi = mid - 1;
      else return mid;
    }
    // Fallback: find nearest
    return wordMap.findIndex(w => w.charStart >= charIndex);
  }

  // ─── TIMER FALLBACK ───────────────────────────────────────────────────────
  /**
   * Estimate time (ms) to speak a word.
   * Average speech = ~150 wpm = ~400ms/word at rate 1.0.
   * We scale by word length slightly (longer words take more time).
   */
  function wordDurationMs(word) {
    const base = 380 / cfg.rate;
    const lengthBonus = Math.max(0, (word.length - 4)) * 30 / cfg.rate;
    return base + lengthBonus;
  }

  function startTimerFallback() {
    cancelFallbackTimers();
    let delay = 0;
    wordMap.forEach((entry, idx) => {
      const dur = wordDurationMs(entry.word);
      const t = setTimeout(() => {
        if (!playing) return;
        highlightWord(idx);
      }, delay);
      fallbackTimers.push(t);
      delay += dur;
    });
  }

  function cancelFallbackTimers() {
    fallbackTimers.forEach(clearTimeout);
    fallbackTimers = [];
  }

  // ─── SPEAK CORE ───────────────────────────────────────────────────────────
  function speakText(text, map, label) {
    stop(); // cancel any in-progress speech

    wordMap    = map;
    currentIdx = -1;
    boundaryFired = false;

    utterance = new SpeechSynthesisUtterance(text);
    utterance.rate  = cfg.rate;
    utterance.pitch = cfg.pitch;
    utterance.lang  = "en-US";

    const voice = getVoice();
    if (voice) utterance.voice = voice;

    // ── Boundary events (Strategy A) ──────────────────────────────────────
    utterance.addEventListener("boundary", (e) => {
      if (e.name !== "word") return;
      boundaryFired = true;
      clearTimeout(boundaryCheckTimer);
      cancelFallbackTimers();   // boundary events working — ditch the timers
      const idx = charIndexToWordIdx(e.charIndex);
      if (idx >= 0) highlightWord(idx);
    });

    // ── Start: detect if boundary events will ever fire ───────────────────
    utterance.addEventListener("start", () => {
      playing = true;
      paused  = false;
      updateBar();

      // Give browser 600ms to fire at least one boundary event.
      // If none arrives, assume fallback needed.
      boundaryCheckTimer = setTimeout(() => {
        if (!boundaryFired && playing) {
          startTimerFallback();
        }
      }, 600);
    });

    utterance.addEventListener("end", () => {
      playing = false;
      paused  = false;
      clearHighlights();
      cancelFallbackTimers();
      updateBar();
      // Auto-hide bar after 2s
      setTimeout(hideBar, 2000);
    });

    utterance.addEventListener("error", (e) => {
      if (e.error === "interrupted") return; // user stopped it, not an error
      console.warn("[ReadFlow TTS] error:", e.error);
      playing = false;
      updateBar();
    });

    utterance.addEventListener("pause", () => { paused = true; updateBar(); });
    utterance.addEventListener("resume", () => { paused = false; updateBar(); });

    showBar(label || "Reading…");
    synth.speak(utterance);
  }

  // ─── PUBLIC: SPEAK ELEMENT ───────────────────────────────────────────────
  function speak(el) {
    if (!el) return;
    const { text, map } = buildWordMap(el);
    if (!text.trim()) return;
    const label = `${map.length} words`;
    speakText(text, map, label);
  }

  // ─── PUBLIC: SPEAK SELECTION ─────────────────────────────────────────────
  function speakSelection() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;

    // Try to find the containing rf-word spans
    const range = sel.getRangeAt(0);
    const container = range.commonAncestorContainer.parentElement?.closest(
      "p, li, article, section, [data-rf-chunk]"
    );

    if (container) {
      speak(container);
    } else {
      // Fallback: no span map, speak raw text without highlights
      const text = sel.toString().trim();
      if (text) speakText(text, [], "Selection");
    }
  }

  // ─── PUBLIC: SPEAK SINGLE WORD ───────────────────────────────────────────
  function speakWord(word) {
    const u = new SpeechSynthesisUtterance(word);
    u.rate  = Math.min(cfg.rate, 0.9); // slow it for single words
    u.pitch = cfg.pitch;
    const voice = getVoice();
    if (voice) u.voice = voice;
    synth.cancel();
    synth.speak(u);
  }

  // ─── PUBLIC: PAUSE / RESUME / STOP ───────────────────────────────────────
  function pause() {
    if (synth.speaking && !paused) synth.pause();
  }

  function resume() {
    if (paused) synth.resume();
  }

  function stop() {
    synth.cancel();
    playing = false;
    paused  = false;
    clearHighlights();
    cancelFallbackTimers();
    clearTimeout(boundaryCheckTimer);
    updateBar();
  }

  // ─── FLOATING TTS BAR ────────────────────────────────────────────────────
  function buildBar() {
    if (barEl) return;
    barEl = document.createElement("div");
    barEl.id = "rf-tts-bar";
    barEl.innerHTML = `
      <div class="rf-tts-label" id="rf-tts-label">ReadFlow TTS</div>
      <div class="rf-tts-controls">
        <button class="rf-tts-btn" id="rf-tts-play" title="Play / Pause">▶</button>
        <div class="rf-tts-progress">
          <div class="rf-tts-track">
            <div class="rf-tts-fill" id="rf-tts-fill"></div>
          </div>
          <span class="rf-tts-word-count" id="rf-tts-word-count"></span>
        </div>
        <button class="rf-tts-btn" id="rf-tts-stop" title="Stop">■</button>
        <button class="rf-tts-btn rf-tts-close" id="rf-tts-close" title="Close">✕</button>
      </div>
    `;
    document.body.appendChild(barEl);

    document.getElementById("rf-tts-play").addEventListener("click", () => {
      if (!playing) {
        // Re-speak the last thing — nothing to re-speak from bar alone
        // unless we stored it. Just resume if paused.
        if (paused) resume();
      } else {
        paused ? resume() : pause();
      }
      updateBar();
    });

    document.getElementById("rf-tts-stop").addEventListener("click", stop);
    document.getElementById("rf-tts-close").addEventListener("click", () => {
      stop();
      hideBar();
    });
  }

  function showBar(label) {
    buildBar();
    document.getElementById("rf-tts-label").textContent = label || "Reading…";
    barEl.classList.add("visible");
  }

  function hideBar() {
    barEl?.classList.remove("visible");
  }

  function updateBar() {
    if (!barEl) return;
    const playBtn = document.getElementById("rf-tts-play");
    if (!playBtn) return;
    if (!playing) {
      playBtn.textContent = "▶";
      return;
    }
    playBtn.textContent = paused ? "▶" : "⏸";
  }

  function updateBarProgress(idx) {
    const fill  = document.getElementById("rf-tts-fill");
    const count = document.getElementById("rf-tts-word-count");
    if (!fill || wordMap.length === 0) return;
    const pct = ((idx + 1) / wordMap.length) * 100;
    fill.style.width = pct + "%";
    if (count) count.textContent = `${idx + 1} / ${wordMap.length}`;
  }

  // ─── KEYBOARD SHORTCUT: Alt+S speaks focused paragraph ───────────────────
  document.addEventListener("keydown", (e) => {
    if (!cfg.enabled) return;
    // Alt+S = speak active/focused paragraph
    if (e.altKey && e.key === "s") {
      e.preventDefault();
      const focusedPara = document.querySelector(".rf-focus-active") ||
                          document.querySelector("p:hover") ||
                          null;
      if (focusedPara) speak(focusedPara);
      return;
    }
    // Alt+X = stop
    if (e.altKey && e.key === "x") {
      e.preventDefault();
      stop();
    }
  });

  // ─── PARAGRAPH PLAY BUTTONS ───────────────────────────────────────────────
  // Inject a tiny ▶ button on paragraph hover so users can click to speak
  let paraPlayBtn = null;
  let paraPlayTarget = null;

  function initParaButtons() {
    paraPlayBtn = document.createElement("button");
    paraPlayBtn.id = "rf-para-play";
    paraPlayBtn.textContent = "🔊";
    paraPlayBtn.title = "Read this paragraph (Alt+S)";
    paraPlayBtn.style.cssText = `
      position: absolute;
      z-index: 2147483644;
      background: #1a1a2e;
      border: 1px solid rgba(99,179,237,0.4);
      border-radius: 50%;
      width: 26px; height: 26px;
      font-size: 12px;
      cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      opacity: 0;
      transition: opacity 0.2s;
      pointer-events: none;
      line-height: 1;
      padding: 0;
    `;
    document.body.appendChild(paraPlayBtn);

    paraPlayBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (paraPlayTarget) speak(paraPlayTarget);
    });

    document.addEventListener("mouseover", (e) => {
      if (!cfg.enabled) return;
      const para = e.target.closest("p, li, blockquote");
      if (!para) return;
      const text = (para.innerText || "").trim();
      if (text.split(/\s+/).length < 8) return;

      paraPlayTarget = para;

      // Position the button at the top-left of the paragraph
      const rect = para.getBoundingClientRect();
      paraPlayBtn.style.top  = (rect.top  + window.scrollY - 4) + "px";
      paraPlayBtn.style.left = (rect.left + window.scrollX - 32) + "px";
      paraPlayBtn.style.opacity = "1";
      paraPlayBtn.style.pointerEvents = "auto";
    });

    document.addEventListener("mouseleave", (e) => {
      if (e.target === paraPlayTarget || e.target === paraPlayBtn) return;
      paraPlayBtn.style.opacity = "0";
      paraPlayBtn.style.pointerEvents = "none";
    }, true);
  }

  // ─── SETTINGS ─────────────────────────────────────────────────────────────
  function updateSettings(s) {
    if (s.ttsRate      !== undefined) cfg.rate      = s.ttsRate;
    if (s.ttsPitch     !== undefined) cfg.pitch     = s.ttsPitch;
    if (s.ttsVoiceURI  !== undefined) cfg.voiceURI  = s.ttsVoiceURI;
    if (s.ttsHighlight !== undefined) cfg.highlight = s.ttsHighlight;
    if (s.ttsEnabled   !== undefined) cfg.enabled   = s.ttsEnabled;

    if (!cfg.enabled) stop();
  }

  function isPlaying() { return playing; }

  // ─── INIT ──────────────────────────────────────────────────────────────────
  // Voices load async in some browsers
  synth.addEventListener?.("voiceschanged", () => {});
  initParaButtons();

  return {
    speak,
    speakWord,
    speakSelection,
    pause,
    resume,
    stop,
    updateSettings,
    isPlaying,
    getVoices: () => synth.getVoices(),
  };
})();

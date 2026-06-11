/**
 * ReadFlow StyleEngine
 * Injects adaptive typography, color overlay, and reader mode
 */

window.ReadFlowStyle = (() => {
  let overlayEl = null;
  let styleEl = null;
  let readerEl = null;
  let active = false;

  const FONT_URLS = {
    lexend: "https://fonts.googleapis.com/css2?family=Lexend:wght@300;400;500;600&display=swap",
    opendyslexic: "https://cdn.jsdelivr.net/npm/open-dyslexic@1.0.3/open-dyslexic-regular.min.css"
  };

  // ─── FONT LOADING ─────────────────────────────────────────────────────────
  const loadedFonts = new Set();
  function ensureFontLoaded(fontName) {
    if (loadedFonts.has(fontName)) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = FONT_URLS[fontName];
    document.head.appendChild(link);
    loadedFonts.add(fontName);
  }

  // ─── CORE STYLE INJECTION ─────────────────────────────────────────────────
  function applyStyles(settings) {
    ensureFontLoaded(settings.font);
    active = true;

    const fontFamily = settings.font === "opendyslexic"
      ? "'OpenDyslexic', 'Comic Sans MS', sans-serif"
      : "'Lexend', 'Verdana', sans-serif";

    const css = `
      /* ReadFlow core typography */
      .readflow-active,
      .readflow-active p,
      .readflow-active span,
      .readflow-active li,
      .readflow-active td,
      .readflow-active blockquote,
      .readflow-active h1,
      .readflow-active h2,
      .readflow-active h3,
      .readflow-active h4,
      .readflow-active h5,
      .readflow-active h6,
      .readflow-active article,
      .readflow-active section,
      .readflow-active div {
        font-family: ${fontFamily} !important;
        letter-spacing: ${settings.letterSpacing || "0.12em"} !important;
        line-height: ${settings.lineHeight || "1.7"} !important;
        word-spacing: 0.16em !important;
      }

      .readflow-active p,
      .readflow-active li {
        max-width: 70ch !important;
        font-size: clamp(16px, 1.1vw, 20px) !important;
      }

      /* Highlight word on hover for definition lookup */
      .readflow-active p span.rf-word,
      .readflow-active li span.rf-word {
        cursor: help;
        border-radius: 2px;
        transition: background 0.15s;
      }
      .readflow-active p span.rf-word:hover,
      .readflow-active li span.rf-word:hover {
        background: rgba(99, 179, 237, 0.25);
      }
      .readflow-active p span.rf-word.rf-rare {
        border-bottom: 1.5px dotted #E67E22;
      }

      /* AI tooltip */
      #rf-tooltip {
        position: fixed;
        z-index: 2147483647;
        background: #1a1a2e;
        color: #e8e8f0;
        border: 1px solid rgba(99,179,237,0.4);
        border-radius: 10px;
        padding: 12px 16px;
        max-width: 340px;
        font-family: ${fontFamily};
        font-size: 14px;
        line-height: 1.6;
        box-shadow: 0 8px 32px rgba(0,0,0,0.4);
        pointer-events: none;
        opacity: 0;
        transform: translateY(4px);
        transition: opacity 0.2s, transform 0.2s;
      }
      #rf-tooltip.visible {
        opacity: 1;
        transform: translateY(0);
      }
      #rf-tooltip .rf-tip-label {
        font-size: 10px;
        text-transform: uppercase;
        letter-spacing: 0.1em;
        color: #63b3ed;
        margin-bottom: 6px;
      }
      #rf-tooltip .rf-tip-loading {
        display: inline-block;
        animation: rf-pulse 1s ease-in-out infinite;
      }
      @keyframes rf-pulse {
        0%, 100% { opacity: 0.4; }
        50% { opacity: 1; }
      }

      /* Reader mode */
      #rf-reader {
        position: fixed;
        inset: 0;
        z-index: 2147483640;
        background: #FDFAF4;
        overflow-y: auto;
        padding: 60px 20px;
        font-family: ${fontFamily};
        color: #2c2c3a;
      }
      #rf-reader .rf-reader-inner {
        max-width: 680px;
        margin: 0 auto;
      }
      #rf-reader h1 { font-size: 2rem; margin-bottom: 1rem; line-height: 1.3; }
      #rf-reader p {
        font-size: 18px;
        line-height: 1.8;
        letter-spacing: 0.08em;
        margin-bottom: 1.4em;
        color: #2c2c3a;
      }
      #rf-close-reader {
        position: fixed;
        top: 20px;
        right: 24px;
        z-index: 2147483641;
        background: #2c2c3a;
        color: white;
        border: none;
        border-radius: 20px;
        padding: 8px 18px;
        font-size: 13px;
        cursor: pointer;
        font-family: ${fontFamily};
        letter-spacing: 0.05em;
      }

      /* Score badge */
      #rf-score-badge {
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 2147483645;
        background: #1a1a2e;
        border: 1px solid rgba(99,179,237,0.3);
        border-radius: 50px;
        padding: 8px 16px;
        font-size: 12px;
        color: #e8e8f0;
        font-family: ${fontFamily};
        display: flex;
        align-items: center;
        gap: 8px;
        opacity: 0;
        transition: opacity 0.4s;
        pointer-events: none;
      }
      #rf-score-badge.visible { opacity: 1; }
      #rf-score-badge .rf-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #48bb78;
      }
      #rf-score-badge .rf-dot.medium { background: #ECC94B; }
      #rf-score-badge .rf-dot.high { background: #FC8181; }
    `;

    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "readflow-styles";
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = css;
    document.documentElement.classList.add("readflow-active");
  }

  function removeStyles() {
    document.documentElement.classList.remove("readflow-active");
    active = false;
  }

  // ─── COLOR OVERLAY ────────────────────────────────────────────────────────
  function applyOverlay(color = "#FFF8E7", opacity = 0.15) {
    if (!overlayEl) {
      overlayEl = document.createElement("div");
      overlayEl.id = "rf-overlay";
      overlayEl.style.cssText = `
        position: fixed; inset: 0; z-index: 2147483630;
        pointer-events: none; mix-blend-mode: multiply;
        transition: background 0.4s, opacity 0.4s;
      `;
      document.body.appendChild(overlayEl);
    }
    overlayEl.style.background = color;
    overlayEl.style.opacity = opacity;
  }

  function removeOverlay() {
    if (overlayEl) {
      overlayEl.style.opacity = 0;
      setTimeout(() => { overlayEl?.remove(); overlayEl = null; }, 500);
    }
  }

  // ─── SCORE BADGE ──────────────────────────────────────────────────────────
  let badgeEl = null;
  let badgeTimeout = null;

  function showScoreBadge(score) {
    if (!badgeEl) {
      badgeEl = document.createElement("div");
      badgeEl.id = "rf-score-badge";
      document.body.appendChild(badgeEl);
    }
    const dot = badgeEl.querySelector(".rf-dot") || document.createElement("div");
    dot.className = "rf-dot" + (score >= 60 ? " high" : score >= 35 ? " medium" : "");
    const label = score >= 60 ? "High difficulty" : score >= 35 ? "Moderate" : "Reading OK";
    badgeEl.innerHTML = `<div class="rf-dot${score >= 60 ? " high" : score >= 35 ? " medium" : ""}"></div>
      <span>ReadFlow · ${label} (${score}/100)</span>`;

    badgeEl.classList.add("visible");
    clearTimeout(badgeTimeout);
    badgeTimeout = setTimeout(() => badgeEl?.classList.remove("visible"), 4000);
  }

  // ─── READER MODE (via Readability) ────────────────────────────────────────
  function enableReaderMode(fontFamily) {
    if (readerEl) return;

    let article;
    try {
      const docClone = document.cloneNode(true);
      const reader = new Readability(docClone);
      article = reader.parse();
    } catch (e) {
      article = null;
    }

    if (!article) {
      console.warn("[ReadFlow] Readability could not parse this page.");
      return;
    }

    readerEl = document.createElement("div");
    readerEl.id = "rf-reader";
    readerEl.innerHTML = `
      <div class="rf-reader-inner">
        <h1>${article.title || document.title}</h1>
        ${article.content}
      </div>
    `;

    const closeBtn = document.createElement("button");
    closeBtn.id = "rf-close-reader";
    closeBtn.textContent = "✕ Exit Reader";
    closeBtn.onclick = disableReaderMode;

    document.body.appendChild(readerEl);
    document.body.appendChild(closeBtn);
  }

  function disableReaderMode() {
    readerEl?.remove();
    readerEl = null;
    document.getElementById("rf-close-reader")?.remove();
  }

  return {
    applyStyles,
    removeStyles,
    applyOverlay,
    removeOverlay,
    showScoreBadge,
    enableReaderMode,
    disableReaderMode,
    isActive: () => active
  };
})();

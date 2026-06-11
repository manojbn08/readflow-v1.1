/**
 * ReadFlow FocusMode
 *
 * Highlights the currently active paragraph and dims/blurs everything else.
 * Active paragraph is detected through three signals that are unified into
 * one "focus candidate" at any moment:
 *
 *   1. Mouse hover   — instant, highest priority while mouse is moving
 *   2. Keyboard nav  — Tab / Arrow keys shift focus through paragraphs
 *   3. Scroll pos    — when mouse is idle, the paragraph whose centre is
 *                      closest to a focal band (40 % from top) wins
 *
 * Settings (all live-updatable):
 *   focusEnabled        {boolean}
 *   focusBlur           {number}   px of blur on inactive content (0 = grey only)
 *   focusDimOpacity     {number}   0–1 opacity of the dim veil (default 0.55)
 *   focusStyle          {string}   "dim" | "blur" | "both"
 *   focusTransition     {number}   ms for the crossfade (default 220)
 */

window.ReadFlowFocus = (() => {

  // ─── STATE ────────────────────────────────────────────────────────────────
  let active        = false;
  let activePara    = null;       // currently focused <p>/<li>/etc element
  let allParas      = [];         // live list of readable paragraphs on page
  let styleEl       = null;       // <style> tag we inject/update
  let focusSource   = null;       // "hover" | "keyboard" | "scroll"

  // Scroll-idle tracking
  let scrollIdleTimer = null;
  const SCROLL_IDLE_MS = 120;     // ms after last scroll event before we re-calc

  // Keyboard para index
  let kbIndex = -1;

  // Config
  let cfg = {
    blur:        4,
    dimOpacity:  0.55,
    style:       "both",          // "dim" | "blur" | "both"
    transition:  220,
  };

  // ─── READABLE PARAGRAPH SELECTOR ─────────────────────────────────────────
  // Target text-bearing blocks that aren't tiny captions or UI chrome
  const PARA_SELECTOR = [
    "article p", "article li",
    ".post-content p", ".post-content li",
    ".article-body p", ".article-body li",
    ".entry-content p", ".entry-content li",
    "main p", "main li",
    "[role='main'] p", "[role='main'] li",
    "section p", "section li",
    "p",                          // fallback — caught last so specificity rules apply
  ].join(", ");

  const MIN_WORDS = 8;           // ignore micro-paragraphs (labels, captions, etc.)

  function collectParas() {
    const nodes = [...document.querySelectorAll(PARA_SELECTOR)];
    allParas = nodes.filter(n => {
      const words = (n.innerText || "").trim().split(/\s+/).length;
      return words >= MIN_WORDS && !n.closest("#rf-reader, #rf-score-badge, #rf-tooltip");
    });
    return allParas;
  }

  // ─── STYLE INJECTION ─────────────────────────────────────────────────────
  /**
   * We use a single <style> block that carries a CSS custom property
   * for the focused element, avoiding per-element inline style thrashing.
   *
   * Strategy:
   *  • All paragraphs get class `rf-focus-para`
   *  • The active one also gets `rf-focus-active`
   *  • A full-viewport veil (#rf-focus-veil) sits below active para
   *    and above everything else, creating the dim effect
   *  • Blur is applied directly via filter on inactive rf-focus-para elements
   */
  function injectBaseStyles() {
    if (styleEl) return;
    styleEl = document.createElement("style");
    styleEl.id = "rf-focus-styles";
    document.head.appendChild(styleEl);
    refreshStyles();
  }

  function refreshStyles() {
    if (!styleEl) return;

    const t = cfg.transition;
    const blur = cfg.style !== "dim" ? cfg.blur : 0;
    const dim  = cfg.style !== "blur" ? cfg.dimOpacity : 0;

    styleEl.textContent = `
      /* ── Focus veil: dims the page without touching z-index of content ── */
      #rf-focus-veil {
        position: fixed;
        inset: 0;
        z-index: 2147483600;
        background: rgba(0, 0, 0, ${dim});
        pointer-events: none;
        transition: opacity ${t}ms ease, background ${t}ms ease;
        opacity: 0;
      }
      #rf-focus-veil.rf-veil-active {
        opacity: 1;
      }

      /* ── All readable paragraphs ── */
      .rf-focus-para {
        position: relative;
        z-index: 2147483601;          /* above veil */
        transition:
          opacity  ${t}ms ease,
          filter   ${t}ms ease,
          transform ${t}ms ease;
        will-change: opacity, filter;
      }

      /* ── Inactive paragraphs ── */
      .rf-focus-para.rf-focus-inactive {
        opacity:  ${Math.max(0.08, 1 - dim * 1.1)};
        filter:   blur(${blur}px) grayscale(20%);
        transform: scale(0.998);
        pointer-events: none;          /* prevent hover flicker on dimmed text */
      }

      /* ── Active paragraph ── */
      .rf-focus-para.rf-focus-active {
        opacity:   1 !important;
        filter:    none !important;
        transform: scale(1) !important;
        pointer-events: auto !important;
        z-index:   2147483602;
      }

      /* Subtle left accent bar on active paragraph */
      .rf-focus-para.rf-focus-active::before {
        content: '';
        position: absolute;
        left: -14px;
        top: 0;
        bottom: 0;
        width: 3px;
        border-radius: 2px;
        background: rgba(99, 179, 237, 0.7);
        transition: opacity ${t}ms ease;
      }

      /* ── Keyboard navigation hint chip ── */
      #rf-focus-nav-hint {
        position: fixed;
        bottom: 68px;
        right: 24px;
        z-index: 2147483647;
        background: #1a1a2e;
        border: 1px solid rgba(99,179,237,0.35);
        border-radius: 20px;
        padding: 6px 14px;
        font-size: 11px;
        color: #8888aa;
        font-family: 'Lexend', sans-serif;
        letter-spacing: 0.04em;
        pointer-events: none;
        opacity: 0;
        transform: translateY(4px);
        transition: opacity 0.25s, transform 0.25s;
      }
      #rf-focus-nav-hint.visible {
        opacity: 1;
        transform: translateY(0);
      }
      #rf-focus-nav-hint kbd {
        background: rgba(255,255,255,0.08);
        border: 1px solid rgba(255,255,255,0.15);
        border-radius: 4px;
        padding: 1px 5px;
        font-family: inherit;
        font-size: 10px;
        color: #63b3ed;
      }
    `;
  }

  // ─── VEIL ELEMENT ─────────────────────────────────────────────────────────
  let veilEl = null;

  function buildVeil() {
    if (veilEl) return;
    veilEl = document.createElement("div");
    veilEl.id = "rf-focus-veil";
    document.body.appendChild(veilEl);
  }

  function showVeil() { veilEl?.classList.add("rf-veil-active"); }
  function hideVeil() { veilEl?.classList.remove("rf-veil-active"); }

  // ─── KEYBOARD HINT ────────────────────────────────────────────────────────
  let hintEl      = null;
  let hintTimer   = null;

  function showNavHint() {
    if (!hintEl) {
      hintEl = document.createElement("div");
      hintEl.id = "rf-focus-nav-hint";
      hintEl.innerHTML =
        `<kbd>↑</kbd><kbd>↓</kbd> navigate · <kbd>Esc</kbd> exit focus`;
      document.body.appendChild(hintEl);
    }
    hintEl.classList.add("visible");
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hintEl?.classList.remove("visible"), 2200);
  }

  // ─── FOCUS A PARAGRAPH ───────────────────────────────────────────────────
  function focusPara(el, source) {
    if (!el || el === activePara) return;

    focusSource = source;
    activePara  = el;

    // Sync keyboard index
    kbIndex = allParas.indexOf(el);

    // Update classes
    allParas.forEach(p => {
      p.classList.remove("rf-focus-active", "rf-focus-inactive");
      if (p !== el) p.classList.add("rf-focus-inactive");
    });
    el.classList.add("rf-focus-active");
    el.classList.remove("rf-focus-inactive");

    showVeil();
  }

  function clearFocus() {
    activePara = null;
    allParas.forEach(p => {
      p.classList.remove("rf-focus-active", "rf-focus-inactive");
    });
    hideVeil();
  }

  // ─── DETECTION: MOUSE HOVER ──────────────────────────────────────────────
  function onMouseMove(e) {
    // Walk up from target to find a readable paragraph
    let el = e.target;
    while (el && el !== document.body) {
      if (el.classList?.contains("rf-focus-para")) {
        focusPara(el, "hover");
        return;
      }
      el = el.parentElement;
    }
    // Mouse moved to non-paragraph area — keep last focus (don't clear)
  }

  // ─── DETECTION: KEYBOARD NAVIGATION ──────────────────────────────────────
  function onKeyDown(e) {
    if (!active) return;

    // Esc — exit focus mode entirely (just clears current focus, doesn't disable)
    if (e.key === "Escape") {
      clearFocus();
      return;
    }

    // Arrow down / J — next paragraph
    if (e.key === "ArrowDown" || e.key === "j") {
      e.preventDefault();
      navigateKb(1);
      return;
    }

    // Arrow up / K — previous paragraph
    if (e.key === "ArrowUp" || e.key === "k") {
      e.preventDefault();
      navigateKb(-1);
      return;
    }

    // Tab / Shift+Tab — also navigate
    if (e.key === "Tab") {
      const delta = e.shiftKey ? -1 : 1;
      // Only intercept Tab when we're in focus mode and there's an active para
      if (activePara) {
        e.preventDefault();
        navigateKb(delta);
      }
    }
  }

  function navigateKb(delta) {
    if (allParas.length === 0) collectParas();
    if (allParas.length === 0) return;

    // If nothing focused yet, start at the first visible paragraph
    if (kbIndex < 0) {
      kbIndex = findFirstVisibleIndex();
    } else {
      kbIndex = Math.max(0, Math.min(allParas.length - 1, kbIndex + delta));
    }

    const target = allParas[kbIndex];
    if (!target) return;

    focusPara(target, "keyboard");
    showNavHint();

    // Scroll focused paragraph into the reading sweet-spot (40% from top)
    const rect   = target.getBoundingClientRect();
    const ideal  = window.innerHeight * 0.35;
    const offset = rect.top + window.scrollY - ideal;
    window.scrollTo({ top: offset, behavior: "smooth" });
  }

  function findFirstVisibleIndex() {
    for (let i = 0; i < allParas.length; i++) {
      const r = allParas[i].getBoundingClientRect();
      if (r.top >= 0 && r.bottom <= window.innerHeight) return i;
    }
    return 0;
  }

  // ─── DETECTION: SCROLL POSITION ──────────────────────────────────────────
  /**
   * When the user scrolls (and the mouse is idle / last focus was scroll-driven),
   * find the paragraph whose vertical centre is closest to a focal band
   * sitting 40% down from the top of the viewport.
   */
  const FOCAL_BAND = 0.40;   // 40% from top = natural reading position

  function onScroll() {
    // If mouse is actively hovering, let hover take priority
    if (focusSource === "hover") return;

    clearTimeout(scrollIdleTimer);
    scrollIdleTimer = setTimeout(calcScrollFocus, SCROLL_IDLE_MS);
  }

  function calcScrollFocus() {
    if (!active) return;
    if (allParas.length === 0) collectParas();

    const focalY = window.innerHeight * FOCAL_BAND;
    let best     = null;
    let bestDist = Infinity;

    for (const p of allParas) {
      const r    = p.getBoundingClientRect();
      const midY = r.top + r.height / 2;

      // Only consider paragraphs that are at least partially visible
      if (r.bottom < 0 || r.top > window.innerHeight) continue;

      const dist = Math.abs(midY - focalY);
      if (dist < bestDist) {
        bestDist = dist;
        best     = p;
      }
    }

    if (best) focusPara(best, "scroll");
  }

  // ─── ENABLE / DISABLE ────────────────────────────────────────────────────
  function enable(settings = {}) {
    applySettings(settings);
    if (active) { refreshStyles(); return; }

    injectBaseStyles();
    buildVeil();

    // Tag all paragraphs
    collectParas();
    allParas.forEach(p => p.classList.add("rf-focus-para"));

    // Attach listeners
    document.addEventListener("mousemove", onMouseMove, { passive: true });
    document.addEventListener("keydown",   onKeyDown);
    window.addEventListener("scroll",      onScroll, { passive: true });

    // MutationObserver — re-collect when new paragraphs appear (SPAs)
    _mutObs = new MutationObserver(_onMutation);
    _mutObs.observe(document.body, { childList: true, subtree: true });

    active = true;

    // Trigger an initial scroll-based focus immediately
    calcScrollFocus();
  }

  function disable() {
    if (!active) return;
    active = false;

    document.removeEventListener("mousemove", onMouseMove);
    document.removeEventListener("keydown",   onKeyDown);
    window.removeEventListener("scroll",      onScroll);

    _mutObs?.disconnect();
    _mutObs = null;

    clearFocus();
    allParas.forEach(p => p.classList.remove("rf-focus-para"));
    allParas = [];
    activePara  = null;
    kbIndex     = -1;
    focusSource = null;

    veilEl?.remove();  veilEl  = null;
    hintEl?.remove();  hintEl  = null;
    styleEl?.remove(); styleEl = null;
  }

  // ─── SPA MUTATION HANDLER ────────────────────────────────────────────────
  let _mutObs      = null;
  let _mutDebounce = null;

  function _onMutation(mutations) {
    const meaningful = mutations.some(m =>
      [...m.addedNodes].some(n =>
        n.nodeType === 1 &&
        !n.id?.startsWith("rf-") &&
        (n.matches?.(PARA_SELECTOR) || n.querySelector?.(PARA_SELECTOR))
      )
    );
    if (!meaningful) return;

    clearTimeout(_mutDebounce);
    _mutDebounce = setTimeout(() => {
      // Re-collect and re-tag without wiping existing focus
      const prev = activePara;
      collectParas();
      allParas.forEach(p => {
        p.classList.add("rf-focus-para");
        if (p !== prev) p.classList.add("rf-focus-inactive");
      });
      if (prev && allParas.includes(prev)) {
        prev.classList.add("rf-focus-active");
        prev.classList.remove("rf-focus-inactive");
      }
    }, 400);
  }

  // ─── LIVE SETTINGS UPDATE ────────────────────────────────────────────────
  function applySettings(s = {}) {
    if (s.focusBlur        !== undefined) cfg.blur       = s.focusBlur;
    if (s.focusDimOpacity  !== undefined) cfg.dimOpacity = s.focusDimOpacity;
    if (s.focusStyle       !== undefined) cfg.style      = s.focusStyle;
    if (s.focusTransition  !== undefined) cfg.transition = s.focusTransition;
  }

  function updateSettings(s) {
    applySettings(s);
    if (active) refreshStyles();
  }

  function isActive() { return active; }

  return { enable, disable, updateSettings, isActive };
})();

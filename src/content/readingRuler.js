/**
 * ReadFlow ReadingRuler
 * A smooth horizontal highlight bar that follows the user's vertical
 * mouse/reading position to guide eye tracking line by line.
 *
 * Settings:
 *   rulerEnabled   {boolean}
 *   rulerHeight    {number}   px — height of the ruler band (default 36)
 *   rulerOpacity   {number}   0–1 (default 0.12)
 *   rulerColor     {string}   hex color (default "#63b3ed" — blue)
 *   rulerMode      {string}   "follow" | "line" (follow = mouse, line = snap to text line)
 */

window.ReadFlowRuler = (() => {

  let rulerEl = null;
  let dimmerTopEl = null;
  let dimmerBottomEl = null;
  let active = false;
  let rafId = null;

  // Current settings
  let cfg = {
    height: 36,
    opacity: 0.12,
    color: "#63b3ed",
    mode: "follow",   // "follow" | "line"
  };

  // Smoothed Y position (lerp for buttery movement)
  let targetY = window.innerHeight / 2;
  let currentY = window.innerHeight / 2;
  const LERP = 0.18; // 0 = no smoothing, 1 = instant

  // ─── BUILD DOM ───────────────────────────────────────────────────────────
  function buildRuler() {
    if (rulerEl) return;

    // Main highlight bar
    rulerEl = document.createElement("div");
    rulerEl.id = "rf-ruler";
    rulerEl.style.cssText = `
      position: fixed;
      left: 0;
      width: 100%;
      pointer-events: none;
      z-index: 2147483635;
      border-radius: 2px;
      transition: background 0.3s, height 0.3s, opacity 0.3s;
      will-change: transform;
    `;

    // Optional: dim everything above and below the ruler
    dimmerTopEl = document.createElement("div");
    dimmerTopEl.id = "rf-ruler-dim-top";
    dimmerTopEl.style.cssText = `
      position: fixed;
      left: 0; top: 0; width: 100%;
      pointer-events: none;
      z-index: 2147483634;
      background: rgba(0,0,0,0);
      transition: height 0.05s linear, background 0.3s;
      will-change: height;
    `;

    dimmerBottomEl = document.createElement("div");
    dimmerBottomEl.id = "rf-ruler-dim-bottom";
    dimmerBottomEl.style.cssText = `
      position: fixed;
      left: 0; bottom: 0; width: 100%;
      pointer-events: none;
      z-index: 2147483634;
      background: rgba(0,0,0,0);
      transition: height 0.05s linear, background 0.3s;
      will-change: height;
    `;

    document.body.appendChild(dimmerTopEl);
    document.body.appendChild(dimmerBottomEl);
    document.body.appendChild(rulerEl);
  }

  // ─── MOUSE TRACKING ──────────────────────────────────────────────────────
  function onMouseMove(e) {
    if (cfg.mode === "line") {
      // Snap ruler to the nearest text line under cursor
      targetY = snapToTextLine(e.clientX, e.clientY);
    } else {
      // Smooth follow mode
      targetY = e.clientY;
    }
  }

  /**
   * Attempt to snap Y to the center of the text line under the cursor.
   * Uses elementFromPoint + getBoundingClientRect of a Range.
   */
  function snapToTextLine(x, y) {
    try {
      const el = document.elementFromPoint(x, y);
      if (!el) return y;

      // Get the line height of the element
      const cs = getComputedStyle(el);
      const lineH = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5 || 24;

      // Snap to nearest line grid within the element's bounding box
      const rect = el.getBoundingClientRect();
      const relY = y - rect.top;
      const lineIdx = Math.floor(relY / lineH);
      const snappedY = rect.top + lineIdx * lineH + lineH / 2;

      return Math.max(0, Math.min(window.innerHeight, snappedY));
    } catch (_) {
      return y;
    }
  }

  // ─── ANIMATION LOOP ──────────────────────────────────────────────────────
  function animate() {
    if (!active) return;

    // Lerp toward target
    currentY += (targetY - currentY) * LERP;

    const half = cfg.height / 2;
    const top = currentY - half;

    // Position ruler
    rulerEl.style.transform = `translateY(${top}px)`;
    rulerEl.style.height = cfg.height + "px";
    rulerEl.style.top = "0";
    rulerEl.style.background = hexToRgba(cfg.color, cfg.opacity);

    // Dim bands (subtle — 4% of page darkened above/below)
    const dimOpacity = Math.min(0.06, cfg.opacity * 0.35);
    dimmerTopEl.style.height = Math.max(0, top) + "px";
    dimmerTopEl.style.background = `rgba(0,0,0,${dimOpacity})`;

    dimmerBottomEl.style.height = Math.max(0, window.innerHeight - top - cfg.height) + "px";
    dimmerBottomEl.style.background = `rgba(0,0,0,${dimOpacity})`;

    rafId = requestAnimationFrame(animate);
  }

  // ─── PUBLIC API ──────────────────────────────────────────────────────────
  function enable(settings = {}) {
    applySettings(settings);
    if (active) {
      // Already running — just update styles
      applyStylesNow();
      return;
    }

    buildRuler();
    applyStylesNow();

    document.addEventListener("mousemove", onMouseMove, { passive: true });
    active = true;
    rafId = requestAnimationFrame(animate);
  }

  function disable() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(rafId);

    document.removeEventListener("mousemove", onMouseMove);

    rulerEl?.remove();       rulerEl = null;
    dimmerTopEl?.remove();   dimmerTopEl = null;
    dimmerBottomEl?.remove(); dimmerBottomEl = null;
  }

  function applySettings(s = {}) {
    if (s.rulerHeight    !== undefined) cfg.height  = s.rulerHeight;
    if (s.rulerOpacity   !== undefined) cfg.opacity = s.rulerOpacity;
    if (s.rulerColor     !== undefined) cfg.color   = s.rulerColor;
    if (s.rulerMode      !== undefined) cfg.mode    = s.rulerMode;
  }

  function applyStylesNow() {
    if (!rulerEl) return;
    rulerEl.style.height = cfg.height + "px";
    rulerEl.style.background = hexToRgba(cfg.color, cfg.opacity);
  }

  function updateSettings(s) {
    applySettings(s);
    if (active) applyStylesNow();
  }

  function isActive() { return active; }

  // ─── UTILS ───────────────────────────────────────────────────────────────
  function hexToRgba(hex, opacity) {
    const clean = hex.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${opacity})`;
  }

  return { enable, disable, updateSettings, isActive };
})();

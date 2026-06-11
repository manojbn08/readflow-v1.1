/**
 * ReadFlow BehaviorTracker
 * Tracks: scroll regression, hover dwell, clipboard copies
 * Outputs a normalized difficulty score 0–100 every evaluation cycle
 */

window.ReadFlowTracker = (() => {
  // ─── RAW EVENT BUCKETS ───────────────────────────────────────────────────
  const state = {
    scrollHistory: [],          // [{y, ts}]
    hoverDwells: [],            // ms spent hovering text nodes without clicking
    copyCount: 0,               // number of text copies in window
    scrollRegressions: 0,       // back-and-forth scroll events
    lastScrollY: 0,
    lastScrollDir: null,        // 'up' | 'down'
    directionChanges: 0,
    hoverStart: null,
    hoverTarget: null,
    windowStart: Date.now(),
  };

  // ─── SCROLL TRACKING ─────────────────────────────────────────────────────
  let scrollDebounce;
  window.addEventListener("scroll", () => {
    clearTimeout(scrollDebounce);
    scrollDebounce = setTimeout(() => {
      const y = window.scrollY;
      const dir = y > state.lastScrollY ? "down" : "up";

      if (dir !== state.lastScrollDir && state.lastScrollDir !== null) {
        state.directionChanges++;

        // Regression: reversed within 200px of previous position
        const delta = Math.abs(y - state.lastScrollY);
        if (delta < 200) {
          state.scrollRegressions++;
        }
      }

      state.scrollHistory.push({ y, ts: Date.now() });
      if (state.scrollHistory.length > 200) state.scrollHistory.shift();

      state.lastScrollY = y;
      state.lastScrollDir = dir;
    }, 50);
  }, { passive: true });

  // ─── HOVER DWELL TRACKING ────────────────────────────────────────────────
  document.addEventListener("mouseover", (e) => {
    const el = e.target;
    if (!el || el === state.hoverTarget) return;

    // End previous dwell
    if (state.hoverStart && state.hoverTarget) {
      const dwell = Date.now() - state.hoverStart;
      if (dwell > 800 && dwell < 30000) { // 800ms–30s = intentional dwell
        state.hoverDwells.push(dwell);
        if (state.hoverDwells.length > 100) state.hoverDwells.shift();
      }
    }

    // Only track text-containing nodes
    const isTextNode = el.innerText && el.innerText.trim().length > 3
      && !["INPUT","TEXTAREA","SELECT","BUTTON","A"].includes(el.tagName);

    state.hoverTarget = isTextNode ? el : null;
    state.hoverStart = isTextNode ? Date.now() : null;
  });

  document.addEventListener("click", () => {
    // Click = success, reset dwell (don't penalize intentional reading)
    state.hoverStart = null;
    state.hoverTarget = null;
  });

  // ─── COPY TRACKING ───────────────────────────────────────────────────────
  document.addEventListener("copy", () => {
    state.copyCount++;
  });

  // ─── SCORE CALCULATION ───────────────────────────────────────────────────
  /**
   * Returns a difficulty score 0–100
   * Higher = more signs of struggle
   */
  function calculateScore() {
    const now = Date.now();
    const windowDuration = (now - state.windowStart) / 1000; // seconds

    // 1. Scroll regression rate (0–40 points)
    const regressionRate = state.scrollRegressions / Math.max(1, windowDuration / 30);
    const scrollScore = Math.min(40, regressionRate * 8);

    // 2. Average hover dwell (0–35 points)
    const avgDwell = state.hoverDwells.length > 0
      ? state.hoverDwells.reduce((a, b) => a + b, 0) / state.hoverDwells.length
      : 0;
    // 800ms = 0 points, 5000ms = 35 points
    const dwellScore = Math.min(35, Math.max(0, (avgDwell - 800) / 4200 * 35));

    // 3. Copy rate (0–25 points)
    const copyRate = state.copyCount / Math.max(1, windowDuration / 60); // copies/min
    const copyScore = Math.min(25, copyRate * 5);

    const total = Math.round(scrollScore + dwellScore + copyScore);

    return {
      total,
      breakdown: {
        scrollRegressions: state.scrollRegressions,
        avgHoverDwell: Math.round(avgDwell),
        copies: state.copyCount,
        scrollScore: Math.round(scrollScore),
        dwellScore: Math.round(dwellScore),
        copyScore: Math.round(copyScore),
      }
    };
  }

  /** Reset counters after each evaluation window */
  function resetWindow() {
    state.scrollRegressions = 0;
    state.directionChanges = 0;
    state.copyCount = 0;
    state.hoverDwells = [];
    state.windowStart = Date.now();
  }

  return { calculateScore, resetWindow, getState: () => ({ ...state }) };
})();

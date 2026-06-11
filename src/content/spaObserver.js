/**
 * ReadFlow SpaObserver
 * Watches MutationObserver + History API for SPA navigation events
 * Re-triggers style application when new content is injected
 */

window.ReadFlowSPA = (() => {
  let observer = null;
  let onChangeCallback = null;
  let debounceTimer = null;
  let lastUrl = location.href;

  // ─── MUTATION OBSERVER ────────────────────────────────────────────────────
  function startObserving(onChange) {
    onChangeCallback = onChange;

    observer = new MutationObserver((mutations) => {
      let significantChange = false;

      for (const mutation of mutations) {
        if (mutation.type !== "childList") continue;
        for (const node of mutation.addedNodes) {
          if (
            node.nodeType === 1 &&
            !node.closest("#rf-reader, #rf-overlay, #rf-score-badge, #rf-tooltip, #readflow-styles") &&
            !node.id?.startsWith("rf-")
          ) {
            // Check if substantial text was added
            const text = node.innerText || node.textContent || "";
            if (text.trim().length > 50) {
              significantChange = true;
              break;
            }
          }
        }
        if (significantChange) break;
      }

      if (significantChange) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          onChangeCallback?.("mutation");
        }, 300);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    // ─── HISTORY API INTERCEPT ──────────────────────────────────────────────
    const originalPushState = history.pushState.bind(history);
    const originalReplaceState = history.replaceState.bind(history);

    history.pushState = (...args) => {
      originalPushState(...args);
      handleNavigation();
    };

    history.replaceState = (...args) => {
      originalReplaceState(...args);
      handleNavigation();
    };

    window.addEventListener("popstate", handleNavigation);
  }

  function handleNavigation() {
    const currentUrl = location.href;
    if (currentUrl !== lastUrl) {
      lastUrl = currentUrl;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        onChangeCallback?.("navigation");
      }, 500); // slight delay for SPA to render content
    }
  }

  function stopObserving() {
    observer?.disconnect();
    observer = null;
    window.removeEventListener("popstate", handleNavigation);
  }

  return { startObserving, stopObserving };
})();

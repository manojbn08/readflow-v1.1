/**
 * ReadFlow ParagraphChunker
 * Splits long paragraphs into shorter, digestible blocks.
 *
 * Uses a built-in sentence boundary detector — no external library needed.
 * Handles: abbreviations, decimals, ellipsis, quotes, initials.
 *
 * Settings:
 *   chunkingEnabled     {boolean}
 *   chunkMaxSentences   {number}  default 3 — sentences per block
 */

window.ReadFlowChunker = (() => {

  // ─── SENTENCE BOUNDARY DETECTOR ──────────────────────────────────────────
  // Common abbreviations that end with a period but are NOT sentence endings
  const ABBREVS = new Set([
    "mr","mrs","ms","dr","prof","sr","jr","vs","etc","inc","ltd","corp",
    "dept","est","approx","avg","e.g","i.e","fig","no","vol","rev","jan",
    "feb","mar","apr","jun","jul","aug","sep","oct","nov","dec","st","ave",
    "blvd","rd","co","govt","univ","assn","bros","ph.d","m.d","b.sc","a.m",
    "p.m","u.s","u.k","a.i","a.k.a","i.q","t.v","u.s.a"
  ]);

  /**
   * Split a paragraph string into an array of sentence strings.
   * Preserves whitespace between sentences naturally.
   */
  function splitSentences(text) {
    // Regex: match sentence-ending punctuation followed by whitespace + capital/digit/quote
    // Uses a series of passes to avoid false positives

    // Step 1: protect known abbreviations — replace their periods with \x01
    let safe = text.replace(/\b([A-Za-z]{1,5})\./g, (match, word) => {
      return ABBREVS.has(word.toLowerCase()) ? word + "\x01" : match;
    });

    // Step 2: protect decimals like 3.14 or v2.0
    safe = safe.replace(/(\d+)\.(\d+)/g, "$1\x02$2");

    // Step 3: protect ellipsis
    safe = safe.replace(/\.{2,}/g, (m) => "\x03".repeat(m.length));

    // Step 4: protect initials like "J. K. Rowling"
    safe = safe.replace(/\b([A-Z])\.\s+([A-Z])/g, "$1\x01 $2");

    // Step 5: split on real sentence boundaries
    // A sentence ends with [.!?] optionally followed by closing quotes/parens,
    // then whitespace, then an uppercase letter or digit
    const parts = [];
    const re = /([^.!?]*[.!?]["'\)\]]*)\s+(?=[A-Z\d"])/g;
    let last = 0;
    let match;

    while ((match = re.exec(safe)) !== null) {
      parts.push(match[1]);
      last = match.index + match[0].length - (safe.slice(match.index + match[0].length).match(/^\S/) ? 0 : 0);
      // Adjust: re.lastIndex after the whitespace
      last = re.lastIndex;
    }

    // Remainder
    const tail = safe.slice(last).trim();
    if (tail) parts.push(tail);

    // If no splits found, return the whole text as one sentence
    if (parts.length === 0) return [text];

    // Step 6: restore protected characters
    return parts.map(s =>
      s.replace(/\x01/g, ".").replace(/\x02/g, ".").replace(/\x03/g, ".")
    );
  }

  // ─── CHUNK PARAGRAPHS ────────────────────────────────────────────────────
  const CHUNK_ATTR = "data-rf-chunked";
  const MIN_WORDS_TO_CHUNK = 60; // don't touch short paragraphs
  let chunkMaxSentences = 3;

  /**
   * Find all long paragraphs in the document and split them into chunks.
   * Marks processed elements so SPA re-runs don't double-chunk.
   */
  function chunkDocument(root = document.body) {
    const paragraphs = root.querySelectorAll(
      "p, li, blockquote, .article-body p, .post-content p, article p"
    );

    for (const p of paragraphs) {
      // Skip already-chunked, hidden, or short paragraphs
      if (p.dataset.rfChunked) continue;
      if (p.closest("[data-rf-chunked]")) continue;

      const text = p.innerText?.trim() || "";
      const wordCount = text.split(/\s+/).length;
      if (wordCount < MIN_WORDS_TO_CHUNK) continue;

      // Skip if paragraph contains block-level children (layout paragraphs)
      const hasBlockChildren = [...p.children].some(c =>
        ["P","DIV","SECTION","ARTICLE","ASIDE","UL","OL","TABLE"].includes(c.tagName)
      );
      if (hasBlockChildren) continue;

      splitParagraph(p);
    }
  }

  function splitParagraph(p) {
    const sentences = splitSentences(p.innerText.trim());
    if (sentences.length <= chunkMaxSentences) return; // nothing to split

    // Group sentences into chunks
    const chunks = [];
    for (let i = 0; i < sentences.length; i += chunkMaxSentences) {
      chunks.push(sentences.slice(i, i + chunkMaxSentences).join(" "));
    }

    if (chunks.length < 2) return;

    // Build replacement fragment
    const fragment = document.createDocumentFragment();
    const parentStyles = getComputedStyle(p);

    chunks.forEach((chunk, idx) => {
      const newP = document.createElement("p");
      newP.className = p.className;
      newP.textContent = chunk.trim();
      newP.dataset.rfChunk = `${idx + 1}/${chunks.length}`;
      newP.dataset.rfChunked = "1";

      // Inherit key styles
      newP.style.cssText = `
        margin-bottom: ${parentStyles.marginBottom || "1em"};
        font-size: inherit;
        color: inherit;
      `;

      // Visual breathing gap between chunks
      if (idx > 0) {
        newP.style.marginTop = "0.5em";
      }

      // Tiny chunk indicator (barely visible, non-intrusive)
      const indicator = document.createElement("span");
      indicator.className = "rf-chunk-dot";
      indicator.setAttribute("aria-hidden", "true");
      indicator.title = `Chunk ${idx + 1} of ${chunks.length}`;
      newP.prepend(indicator);

      fragment.appendChild(newP);
    });

    // Mark original as processed, then replace it
    p.dataset.rfChunked = "original";
    p.replaceWith(fragment);
  }

  // ─── UNDO CHUNKING ───────────────────────────────────────────────────────
  // We can't fully undo since we've replaced DOM nodes, so we just stop
  // processing new content. A page reload restores the original.
  function reset() {
    // Remove chunk dot indicators only
    document.querySelectorAll(".rf-chunk-dot").forEach(d => d.remove());
  }

  function updateSettings(s) {
    chunkMaxSentences = s.chunkMaxSentences ?? 3;
  }

  return { chunkDocument, reset, updateSettings, splitSentences };
})();

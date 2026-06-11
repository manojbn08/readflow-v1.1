/**
 * ReadFlow VocabularyTooltips
 *
 * Per paragraph, scores every word by difficulty, picks the top-N hardest,
 * and wraps them in a `rf-vocab-top` span with a rich hover tooltip that shows:
 *   - Syllable breakdown
 *   - Part-of-speech hint (inferred from suffix)
 *   - AI-generated plain-English definition (with caching)
 *   - A "🔊 Speak" button that hands off to ReadFlowTTS
 *
 * Works on top of the existing rf-word spans produced by wordHelper.js —
 * it simply adds an extra class and richer handler to the hardest ones.
 *
 * Settings:
 *   vocabEnabled     {boolean}
 *   vocabTopN        {number}  words to mark per paragraph (default 5)
 */

window.ReadFlowVocab = (() => {

  // ─── SHARED COMMON-WORD SET (mirrors wordHelper.js) ──────────────────────
  // Intentionally brief — the full set lives in wordHelper; we just need a fast
  // "is this likely common?" check to avoid trivially marking short common words.
  const COMMON_WORDS = new Set([
    "the","be","to","of","and","a","in","that","have","it","for","not","on","with",
    "he","as","you","do","at","this","but","his","by","from","they","we","say","her",
    "she","or","an","will","my","one","all","would","there","their","what","so","up",
    "out","if","about","who","get","which","go","me","when","make","can","like","time",
    "no","just","him","know","take","people","into","year","your","good","some","could",
    "them","see","other","than","then","now","look","only","come","its","over","think",
    "also","back","after","use","two","how","our","work","first","well","way","even",
    "new","want","because","any","these","give","day","most","us","great","between",
    "need","large","often","hand","high","place","hold","turn","help","start","city",
    "play","small","number","off","always","move","night","live","point","world","near",
    "build","self","earth","head","stand","own","page","should","country","found","answer",
    "school","grow","study","still","learn","plant","cover","food","four","state","keep",
    "eye","never","last","let","thought","tree","cross","farm","hard","might","story",
    "run","while","press","close","real","life","few","north","open","seem","together",
    "next","white","children","begin","got","walk","example","ease","paper","group",
    "music","those","both","mark","book","letter","until","mile","river","car","feet",
    "care","second","enough","girl","young","ready","above","ever","red","list","though",
    "feel","talk","bird","soon","body","dog","family","door","product","black","short",
    "wind","question","happen","complete","ship","area","half","rock","order","fire","south",
    "problem","piece","told","knew","pass","since","top","whole","space","heard","best",
    "hour","better","during","five","remember","step","early","west","ground","interest",
    "reach","fast","sing","listen","six","table","travel","less","morning","ten","simple",
    "several","toward","war","lay","against","slow","center","love","person","money",
    "serve","appear","road","map","rain","rule","pull","cold","notice","voice","unit",
    "power","town","fine","drive","contain","front","teach","week","final","gave","green",
    "quick","develop","ocean","warm","free","minute","strong","special","mind","behind",
    "clear","tail","produce","fact","street","inch","nothing","course","stay","wheel",
    "full","force","blue","object","decide","surface","deep","moon","island","foot",
    "system","busy","test","record","boat","common","gold","possible","plane","age","dry",
    "wonder","laugh","ran","check","game","shape","miss","brought","heat","snow","tire",
    "bring","yes","fill","east","paint","language","among","grand","ball","yet","wave",
    "drop","heart","present","heavy","dance","engine","position","arm","wide","sail",
    "material","size","vary","settle","speak","weight","general","ice","matter","circle",
    "pair","include","divide","syllable","felt","perhaps","pick","sudden","count","square",
    "reason","length","represent","art","subject","region","energy","hunt","bed","brother",
    "egg","ride","cell","believe","fraction","forest","sit","race","window","store","summer",
    "train","sleep","prove","lone","leg","exercise","wall","catch","mount","wish","sky",
    "board","joy","winter","sat","written","wild","instrument","kept","glass","grass","cow",
    "job","edge","sign","visit","past","soft","fun","bright","gas","weather","month",
    "million","bear","finish","happy","hope","flower","gone","jump","baby","eight","village",
    "meet","root","buy","raise","solve","metal","whether","push","seven","third","shall",
    "held","hair","describe","cook","floor","either","result","burn","hill","safe","cat",
    "century","consider","type","law","bit","coast","copy","phrase","silent","tall","sand",
    "soil","roll","temperature","finger","industry","value","fight","lie","beat","natural",
    "view","sense","ear","else","quite","broke","case","middle","son","lake","moment",
    "scale","loud","spring","observe","child","straight","nation","milk","speed","method",
    "organ","pay","section","dress","cloud","surprise","quiet","stone","tiny","climb",
    "cool","design","poor","lot","experiment","bottom","key","iron","single","stick","flat",
    "twenty","skin","smile","hole","trade","melody","trip","office","receive","row","mouth",
    "exact","symbol","die","least","trouble","shout","except","wrote","seed","tone","join",
    "suggest","clean","break","lady","yard","rise","bad","blow","oil","blood","touch","grew",
    "mix","team","wire","cost","lost","brown","wear","garden","equal","sent","choose","fell",
    "fair","bank","collect","save","control","gentle","woman","captain","practice","separate",
    "doctor","please","protect","ring","character","insect","caught","period","indicate",
    "radio","atom","human","history","effect","electric","expect","crop","modern","element",
    "student","corner","party","supply","bone","rail","imagine","provide","agree","capital",
    "continue","current","particular"
  ]);

  // ─── SYLLABLE COUNTER ─────────────────────────────────────────────────────
  function countSyllables(word) {
    const w = word.toLowerCase().replace(/[^a-z]/g, "");
    if (w.length <= 2) return 1;
    // Remove trailing silent e
    let s = w.replace(/e$/, "");
    // Count vowel groups
    const matches = s.match(/[aeiouy]+/g);
    return Math.max(1, matches ? matches.length : 1);
  }

  // ─── PART-OF-SPEECH HINT (suffix heuristic) ──────────────────────────────
  function posHint(word) {
    const w = word.toLowerCase();
    if (/tion$|sion$|ment$|ness$|ity$|ism$|age$|ance$|ence$/.test(w)) return "noun";
    if (/ize$|ise$|ify$|ate$|en$/.test(w)) return "verb";
    if (/ous$|ful$|less$|ive$|ic$|al$|ible$|able$/.test(w)) return "adjective";
    if (/ly$/.test(w)) return "adverb";
    return null;
  }

  // ─── DIFFICULTY SCORE ─────────────────────────────────────────────────────
  // Higher = harder. Used to rank words within a paragraph.
  function difficultyScore(word) {
    const clean = word.toLowerCase().replace(/[^a-z]/g, "");
    if (clean.length < 4) return 0;
    if (COMMON_WORDS.has(clean)) return 0;
    const syllables = countSyllables(clean);
    // Base: word length + weighted syllable count
    return clean.length * 0.6 + syllables * 2.5;
  }

  // ─── STATE ────────────────────────────────────────────────────────────────
  let topN = 5;
  let enabled = false;
  let definitionCache = {};    // word → definition string
  let vocabTipEl = null;
  let vocabHideTimer = null;
  let currentSettings = {};

  const PARA_SELECTOR = "p, li, blockquote, td, article p, .post-content p, main p";
  const PROCESSED_ATTR = "data-rf-vocab-done";

  // ─── PROCESS ALL PARAGRAPHS ───────────────────────────────────────────────
  function processParagraphs(root = document.body) {
    const paras = [...root.querySelectorAll(PARA_SELECTOR)].filter(p => {
      const words = (p.innerText || "").trim().split(/\s+/).length;
      return words >= 10 && !p.dataset.rfVocabDone &&
             !p.closest("#rf-reader, #rf-tooltip, #rf-vocab-tip");
    });

    for (const para of paras) {
      processParagraph(para);
    }
  }

  function processParagraph(para) {
    // Gather all rf-word spans that contain genuine words
    const wordSpans = [...para.querySelectorAll("span.rf-word")].filter(s => {
      const w = (s.dataset.word || "").replace(/[^a-zA-Z]/g, "");
      return w.length >= 4;
    });

    if (wordSpans.length === 0) return;

    // Score and rank
    const scored = wordSpans.map(span => ({
      span,
      word: span.dataset.word || span.textContent,
      score: difficultyScore(span.dataset.word || span.textContent)
    })).filter(s => s.score > 0);

    // Deduplicate by word (mark only first occurrence of each hard word)
    const seen = new Set();
    const unique = scored.filter(s => {
      const key = s.word.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    // Sort descending, take top-N
    unique.sort((a, b) => b.score - a.score);
    const top = unique.slice(0, topN);

    for (const { span, word } of top) {
      if (span.classList.contains("rf-vocab-top")) continue;
      span.classList.add("rf-vocab-top");
      span.removeEventListener("mouseenter", _defaultHover); // strip basic handler
      span.addEventListener("mouseenter", (e) => onVocabHover(e, word));
      span.addEventListener("mouseleave", onVocabLeave);
    }

    para.dataset.rfVocabDone = "1";
  }

  function _defaultHover() {} // placeholder ref — not actually used to strip

  // ─── VOCAB TOOLTIP ────────────────────────────────────────────────────────
  function ensureVocabTip() {
    if (!vocabTipEl) {
      vocabTipEl = document.createElement("div");
      vocabTipEl.id = "rf-vocab-tip";
      document.body.appendChild(vocabTipEl);
    }
    return vocabTipEl;
  }

  function onVocabHover(e, word) {
    clearTimeout(vocabHideTimer);
    const tip = ensureVocabTip();
    const syllables = countSyllables(word);
    const pos = posHint(word);
    const posTag = pos
      ? `<span class="rf-vocab-pos">${pos}</span>`
      : "";

    // Syllable dots
    const sylDots = Array(syllables).fill("•").join(" ");

    tip.innerHTML = `
      <div class="rf-vocab-header">
        <span class="rf-vocab-word">${word}</span>
        ${posTag}
        <button class="rf-vocab-speak" title="Speak this word" data-word="${word}">🔊</button>
      </div>
      <div class="rf-vocab-syllables">${sylDots} <span>(${syllables} syl.)</span></div>
      <div class="rf-vocab-def rf-vocab-loading">Looking up definition…</div>
    `;

    positionVocabTip(tip, e.clientX, e.clientY);
    tip.classList.add("visible");

    // Speak button
    tip.querySelector(".rf-vocab-speak").addEventListener("click", (ev) => {
      ev.stopPropagation();
      window.ReadFlowTTS?.speakWord(word);
    });

    // Definition (cached or fetched)
    const cacheKey = word.toLowerCase();
    if (definitionCache[cacheKey]) {
      tip.querySelector(".rf-vocab-def").textContent = definitionCache[cacheKey];
      tip.querySelector(".rf-vocab-def").classList.remove("rf-vocab-loading");
    } else {
      chrome.runtime.sendMessage(
        { type: "AI_DEFINE", word, apiKey: currentSettings.apiKey || "" },
        (res) => {
          if (!vocabTipEl) return;
          const defEl = vocabTipEl.querySelector(".rf-vocab-def");
          if (!defEl) return;
          defEl.classList.remove("rf-vocab-loading");
          if (res?.ok && res.result) {
            definitionCache[cacheKey] = res.result;
            defEl.textContent = res.result;
          } else {
            defEl.textContent = "Add a Gemini API key in ReadFlow settings for definitions.";
            defEl.style.opacity = "0.5";
          }
        }
      );
    }
  }

  function positionVocabTip(tip, x, y) {
    const vw = window.innerWidth, vh = window.innerHeight;
    const tw = 300, th = 130, margin = 14;
    let left = x + margin;
    let top  = y - th / 2;
    if (left + tw > vw) left = x - tw - margin;
    if (top < margin) top = margin;
    if (top + th > vh - margin) top = vh - th - margin;
    tip.style.left = left + "px";
    tip.style.top  = top  + "px";
  }

  function onVocabLeave() {
    vocabHideTimer = setTimeout(() => {
      vocabTipEl?.classList.remove("visible");
    }, 350);
  }

  // ─── RESET ────────────────────────────────────────────────────────────────
  function reset() {
    document.querySelectorAll(".rf-vocab-top").forEach(s => {
      s.classList.remove("rf-vocab-top");
      delete s.dataset.rfVocabDone;
    });
    document.querySelectorAll("[data-rf-vocab-done]").forEach(el => {
      delete el.dataset.rfVocabDone;
    });
    vocabTipEl?.remove();
    vocabTipEl = null;
  }

  // ─── PUBLIC API ───────────────────────────────────────────────────────────
  function updateSettings(s) {
    currentSettings = s;
    if (s.vocabTopN !== undefined) topN = s.vocabTopN;
    enabled = !!s.vocabEnabled;
  }

  function enable(root) {
    processParagraphs(root);
  }

  function isEnabled() { return enabled; }

  return { enable, reset, updateSettings, processParagraphs, isEnabled };
})();

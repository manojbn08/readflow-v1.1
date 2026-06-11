# ReadFlow — Adaptive Reading Aid Extension

A privacy-first Chrome extension that detects reading difficulty in real time and applies dyslexia-friendly typography, AI-powered simplification, and distraction-free reader mode.

---

## Features

| # | Feature | How it works |
|---|---------|-------------|
| 1 | **Behavioral tracking** | Monitors scroll regression, hover dwell, and clipboard copies |
| 2 | **Difficulty score** | ML algorithm scores 0–100 every 30 seconds |
| 3 | **Lexend / OpenDyslexic fonts** | Forces readable fonts via injected CSS |
| 4 | **Typography controls** | Letter spacing 0–0.3em, line height 1.3–2.5 |
| 5 | **Color overlay** | Cream/green/amber tint to reduce white glare |
| 6 | **SPA support** | MutationObserver + History API intercept for Twitter, Gmail, etc. |
| 7 | **Reader mode** | Mozilla Readability.js strips ads, sidebars, and popups |
| 8 | **AI Simplify** | Highlight text → ✨ Simplify button → Gemini rewrites it |
| 9 | **Word definitions** | Hover orange-dotted rare words for instant AI definitions |
| 10 | **User profiles** | Declared Dyslexic / Occasional / Fully Passive |

---

## Installation (Developer Mode)

### Step 1 — Get Readability.js

The Reader Mode feature requires Mozilla's Readability library:

```bash
# Option A: Download directly
curl -o vendor/readability.js \
  https://raw.githubusercontent.com/mozilla/readability/main/Readability.js

# Option B: via npm
npm install @mozilla/readability
cp node_modules/@mozilla/readability/Readability.js vendor/readability.js
```

### Step 2 — Load the extension

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (top right toggle)
3. Click **Load unpacked**
4. Select the `readflow-extension/` folder
5. The ReadFlow icon appears in your toolbar

---

## AI Features Setup

AI Simplify and Word Definitions require a Gemini API key.

### Option A — Direct API key (simplest)
1. Get a free key at [aistudio.google.com](https://aistudio.google.com)
2. Open the ReadFlow popup → paste key in the **AI Features** field → Save
3. Done — AI calls go directly from the background worker to Gemini

### Option B — Deploy the proxy server (for teams / privacy)

```bash
cd proxy-server
npm install

# Set your Gemini key
export GEMINI_API_KEY="your-key-here"

npm start
# Server runs on http://localhost:3000
```

Then update `CONFIG.GEMINI_PROXY_BASE` in `src/background/background.js` to your server URL.

#### Deploy to Railway (free tier)
```bash
# Install Railway CLI
npm install -g @railway/cli
railway login
railway init
railway up
railway variables set GEMINI_API_KEY=your-key-here
```

---

## How the Difficulty Score Works

Every 30 seconds, three behavioral signals are combined:

```
Score (0–100) =
  Scroll Regression Rate  (0–40 pts)  ← back-and-forth scrolling
  + Avg Hover Dwell Time  (0–35 pts)  ← lingering mouse over words
  + Copy Rate             (0–25 pts)  ← copying text to look things up
```

**Profile thresholds:**

| Profile | Activates at score |
|---------|-------------------|
| Declared Dyslexic | Always active (0) |
| Occasional | ≥ 60 |
| Fully Passive | ≥ 45 |

---

## Using AI Simplify

1. Select/highlight any complex paragraph on any webpage
2. A **✨ Simplify** button appears below the selection
3. Click it — Gemini rewrites the text at grade 8 reading level
4. Copy the result or dismiss

## Using Word Definitions

- Words **not** in the top 5,000 common English words are underlined with an orange dot
- Hover over any underlined word to get an instant AI definition
- Common words still show a tooltip (marked as "common word")

---

## File Structure

```
readflow-extension/
├── manifest.json                  Chrome MV3 manifest
├── assets/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── vendor/
│   └── readability.js             Mozilla Readability (download separately)
├── src/
│   ├── background/
│   │   └── background.js          Service worker — alarms, AI proxy calls
│   ├── content/
│   │   ├── behaviorTracker.js     Scroll/hover/copy event tracking
│   │   ├── styleEngine.js         Font injection, overlay, reader mode
│   │   ├── spaObserver.js         MutationObserver + History API watcher
│   │   ├── wordHelper.js          Rare word detection + tooltip
│   │   ├── content.js             Main orchestrator
│   │   └── readflow.css           Base content CSS
│   └── popup/
│       ├── popup.html             Extension popup UI
│       ├── popup.css              Popup styles
│       └── popup.js               Popup logic
└── proxy-server/
    ├── server.js                  Express.js Gemini proxy
    └── package.json
```

---

## Privacy

- **Zero telemetry** — no data is sent anywhere except optional Gemini API calls you initiate
- Behavioral tracking is entirely local (in-page memory, reset every 30s)
- Settings stored in `chrome.storage.sync` (your Google account sync only)
- The proxy server adds rate limiting and never logs request content

---

## Troubleshooting

**Fonts not loading?**
The extension fetches Lexend from Google Fonts. If you're offline, the browser falls back to Verdana/Comic Sans.

**AI features not working?**
Check that your Gemini API key is saved in the popup. Open DevTools → Background page console for error details.

**Reader Mode shows stub message?**
Download Readability.js per Step 1 above.

**Score always shows `—`?**
The score only updates when the background alarm fires (every 30s) AND the tab is active.

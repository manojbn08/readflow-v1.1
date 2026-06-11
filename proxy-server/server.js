/**
 * ReadFlow Backend Proxy Server
 * Express.js server that proxies requests to Gemini API
 *
 * Deploy this to Railway, Render, Fly.io, or any Node host.
 * Set GEMINI_API_KEY in your environment variables.
 *
 * Endpoints:
 *   POST /simplify  { prompt: string } → { text: string }
 *   POST /define    { prompt: string } → { text: string }
 *   GET  /health    → { ok: true }
 */

const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;

// ─── MIDDLEWARE ───────────────────────────────────────────────────────────────
app.use(cors({
  origin: "*", // Lock this down to your extension ID in production:
               // "chrome-extension://YOUR_EXTENSION_ID"
  methods: ["GET", "POST"],
}));
app.use(express.json({ limit: "16kb" }));

// ─── RATE LIMITING (simple in-memory) ────────────────────────────────────────
const rateLimits = new Map(); // ip → { count, resetAt }
const RATE_LIMIT = 60;        // requests per window
const RATE_WINDOW = 60000;    // 1 minute

function checkRate(ip) {
  const now = Date.now();
  const entry = rateLimits.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimits.set(ip, { count: 1, resetAt: now + RATE_WINDOW });
    return true;
  }
  if (entry.count >= RATE_LIMIT) return false;
  entry.count++;
  return true;
}

// ─── GEMINI HELPER ────────────────────────────────────────────────────────────
async function callGemini(prompt, maxTokens = 400) {
  const res = await fetch(GEMINI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        maxOutputTokens: maxTokens,
        temperature: 0.3,
      },
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gemini error ${res.status}: ${err}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
  return text;
}

// ─── ROUTES ──────────────────────────────────────────────────────────────────
app.get("/health", (_, res) => res.json({ ok: true, service: "ReadFlow Proxy" }));

app.post("/simplify", async (req, res) => {
  const ip = req.ip;
  if (!checkRate(ip)) return res.status(429).json({ ok: false, error: "Rate limit exceeded" });

  const { prompt } = req.body;
  if (!prompt || typeof prompt !== "string" || prompt.length > 5000) {
    return res.status(400).json({ ok: false, error: "Invalid prompt" });
  }

  try {
    const text = await callGemini(prompt, 400);
    res.json({ ok: true, text });
  } catch (err) {
    console.error("[/simplify]", err.message);
    res.status(500).json({ ok: false, error: "Gemini request failed" });
  }
});

app.post("/define", async (req, res) => {
  const ip = req.ip;
  if (!checkRate(ip)) return res.status(429).json({ ok: false, error: "Rate limit exceeded" });

  const { prompt } = req.body;
  if (!prompt || typeof prompt !== "string" || prompt.length > 500) {
    return res.status(400).json({ ok: false, error: "Invalid prompt" });
  }

  try {
    const text = await callGemini(prompt, 80);
    res.json({ ok: true, text });
  } catch (err) {
    console.error("[/define]", err.message);
    res.status(500).json({ ok: false, error: "Gemini request failed" });
  }
});

// ─── START ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`ReadFlow proxy running on port ${PORT}`);
  if (!GEMINI_API_KEY) {
    console.warn("⚠️  GEMINI_API_KEY is not set — AI features will fail.");
  }
});

module.exports = app;

const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function readKeyFile() {
  try {
    return fs.readFileSync(path.join(__dirname, "gemini.key"), "utf8").trim();
  } catch (e) {
    return "";
  }
}

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || readKeyFile();
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const I18N = {
  fr: {
    questions: [
      { text: "Salut ! Comment tu t'appelles ?", key: "name" },
      { text: "Enchanté. Raconte-moi un souvenir d'enfance en une phrase.", key: "memory" },
      { text: "Si tu pouvais avoir un super-pouvoir, lequel choisirais-tu et pourquoi ?", key: "superpower" },
      { text: "Petite énigme : qu'est-ce qui a des clés mais ne peut pas ouvrir de porte ?", key: "riddle" },
      { text: "Dernière question : décris ce que tu ressens en ce moment avec un emoji ou un mot.", key: "feeling" }
    ],
    start: "Bienvenue sur chatb ! Je vais te poser quelques questions pour faire connaissance.",
    labels: { human: "Profil naturel", uncertain: "Profil incertain", bot: "Profil automatisé" },
    closing: {
      human: "Merci pour ces réponses, c'était un plaisir de discuter !",
      uncertain: "Hmm... difficile à dire. Ton profil reste un peu mystérieux.",
      bot: "Merci ! Ton style de réponses est très régulier, presque automatique."
    },
    reasons: {
      nameOk: "Nom naturel.",
      nameBad: "Nom peu naturel.",
      memoryOk: "Souvenir personnel crédible.",
      memoryVague: "Souvenir trop vague.",
      justifOk: "Justification personnelle présente.",
      justifShort: "Justification un peu courte.",
      riddleOk: "Bonne réponse à l'énigme.",
      riddleCreative: "Réponse créative à l'énigme.",
      riddleNone: "Énigme sans réponse.",
      feeling: "Expression émotionnelle détectée.",
      fast: "Réponses anormalement rapides.",
      naturalTime: "Temps de réponse naturel.",
      short: "Réponses très courtes.",
      repetitive: "Réponses répétitives."
    }
  },
  en: {
    questions: [
      { text: "Hi! What's your name?", key: "name" },
      { text: "Nice to meet you. Tell me a childhood memory in one sentence.", key: "memory" },
      { text: "If you could have one superpower, which would you choose and why?", key: "superpower" },
      { text: "Quick riddle: what has keys but can't open a door?", key: "riddle" },
      { text: "Last question: describe how you feel right now with an emoji or a word.", key: "feeling" }
    ],
    start: "Welcome to chatb! I'll ask you a few questions to get to know you.",
    labels: { human: "Natural profile", uncertain: "Uncertain profile", bot: "Automated profile" },
    closing: {
      human: "Thanks for your answers, it was a pleasure chatting with you!",
      uncertain: "Hmm... hard to tell. Your profile stays a bit mysterious.",
      bot: "Thanks! Your answer style is very regular, almost automatic."
    },
    reasons: {
      nameOk: "Natural name.",
      nameBad: "Unnatural name.",
      memoryOk: "Credible personal memory.",
      memoryVague: "Memory too vague.",
      justifOk: "Personal justification present.",
      justifShort: "Justification a bit short.",
      riddleOk: "Correct answer to the riddle.",
      riddleCreative: "Creative answer to the riddle.",
      riddleNone: "No answer to the riddle.",
      feeling: "Emotional expression detected.",
      fast: "Unusually fast answers.",
      naturalTime: "Natural response time.",
      short: "Very short answers.",
      repetitive: "Repetitive answers."
    }
  }
};

function normLang(lang) {
  return String(lang || "").toLowerCase().startsWith("en") ? "en" : "fr";
}

function analyze(answers, meta, lang) {
  const R = I18N[normLang(lang)].reasons;
  let score = 0;
  const reasons = [];

  const name = (answers.name || "").trim();
  if (name.length >= 2 && /[a-zA-ZÀ-ÿ]/.test(name) && name.length < 40) {
    score += 15;
    reasons.push(R.nameOk);
  } else {
    reasons.push(R.nameBad);
  }

  const memory = (answers.memory || "").trim();
  const memWords = memory.split(/\s+/).filter(Boolean);
  if (memWords.length >= 5) score += 20;
  const personal = normLang(lang) === "en"
    ? /\b(i|my|me|we|our|i'm|i've)\b/i.test(memory)
    : /(je|moi|mon|ma|mes|nous|j')/i.test(memory);
  if (personal) { score += 10; reasons.push(R.memoryOk); }
  if (memory.length > 120) score += 5;
  if (memWords.length < 3) reasons.push(R.memoryVague);

  const sp = (answers.superpower || "").trim().toLowerCase();
  const spWords = sp.split(/\s+/).filter(Boolean);
  if (spWords.length >= 4) score += 15;
  const justif = normLang(lang) === "en" ? /(because|since|so that|to |for )/i.test(sp) : /(parce|car|pour|afin)/i.test(sp);
  if (justif) { score += 10; reasons.push(R.justifOk); }
  else if (spWords.length > 0) reasons.push(R.justifShort);

  const riddle = (answers.riddle || "").trim().toLowerCase();
  if (/piano|keyboard|clavier|music|musique/.test(riddle)) {
    score += 15;
    reasons.push(R.riddleOk);
  } else if (riddle.length > 0) {
    score += 8;
    reasons.push(R.riddleCreative);
  } else {
    reasons.push(R.riddleNone);
  }

  const feeling = (answers.feeling || "").trim();
  if (/\p{Extended_Pictographic}/u.test(feeling) || feeling.length >= 2) {
    score += 10;
    reasons.push(R.feeling);
  }

  const avgMs = meta && meta.avgResponseMs ? meta.avgResponseMs : 5000;
  if (avgMs < 600) {
    score -= 20;
    reasons.push(R.fast);
  } else if (avgMs > 1500 && avgMs < 120000) {
    score += 10;
    reasons.push(R.naturalTime);
  }

  const totalChars = Object.values(answers).join(" ").length;
  if (totalChars < 20) { score -= 15; reasons.push(R.short); }
  if (totalChars > 120) score += 5;

  const uniqueRatio = new Set(Object.values(answers).join(" ").toLowerCase().split(/\s+/).filter(Boolean)).size /
    Math.max(1, Object.values(answers).join(" ").toLowerCase().split(/\s+/).filter(Boolean).length);
  if (uniqueRatio < 0.4) { score -= 10; reasons.push(R.repetitive); }

  score = Math.max(0, Math.min(100, score));
  let verdict;
  if (score >= 65) verdict = "human";
  else if (score >= 40) verdict = "uncertain";
  else verdict = "bot";

  const label = I18N[normLang(lang)].labels[verdict];
  return { score, verdict, label, reasons };
}

function closingFor(verdict, lang) {
  return I18N[normLang(lang)].closing[verdict];
}

function scoreToVerdict(score) {
  if (score >= 65) return "human";
  if (score >= 40) return "uncertain";
  return "bot";
}

function stripFences(text) {
  return String(text)
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
}

function clampScore(n) {
  return Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
}

async function analyzeWithGemini(answers, meta, lang) {
  const language = normLang(lang) === "en" ? "English" : "French";
  const formatted = Object.entries(answers || {})
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");
  const avgMs = meta && meta.avgResponseMs ? meta.avgResponseMs : 5000;

  const prompt = `You are "chatb", a playful assistant that estimates whether a person's answers were written by a real human or generated by a bot.

Analyze the answers below and give a human-likeness score from 0 to 100.
Consider: personal details, natural language, coherence, creativity, emotional expression, typing/response time and whether answers look copy-pasted or robotic.

Answers:
${formatted}

Average response time: ${avgMs} ms (under 600ms is suspiciously fast).

Verdict rules:
- score >= 65 -> "human"
- score 40-64 -> "uncertain"
- score < 40 -> "bot"

Respond ONLY with valid JSON in this exact shape:
{"score": <integer 0-100>, "verdict": "human" | "uncertain" | "bot", "reasons": ["...", "..."]}

Provide 3 to 5 short reasons. Every reason MUST be written in ${language}. Do not include any text outside the JSON.`;

  const res = await fetch(GEMINI_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": GEMINI_API_KEY
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: "application/json",
        maxOutputTokens: 512
      }
    }),
    signal: AbortSignal.timeout(15000)
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Gemini HTTP ${res.status} ${detail.slice(0, 160)}`);
  }

  const data = await res.json();
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  const text = parts.map((p) => p.text || "").join("");
  const parsed = JSON.parse(stripFences(text));

  const score = clampScore(parsed.score);
  const verdict = ["human", "uncertain", "bot"].includes(parsed.verdict)
    ? parsed.verdict
    : scoreToVerdict(score);
  const reasons = Array.isArray(parsed.reasons)
    ? parsed.reasons.map((r) => String(r)).slice(0, 6)
    : [];
  const label = I18N[normLang(lang)].labels[verdict];

  return { score, verdict, label, reasons, source: "gemini" };
}

async function getResult(answers, meta, lang) {
  if (GEMINI_API_KEY) {
    try {
      return await analyzeWithGemini(answers, meta, lang);
    } catch (e) {
      console.warn("Gemini failed, falling back to local scoring:", e.message);
    }
  }
  const result = analyze(answers, meta, lang);
  result.source = "rules";
  return result;
}

async function geminiJSON(prompt, temperature, maxOutputTokens) {
  const res = await fetch(GEMINI_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": GEMINI_API_KEY
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: typeof temperature === "number" ? temperature : 0.4,
        responseMimeType: "application/json",
        maxOutputTokens: maxOutputTokens || 512
      }
    }),
    signal: AbortSignal.timeout(15000)
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Gemini HTTP ${res.status} ${detail.slice(0, 160)}`);
  }

  const data = await res.json();
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  const text = parts.map((p) => p.text || "").join("");
  return JSON.parse(stripFences(text));
}

const THEMES = ["name", "memory", "superpower", "riddle", "feeling"];

async function generateQuestions(lang) {
  const l = normLang(lang);
  const dict = I18N[l];
  const fallback = dict.questions.map((q) => ({ ...q }));

  if (!GEMINI_API_KEY) return { questions: fallback, source: "rules" };

  const language = l === "en" ? "English" : "French";
  const prompt = `You are "chatb", a warm and playful assistant. Write exactly 5 short questions to get to know a person for a fun mini-test.

Use exactly these themes/keys, in this order:
- "name": ask for their name
- "memory": ask for a childhood memory in one sentence
- "superpower": ask which superpower they would choose and why
- "riddle": ask a simple fun riddle
- "feeling": ask how they feel right now with an emoji or a word

Rules:
- Write every question in ${language}.
- Keep each question under 120 characters.
- Be friendly, natural and varied.

Respond ONLY with valid JSON in this exact shape:
{"questions":[{"key":"name","text":"..."},{"key":"memory","text":"..."},{"key":"superpower","text":"..."},{"key":"riddle","text":"..."},{"key":"feeling","text":"..."}]}`;

  try {
    const parsed = await geminiJSON(prompt, 0.9, 600);
    const list = Array.isArray(parsed.questions) ? parsed.questions : [];
    const generated = THEMES.map((theme) => {
      const found = list.find((q) => q && String(q.key || "").toLowerCase() === theme);
      const text = found && found.text ? String(found.text).trim().slice(0, 140) : "";
      return text ? { key: theme, text } : null;
    });
    if (generated.every(Boolean)) {
      return { questions: generated, source: "gemini" };
    }
    const merged = THEMES.map((theme, idx) => generated[idx] || fallback[idx]);
    return { questions: merged, source: "gemini" };
  } catch (e) {
    console.warn("Gemini question generation failed, using defaults:", e.message);
    return { questions: fallback, source: "rules" };
  }
}

const sessions = new Map();
const SESSION_TTL = 60 * 60 * 1000;

function cleanupSessions() {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.createdAt > SESSION_TTL) sessions.delete(id);
  }
}

app.get("/api/start", async (req, res) => {
  const lang = normLang(req.query.lang);
  const dict = I18N[lang];
  cleanupSessions();

  const { questions, source } = await generateQuestions(lang);
  const sessionId = crypto.randomUUID();
  sessions.set(sessionId, {
    questions,
    answers: {},
    lang,
    createdAt: Date.now()
  });

  res.json({
    sessionId,
    lang,
    source,
    message: dict.start,
    question: questions[0],
    total: questions.length,
    index: 0
  });
});

app.post("/api/answer", async (req, res) => {
  const { sessionId, index, answer, meta } = req.body || {};
  const session = sessions.get(sessionId);
  if (!session) {
    return res.status(400).json({ error: "Invalid or expired session" });
  }

  const { questions, lang } = session;
  const i = typeof index === "number" ? index : 0;
  const current = questions[i];
  if (!current) return res.status(400).json({ error: "Invalid index" });

  session.answers[current.key] = String(answer || "");
  const nextIndex = i + 1;

  if (nextIndex >= questions.length) {
    const result = await getResult(session.answers, meta || {}, lang);
    const payloadAnswers = { ...session.answers };
    sessions.delete(sessionId);
    return res.json({
      done: true,
      result,
      closing: closingFor(result.verdict, lang),
      answers: payloadAnswers
    });
  }

  return res.json({
    done: false,
    question: questions[nextIndex],
    index: nextIndex,
    total: questions.length,
    answers: { ...session.answers }
  });
});

app.post("/api/result", async (req, res) => {
  const { answers, meta, lang } = req.body || {};
  const l = normLang(lang);
  const result = await getResult(answers || {}, meta || {}, l);
  return res.json({ result, closing: closingFor(result.verdict, l) });
});

app.get("/api/status", (req, res) => {
  res.json({ ai: Boolean(GEMINI_API_KEY), model: GEMINI_MODEL });
});

app.listen(PORT, () => {
  console.log(`chatb running on http://localhost:${PORT}`);
  console.log(GEMINI_API_KEY
    ? `Gemini AI enabled (model: ${GEMINI_MODEL})`
    : "Gemini key not set — using local scoring. Set GEMINI_API_KEY or create gemini.key");
});

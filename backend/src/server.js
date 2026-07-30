require("dotenv").config();
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const pdfParse = require("pdf-parse");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { buildMessages } = require("./prompts");

const PORT = process.env.PORT || 5000;
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 15);
const CORS_ORIGIN = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((s) => s.trim());

if (!process.env.GEMINI_API_KEY) {
  // Fail loudly at boot rather than silently 500-ing on first request.
  console.error("FATAL: GEMINI_API_KEY is not set. Check your .env file.");
  process.exit(1);
}

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const app = express();
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json({ limit: "2mb" })); // for pasted text

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = [
      "application/pdf",
      "text/plain",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ].includes(file.mimetype);
    cb(ok ? null : new Error("Unsupported file type"), ok);
  },
});

const VALID_ACTIONS = ["summary", "extraction", "rewrite", "explanation"];
const MAX_CHARS = 100000; // guardrail so we don't blow the context window / cost

async function extractText(file) {
  if (!file) return null;
  if (file.mimetype === "application/pdf") {
    const parsed = await pdfParse(file.buffer);
    return parsed.text;
  }
  // .txt and best-effort for doc/docx (plain decode; for real docx parsing
  // you'd add mammoth here - kept out to keep the backend dependency-light)
  return file.buffer.toString("utf-8");
}

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// POST /api/analyze
// multipart/form-data: file (optional), text (optional), action (required)
// Streams back plain text chunks (Server-Sent-Events-lite: just chunked text)
app.post("/api/analyze", upload.single("file"), async (req, res) => {
  try {
    const action = req.body.action;
    if (!VALID_ACTIONS.includes(action)) {
      return res.status(400).json({ error: `action must be one of ${VALID_ACTIONS.join(", ")}` });
    }

    let documentText = req.body.text || "";
    if (req.file) {
      documentText = await extractText(req.file);
    }

    if (!documentText || !documentText.trim()) {
      return res.status(400).json({ error: "No document text or file provided." });
    }

    if (documentText.length > MAX_CHARS) {
      documentText = documentText.slice(0, MAX_CHARS);
    }

    const { system, messages } = buildMessages(action, documentText);
    const userPrompt = messages[0].content;

    // Set up streaming response to the browser
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    try {
      const model = genAI.getGenerativeModel({
        model: "gemini-3.6-flash",
        systemInstruction: system,
      });

      const result = await model.generateContentStream(userPrompt);

      for await (const chunk of result.stream) {
        const textDelta = chunk.text();
        if (textDelta) {
          res.write(`data: ${JSON.stringify({ delta: textDelta })}\n\n`);
        }
      }

      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    } catch (streamErr) {
      console.error("Gemini stream error:", streamErr);
      res.write(`data: ${JSON.stringify({ error: "Streaming error from AI model." })}\n\n`);
      res.end();
    }
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      res.status(500).json({ error: err.message || "Internal server error" });
    } else {
      res.end();
    }
  }
});

// Multer/file errors land here
app.use((err, req, res, next) => {
  if (err) {
    return res.status(400).json({ error: err.message });
  }
  next();
});

app.listen(PORT, () => {
  console.log(`Document Analyzer backend listening on port ${PORT}`);
});

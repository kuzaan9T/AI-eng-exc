import "dotenv/config";
import express from "express";
import path from "node:path";
import { runSearch } from "./graph.js";

const app = express();
const PORT = process.env.PORT || 3009;

app.use(express.static(path.join(import.meta.dirname, "..", "public")));

// search with live updates (server-sent events) so the page can show what every agent is doing
app.get("/api/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  const gl = /^[a-z]{2}$/.test(req.query.gl || "") ? req.query.gl : "us";

  if (!q) return res.status(400).json({ error: "Type something to search" });
  if (q.length > 120) return res.status(400).json({ error: "Search is too long" });

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });

  const controller = new AbortController();
  res.on("close", () => controller.abort());

  const emit = (event) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  const ping = setInterval(() => res.write(": ping\n\n"), 15000);
  try {
    const result = await runSearch(q, { emit, signal: controller.signal, gl });
    if (result) emit({ type: "result", result });
  } catch (err) {
    console.error(err);
    emit({ type: "error", message: err.message });
  } finally {
    clearInterval(ping);
    emit({ type: "end" });
    res.end();
  }
});

app.get("/api/health", (req, res) => {
  res.json({ ok: true, openai: !!process.env.OPENAI_API_KEY, serper: !!process.env.SERPER_API_KEY });
});

app.listen(PORT, () => {
  console.log(`Product search running on http://localhost:${PORT}`);
  if (!process.env.SERPER_API_KEY) console.log("Missing SERPER_API_KEY in .env");
  if (!process.env.OPENAI_API_KEY) console.log("Missing OPENAI_API_KEY in .env");
});

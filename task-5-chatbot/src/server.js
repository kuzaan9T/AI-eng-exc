import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleChat, getHistory, clearHistory } from "./chat.js";
import { runQuery } from "./tools/database.js";
import { rateJoke } from "./tools/jokes.js";
import { isDbConnected } from "./db.js";
import { AppError } from "./lib/errors.js";

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

export function createApp() {
  const app = express();
  app.use(express.json({ limit: "20kb" }));
  app.use(express.static(publicDir));

  app.get("/api/health", (req, res) => {
    res.json({ ok: true, db: isDbConnected() });
  });

  app.post("/api/chat", async (req, res) => {
    res.json(await handleChat(req.body?.sessionId, req.body?.message));
  });

  app.get("/api/history/:sessionId", async (req, res) => {
    res.json({ messages: await getHistory(req.params.sessionId) });
  });

  app.delete("/api/history/:sessionId", async (req, res) => {
    res.json(await clearHistory(req.params.sessionId));
  });

  // used by the table pagination buttons
  app.post("/api/query", async (req, res) => {
    res.json(await runQuery(req.body?.query, req.body?.page));
  });

  app.post("/api/jokes/:id/rate", async (req, res) => {
    res.json(await rateJoke(req.params.id, req.body?.vote));
  });

  app.use("/api", (req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON in request" });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request is too large" });
    if (err instanceof AppError) return res.status(err.status).json({ error: err.message });
    if (/Mongo(Server|Network|NotConnected)|MongooseServerSelection/.test(err.name) || !isDbConnected()) {
      return res.status(503).json({ error: "The database isn't reachable right now. Please try again shortly." });
    }
    console.error(err);
    res.status(500).json({ error: "Something went wrong on our side. Please try again." });
  });

  return app;
}

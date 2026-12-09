import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import fs from "node:fs/promises";
import path from "node:path";
import { Conversation, Message, DEFAULT_TITLE } from "./models.js";
import { streamReply, generateImage, friendlyError, IMAGES_DIR } from "./ai.js";

const PORT = process.env.PORT || 3000;
const HISTORY_LIMIT = 20;

const app = express();
app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(import.meta.dirname, "..", "public")));
app.use("/generated", express.static(IMAGES_DIR));

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function findConversation(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Conversation not found");
  const conv = await Conversation.findById(id);
  if (!conv) throw new HttpError(404, "Conversation not found");
  return conv;
}

// what the model sees for each saved message
function toModelMessage(m) {
  let content = m.content || "";
  if (m.imagePrompt) content += `\n(Note: in this turn I already generated and showed the user an image of: ${m.imagePrompt})`;
  return { role: m.role, content: content.trim() || "(empty)" };
}

// ---------- conversations ----------

app.get("/api/conversations", async (req, res) => {
  const conversations = await Conversation.find().sort({ updatedAt: -1 }).limit(100).lean();
  res.json(conversations);
});

app.post("/api/conversations", async (req, res) => {
  const conv = await Conversation.create({});
  res.status(201).json(conv);
});

app.get("/api/conversations/:id", async (req, res) => {
  const conv = await findConversation(req.params.id);
  const messages = await Message.find({ conversationId: conv._id }).sort({ createdAt: 1 }).lean();
  res.json({ conversation: conv, messages });
});

app.delete("/api/conversations/:id", async (req, res) => {
  const conv = await findConversation(req.params.id);
  const images = await Message.find({ conversationId: conv._id, imageUrl: { $ne: null } }).lean();

  await Message.deleteMany({ conversationId: conv._id });
  await conv.deleteOne();

  // clean up the image files too
  await Promise.all(images.map((m) => fs.unlink(path.join(IMAGES_DIR, path.basename(m.imageUrl))).catch(() => {})));
  res.json({ ok: true });
});

app.get("/api/stats", async (req, res) => {
  const [conversations, messages, images] = await Promise.all([
    Conversation.countDocuments(),
    Message.countDocuments(),
    Message.countDocuments({ imageUrl: { $ne: null } }),
  ]);
  res.json({ conversations, messages, images });
});

// ---------- send a message (streams the answer back) ----------

app.post("/api/conversations/:id/messages", async (req, res) => {
  const conv = await findConversation(req.params.id);

  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  if (!content) throw new HttpError(400, "Please type a message");
  if (content.length > 4000) throw new HttpError(400, "Message is too long (max 4000 characters)");

  await Message.create({ conversationId: conv._id, role: "user", content });

  // server-sent events
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  // first message becomes the title
  if (conv.title === DEFAULT_TITLE) {
    conv.title = content.length > 50 ? content.slice(0, 47) + "..." : content;
    send({ type: "title", title: conv.title });
  }

  // stop calling openai if the user closes the page
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  const recent = await Message.find({ conversationId: conv._id }).sort({ createdAt: -1 }).limit(HISTORY_LIMIT).lean();
  const history = recent.reverse().map(toModelMessage);

  let text = "";
  let imageUrl = null;
  let imagePrompt = null;

  try {
    for await (const event of streamReply(history, controller.signal)) {
      if (event.type === "text") {
        text += event.delta;
        send(event);
      } else if (event.type === "image_request" && !imageUrl) {
        send({ type: "image_start", prompt: event.prompt });
        imageUrl = await generateImage(event.prompt, controller.signal);
        imagePrompt = event.prompt;
        send({ type: "image", url: imageUrl, prompt: imagePrompt });
      }
    }

    const message = await Message.create({ conversationId: conv._id, role: "assistant", content: text, imageUrl, imagePrompt });
    conv.updatedAt = new Date();
    conv.markModified("updatedAt");
    await conv.save();

    send({ type: "done", message });
  } catch (err) {
    if (controller.signal.aborted) return;
    console.error("ai error:", err.message);

    // keep whatever was written before the error
    if (text || imageUrl) {
      await Message.create({ conversationId: conv._id, role: "assistant", content: text, imageUrl, imagePrompt }).catch(() => {});
    }
    await conv.save().catch(() => {});
    send({ type: "error", message: friendlyError(err) });
  }
  res.end();
});

// ---------- errors ----------

app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  console.error(err);
  if (res.headersSent) return res.end();
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

// ---------- start ----------

try {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/ai_chat", { serverSelectionTimeoutMS: 5000 });
} catch (err) {
  console.error(`Couldn't connect to MongoDB: ${err.message}`);
  console.error("Make sure MongoDB is running and MONGODB_URI in .env is right.");
  process.exit(1);
}

app.listen(PORT, () => console.log(`Running on http://localhost:${PORT}`));

import OpenAI from "openai";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const client = new OpenAI({ maxRetries: 2 });

const CHAT_MODEL = process.env.CHAT_MODEL || "gpt-4o-mini";
const IMAGE_MODEL = process.env.IMAGE_MODEL || "gpt-image-2";

export const IMAGES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "generated");

const SYSTEM_PROMPT = `You are a helpful AI assistant.
Use markdown when it helps (headings, lists, bold, code blocks).
When the user asks you to create, draw, generate or make a NEW image, picture, photo, logo or illustration, call generate_image with a detailed prompt. Before calling it, write one short sentence saying what you're going to make.
Only call generate_image when the user clearly wants a new image. Questions about an image you already made are answered with text.`;

const tools = [
  {
    type: "function",
    function: {
      name: "generate_image",
      description: "Generate an image from a text description",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Detailed description of the image: subject, style, colors, lighting" },
        },
        required: ["prompt"],
      },
    },
  },
];

// streams the reply. yields { type: "text", delta } while writing,
// and { type: "image_request", prompt } if the model wants an image
export async function* streamReply(history, signal) {
  const stream = await client.chat.completions.create(
    {
      model: CHAT_MODEL,
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...history],
      tools,
      stream: true,
    },
    { signal }
  );

  // tool calls come in pieces, so collect them
  const calls = [];
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta;
    if (!delta) continue;

    if (delta.content) yield { type: "text", delta: delta.content };

    for (const tc of delta.tool_calls ?? []) {
      calls[tc.index] ??= { name: "", args: "" };
      if (tc.function?.name) calls[tc.index].name += tc.function.name;
      if (tc.function?.arguments) calls[tc.index].args += tc.function.arguments;
    }
  }

  for (const call of calls) {
    if (call?.name !== "generate_image") continue;
    try {
      const { prompt } = JSON.parse(call.args);
      if (prompt) yield { type: "image_request", prompt };
    } catch {
      // bad json from the model, skip it
    }
  }
}

// generates the image and saves it to /generated, returns the url
export async function generateImage(prompt, signal) {
  const res = await client.images.generate(
    { model: IMAGE_MODEL, prompt, size: "1024x1024", quality: "medium" },
    { signal }
  );

  const file = `${crypto.randomUUID()}.png`;
  await fs.mkdir(IMAGES_DIR, { recursive: true });
  await fs.writeFile(path.join(IMAGES_DIR, file), Buffer.from(res.data[0].b64_json, "base64"));
  return `/generated/${file}`;
}

export function friendlyError(err) {
  if (err.status === 401) return "The OpenAI API key is missing or invalid.";
  if (err.status === 429) return "Too many requests or out of credit. Please wait a moment and try again.";
  if (err.status === 400 && /safety|policy|moderation/i.test(err.message)) {
    return "That image couldn't be generated because it goes against the content policy. Try describing it differently.";
  }
  return "Something went wrong talking to the AI. Please try again.";
}

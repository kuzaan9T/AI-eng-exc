import { client } from "./client.js";
import { withFallback } from "./resilience.js";

// $ per image (dall-e-3 standard, gpt-image-1 low quality)
// gpt-image-2 is a rough estimate, used as the last fallback since the older models got retired
const PRICES = {
  "dall-e-3": { "1792x1024": 0.08, "1024x1024": 0.04 },
  "gpt-image-1": { "1536x1024": 0.016, "1024x1024": 0.011 },
  "gpt-image-2": { "1536x1024": 0.016, "1024x1024": 0.011 },
};

async function generate(model, prompt, size) {
  const params = { model, prompt, size, n: 1 };
  if (model === "dall-e-3") {
    params.quality = "standard";
    params.response_format = "b64_json";
  } else {
    params.quality = "low";
  }

  const res = await client.images.generate(params);
  return {
    result: Buffer.from(res.data[0].b64_json, "base64"),
    cost: PRICES[model][size],
  };
}

// header with dall-e-3, then gpt-image-1, then gpt-image-2
export function createHeader(topic) {
  const prompt = `Wide blog header image for an article about "${topic}". Modern, clean, eye-catching, no text.`;
  return withFallback([
    { model: "dall-e-3", run: () => generate("dall-e-3", prompt, "1792x1024") },
    { model: "gpt-image-1", run: () => generate("gpt-image-1", prompt, "1536x1024") },
    { model: "gpt-image-2", run: () => generate("gpt-image-2", prompt, "1536x1024") },
  ]);
}

// thumbnail with gpt-image-1, then dall-e-3, then gpt-image-2
export function createThumbnail(topic) {
  const prompt = `Simple square thumbnail icon for "${topic}". Bold shapes, bright colors, no text.`;
  return withFallback([
    { model: "gpt-image-1", run: () => generate("gpt-image-1", prompt, "1024x1024") },
    { model: "dall-e-3", run: () => generate("dall-e-3", prompt, "1024x1024") },
    { model: "gpt-image-2", run: () => generate("gpt-image-2", prompt, "1024x1024") },
  ]);
}

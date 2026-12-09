import { client } from "./client.js";
import { withFallback } from "./resilience.js";

// $ per 1M tokens [input, output]
const PRICES = {
  "gpt-4o-mini": [0.15, 0.6],
  "gpt-4o": [2.5, 10],
};

async function chat(model, messages, json = false) {
  const res = await client.chat.completions.create({
    model,
    messages,
    ...(json && { response_format: { type: "json_object" } }),
  });
  const [inPrice, outPrice] = PRICES[model];
  const { prompt_tokens, completion_tokens } = res.usage;
  return {
    result: res.choices[0].message.content,
    cost: (prompt_tokens * inPrice + completion_tokens * outPrice) / 1_000_000,
  };
}

// if gpt-4o-mini fails, fall back to gpt-4o
function chatWithFallback(messages, json) {
  return withFallback(
    ["gpt-4o-mini", "gpt-4o"].map((model) => ({ model, run: () => chat(model, messages, json) }))
  );
}

export function writeArticle(topic) {
  return chatWithFallback([
    { role: "system", content: "You are a blog writer. Write clear, engaging articles in markdown." },
    { role: "user", content: `Write a blog article of about 500 words about: ${topic}. Start with a # title.` },
  ]);
}

export function writeSummary(article) {
  return chatWithFallback([
    { role: "user", content: `Summarize this article in 3 sentences:\n\n${article}` },
  ]);
}

export async function writeSocialPosts(article) {
  const out = await chatWithFallback(
    [
      {
        role: "user",
        content: `Write social media posts promoting this article. Return JSON with the keys "twitter" (under 280 characters), "linkedin" and "instagram" (with hashtags).\n\n${article}`,
      },
    ],
    true
  );
  return { ...out, result: JSON.parse(out.result) };
}

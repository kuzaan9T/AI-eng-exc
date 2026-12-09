import "dotenv/config";
import OpenAI from "openai";
import fs from "node:fs";
import path from "node:path";
import * as readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const client = new OpenAI();
const rl = readline.createInterface({ input, output });
const lines = rl[Symbol.asyncIterator]();

async function ask(prompt) {
  output.write(prompt);
  const { value, done } = await lines.next();
  return done ? "" : value.trim();
}

// each model supports different sizes
const SIZES = {
  "gpt-image-1": { square: "1024x1024", landscape: "1536x1024", portrait: "1024x1536" },
  "dall-e-3": { square: "1024x1024", landscape: "1792x1024", portrait: "1024x1792" },
};

// price per image in USD (gpt-image-1 medium quality, dall-e-3 standard quality)
const PRICES = {
  "gpt-image-1": { "1024x1024": 0.042, "1536x1024": 0.063, "1024x1536": 0.063 },
  "dall-e-3": { "1024x1024": 0.04, "1792x1024": 0.08, "1024x1792": 0.08 },
};

let totalCost = 0;

async function suggestPrompts(theme) {
  const res = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "user",
        content: `Suggest 3 better, more detailed image generation prompts for the theme "${theme}". Add details like lighting, mood, colors and composition. Reply with one prompt per line, no numbers.`,
      },
    ],
  });

  // gpt-4o-mini: $0.15 / 1M input tokens, $0.60 / 1M output tokens
  const { prompt_tokens, completion_tokens } = res.usage;
  totalCost += (prompt_tokens * 0.15 + completion_tokens * 0.6) / 1_000_000;

  return res.choices[0].message.content
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 3);
}

async function generate(job, prompt, outDir) {
  const params = { model: job.model, prompt, size: job.size, n: 1 };

  if (job.model === "dall-e-3") {
    params.style = job.style;
    params.quality = "standard";
    params.response_format = "b64_json";
  } else {
    params.quality = "medium"; // gpt-image-1 always returns base64
  }

  const start = Date.now();
  const res = await client.images.generate(params);
  const seconds = (Date.now() - start) / 1000;

  const file = `${job.model}_${job.shape}${job.style ? "_" + job.style : ""}.png`;
  fs.writeFileSync(path.join(outDir, file), Buffer.from(res.data[0].b64_json, "base64"));

  const cost = PRICES[job.model][job.size];
  totalCost += cost;

  return {
    file,
    model: job.model,
    shape: job.shape,
    size: job.size,
    style: job.style || "n/a",
    quality: params.quality,
    prompt,
    revised_prompt: res.data[0].revised_prompt || null,
    cost,
    seconds,
    created_at: new Date().toISOString(),
  };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

function makeGallery(theme, images, outDir) {
  const cards = images
    .map(
      (img) => `
    <div class="card">
      <img src="${img.file}" alt="${escapeHtml(img.model + " " + img.shape)}">
      <p><b>${img.model}</b> - ${img.shape} (${img.size})</p>
      <p>style: ${img.style} | quality: ${img.quality}</p>
      <p>cost: $${img.cost.toFixed(3)} | ${img.seconds}s</p>
      ${img.revised_prompt ? `<details><summary>revised prompt</summary>${escapeHtml(img.revised_prompt)}</details>` : ""}
    </div>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Gallery - ${escapeHtml(theme)}</title>
<style>
  body { font-family: sans-serif; background: #111; color: #eee; padding: 20px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
  .card { background: #222; padding: 10px; border-radius: 8px; }
  .card img { width: 100%; border-radius: 4px; }
  .card p { margin: 4px 0; font-size: 14px; }
</style>
</head>
<body>
  <h1>${escapeHtml(theme)}</h1>
  <p>Prompt: ${escapeHtml(images[0]?.prompt || "")}</p>
  <p>${images.length} images | total cost: $${totalCost.toFixed(3)}</p>
  <div class="grid">${cards}</div>
</body>
</html>`;

  fs.writeFileSync(path.join(outDir, "gallery.html"), html);
}

async function main() {
  const theme = await ask('Enter a theme (e.g. "cyberpunk cityscape"): ');
  if (!theme) return rl.close();

  // bonus: prompt suggestions
  console.log("\nPrompt suggestions:");
  const suggestions = await suggestPrompts(theme);
  suggestions.forEach((s, i) => console.log(`  ${i + 1}) ${s}`));
  const pick = await ask("Pick one (1-3) or press Enter to use your theme as is: ");
  const prompt = suggestions[Number(pick) - 1] || theme;
  console.log(`\nUsing prompt: ${prompt}\n`);

  // gpt-image-1 has no style option, vivid/natural is only on dall-e-3
  const jobs = [];
  for (const [model, sizes] of Object.entries(SIZES)) {
    for (const [shape, size] of Object.entries(sizes)) {
      const styles = model === "dall-e-3" ? ["vivid", "natural"] : [null];
      for (const style of styles) jobs.push({ model, shape, size, style });
    }
  }

  const outDir = path.join("output", new Date().toISOString().replace(/[:.]/g, "-"));
  fs.mkdirSync(outDir, { recursive: true });

  const images = [];
  for (const job of jobs) {
    const label = `${job.model} ${job.shape}${job.style ? " " + job.style : ""}`;
    console.log(`Generating ${label}...`);
    try {
      images.push(await generate(job, prompt, outDir));
    } catch (err) {
      console.log(`  failed: ${err.message}`);
    }
  }

  fs.writeFileSync(
    path.join(outDir, "metadata.json"),
    JSON.stringify({ theme, prompt, total_cost: totalCost, images }, null, 2)
  );
  makeGallery(theme, images, outDir);

  console.log(`\nDone. ${images.length}/${jobs.length} images saved to ${outDir}`);
  console.log(`Total cost: $${totalCost.toFixed(3)}`);
  console.log(`Open ${path.join(outDir, "gallery.html")} to see the gallery`);
  rl.close();
}

main().catch((err) => {
  console.error("Error:", err.message);
  rl.close();
});

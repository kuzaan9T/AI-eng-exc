import fs from "node:fs";
import path from "node:path";
import * as readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { writeArticle, writeSummary, writeSocialPosts } from "./lib/content.js";
import { createHeader, createThumbnail } from "./lib/images.js";
import { narrate, VOICES } from "./lib/audio.js";
import { exportSuite } from "./lib/export.js";
import { Tracker } from "./lib/tracker.js";

const BATCH_SIZE = 2; // how many topics run at the same time

const rl = readline.createInterface({ input, output });
const lines = rl[Symbol.asyncIterator]();

async function ask(prompt) {
  output.write(prompt);
  const { value, done } = await lines.next();
  return done ? "" : value.trim();
}

function slugify(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
}

async function runTopic(topic, voice, emotion) {
  const t = new Tracker(topic);

  try {
    // the article is required, everything else is optional
    const article = await t.track("article", () => writeArticle(topic));

    // these don't depend on each other so run them together
    const [summary, social, header, thumbnail] = await Promise.all([
      t.tryTrack("summary", () => writeSummary(article)),
      t.tryTrack("social posts", () => writeSocialPosts(article)),
      t.tryTrack("header image", () => createHeader(topic)),
      t.tryTrack("thumbnail", () => createThumbnail(topic)),
    ]);

    // narrate the summary, or the start of the article if the summary failed
    const narrationText = summary || article.slice(0, 1500);
    const narration = await t.tryTrack("narration", () => narrate(narrationText, voice, emotion));

    const report = {
      topic,
      voice,
      emotion,
      total_cost: t.totalCost,
      total_seconds: t.totalSeconds,
      steps: t.steps,
    };

    const zip = await exportSuite(path.join("output", slugify(topic)), {
      topic, article, summary, social, header, thumbnail, narration, report,
    });

    const failed = t.steps.filter((s) => !s.ok).length;
    return { topic, status: failed ? `done (${failed} failed)` : "done", cost: t.totalCost, seconds: t.totalSeconds, zip, steps: t.steps };
  } catch (err) {
    console.log(`  [${topic}] failed: ${err.message}`);
    return { topic, status: "failed", cost: t.totalCost, seconds: t.totalSeconds, error: err.message, steps: t.steps };
  }
}

async function main() {
  console.log("=== AI Content Studio ===\n");

  const topics = (await ask("Topics (separate with commas to batch): "))
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!topics.length) return rl.close();

  console.log(`Voices: ${VOICES.join(", ")}`);
  const voiceInput = await ask("Voice (default coral): ");
  const voice = VOICES.includes(voiceInput) ? voiceInput : "coral";
  const emotion = (await ask("Narration emotion (default warm and friendly): ")) || "warm and friendly";
  rl.close();

  console.log(`\nProcessing ${topics.length} topic(s), ${BATCH_SIZE} at a time\n`);

  const start = Date.now();
  const results = [];
  for (let i = 0; i < topics.length; i += BATCH_SIZE) {
    const batch = topics.slice(i, i + BATCH_SIZE);
    results.push(...(await Promise.all(batch.map((topic) => runTopic(topic, voice, emotion)))));
  }

  // performance + cost overview
  console.log("\n--- Steps ---");
  console.table(
    results.flatMap((r) =>
      r.steps.map((s) => ({
        topic: r.topic,
        step: s.step,
        model: s.model || "-",
        fallback: s.fallback ? "yes" : "",
        seconds: (s.ms / 1000).toFixed(1),
        cost: `$${s.cost.toFixed(4)}`,
        ok: s.ok ? "yes" : "no",
      }))
    )
  );

  console.log("--- Summary ---");
  console.table(
    results.map((r) => ({
      topic: r.topic,
      status: r.status,
      seconds: r.seconds.toFixed(1),
      cost: `$${r.cost.toFixed(4)}`,
      package: r.zip || "-",
    }))
  );

  const totalCost = results.reduce((s, r) => s + r.cost, 0);
  const totalSeconds = (Date.now() - start) / 1000;
  console.log(`Total: $${totalCost.toFixed(4)} in ${totalSeconds.toFixed(1)}s`);

  fs.mkdirSync("output", { recursive: true });
  fs.writeFileSync(
    path.join("output", "batch-report.json"),
    JSON.stringify({ total_cost: totalCost, total_seconds: totalSeconds, results }, null, 2)
  );
}

main().catch((err) => {
  console.error("Error:", err.message);
  rl.close();
});

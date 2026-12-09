import "dotenv/config";
import OpenAI from "openai";
import * as readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

if (!process.env.OPENAI_API_KEY) {
  console.error("Missing OPENAI_API_KEY. Copy .env.example to .env and add your key.");
  process.exit(1);
}

const client = new OpenAI();
const rl = readline.createInterface({ input, output });
const lines = rl[Symbol.asyncIterator]();

// Reads one line of input. Uses the line iterator so no input is lost when
// several lines arrive at once (e.g. piped input). Returns null on end of input.
async function ask(prompt) {
  output.write(prompt);
  const { value, done } = await lines.next();
  return done ? null : value;
}

// Bonus: temperature presets for creative vs factual content
const MODES = {
  1: { name: "factual", temperature: 0.2 },
  2: { name: "balanced", temperature: 0.7 },
  3: { name: "creative", temperature: 1.2 },
};

/**
 * Sends messages to OpenAI with streaming enabled, printing tokens as they arrive.
 * Returns the full response text.
 */
async function streamCompletion(messages, temperature) {
  const stream = await client.chat.completions.create({
    model: MODEL,
    messages,
    temperature,
    stream: true,
  });

  let full = "";
  for await (const chunk of stream) {
    const token = chunk.choices[0]?.delta?.content || "";
    full += token;
    output.write(token);
  }
  output.write("\n");
  return full;
}

async function chooseMode() {
  console.log("\nContent style:");
  console.log("  1) Factual  (temperature 0.2)");
  console.log("  2) Balanced (temperature 0.7)");
  console.log("  3) Creative (temperature 1.2)");
  console.log("  or type a custom temperature between 0 and 2");

  while (true) {
    const raw = await ask("Choose [1-3 or number, default 2]: ");
    if (raw === null) return MODES[2];
    const answer = raw.trim();
    if (answer === "") return MODES[2];
    if (MODES[answer]) return MODES[answer];

    const custom = Number(answer);
    if (!Number.isNaN(custom) && custom >= 0 && custom <= 2) {
      return { name: "custom", temperature: custom };
    }
    console.log("Invalid choice, try again.");
  }
}

async function main() {
  console.log("=== Smart Content Assistant ===");

  // 1. Take user input for a topic
  let topic = "";
  while (!topic) {
    const raw = await ask("\nEnter a blog post topic: ");
    if (raw === null) {
      console.log("\nNo topic entered. Goodbye!");
      rl.close();
      return;
    }
    topic = raw.trim();
  }

  const mode = await chooseMode();
  console.log(`\nUsing ${mode.name} mode (temperature ${mode.temperature}).`);

  const messages = [
    {
      role: "system",
      content:
        "You are a helpful content assistant who writes clear, well-structured blog content.",
    },
    {
      role: "user",
      content: `Create a detailed blog post outline about: "${topic}". Use a title, numbered main sections, and bullet-point subsections.`,
    },
  ];

  // 2 + 3. Generate the outline, streaming to show progress
  console.log("\n--- Blog Post Outline ---\n");
  const outline = await streamCompletion(messages, mode.temperature);
  messages.push({ role: "assistant", content: outline });

  // 4. Summarize the outline in 2 sentences (low temperature for accuracy)
  console.log("\n--- Summary ---\n");
  const summary = await streamCompletion(
    [
      ...messages,
      { role: "user", content: "Summarize the outline above in exactly 2 sentences." },
    ],
    0.3
  );
  messages.push(
    { role: "user", content: "Summarize the outline above in exactly 2 sentences." },
    { role: "assistant", content: summary }
  );

  // 5. Answer follow-up questions with full conversation context
  console.log('\nAsk follow-up questions about the topic (type "exit" to quit).');
  while (true) {
    const raw = await ask("\nYou: ");
    if (raw === null) break;
    const question = raw.trim();
    if (!question) continue;
    if (["exit", "quit"].includes(question.toLowerCase())) break;

    messages.push({ role: "user", content: question });
    output.write("\nAssistant: ");
    const answer = await streamCompletion(messages, mode.temperature);
    messages.push({ role: "assistant", content: answer });
  }

  console.log("Goodbye!");
  rl.close();
}

main().catch((err) => {
  console.error("\nError:", err.message);
  rl.close();
  process.exit(1);
});

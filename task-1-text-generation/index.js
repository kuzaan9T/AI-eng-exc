import "dotenv/config";
import OpenAI from "openai";
import * as readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const client = new OpenAI();
const rl = readline.createInterface({ input, output });
const lines = rl[Symbol.asyncIterator]();

async function ask(prompt) {
  output.write(prompt);
  const { value, done } = await lines.next();
  return done ? null : value.trim();
}

// Streams the response to the terminal and returns the full text
async function stream(messages, temperature) {
  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages,
    temperature,
    stream: true,
  });

  let text = "";
  for await (const chunk of response) {
    const token = chunk.choices[0]?.delta?.content || "";
    text += token;
    output.write(token);
  }
  output.write("\n");
  return text;
}

async function main() {
  // 1. Take user input for a topic
  const topic = await ask("Enter a topic: ");
  if (!topic) return rl.close();

  // Bonus: temperature control for creative vs factual content
  const style = await ask("Content style - (1) factual or (2) creative: ");
  const temperature = style === "2" ? 1.2 : 0.2;

  const messages = [
    { role: "user", content: `Create a blog post outline about: ${topic}` },
  ];

  // 2 + 3. Generate a blog post outline, streaming to show progress
  console.log("\n--- Outline ---\n");
  const outline = await stream(messages, temperature);
  messages.push({ role: "assistant", content: outline });

  // 4. Summarize the outline in 2 sentences
  console.log("\n--- Summary ---\n");
  messages.push({ role: "user", content: "Summarize the outline in 2 sentences." });
  const summary = await stream(messages, temperature);
  messages.push({ role: "assistant", content: summary });

  // 5. Answer follow-up questions about the topic
  while (true) {
    const question = await ask('\nFollow-up question (or "exit"): ');
    if (question === null || question === "exit") break;
    if (!question) continue;

    messages.push({ role: "user", content: question });
    const answer = await stream(messages, temperature);
    messages.push({ role: "assistant", content: answer });
  }

  rl.close();
}

main().catch((err) => {
  console.error("Error:", err.message);
  rl.close();
});

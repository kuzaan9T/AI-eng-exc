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

// prints the reply as it comes in
async function stream(messages, temperature) {
  const res = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages,
    temperature,
    stream: true,
  });

  let text = "";
  for await (const chunk of res) {
    const part = chunk.choices[0]?.delta?.content || "";
    text += part;
    output.write(part);
  }
  output.write("\n");
  return text;
}

async function main() {
  const topic = await ask("Enter a topic: ");
  if (!topic) return rl.close();

  // low temp = factual, high temp = creative
  const style = await ask("Content style - (1) factual or (2) creative: ");
  const temperature = style === "2" ? 1.2 : 0.2;

  const messages = [
    { role: "user", content: `Create a blog post outline about: ${topic}` },
  ];

  console.log("\n--- Outline ---\n");
  const outline = await stream(messages, temperature);
  messages.push({ role: "assistant", content: outline });

  console.log("\n--- Summary ---\n");
  messages.push({ role: "user", content: "Summarize the outline in 2 sentences." });
  const summary = await stream(messages, temperature);
  messages.push({ role: "assistant", content: summary });

  // keep the chat history so it remembers the topic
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

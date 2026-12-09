import "dotenv/config";
import OpenAI from "openai";
import fs from "node:fs";
import path from "node:path";

const client = new OpenAI();

// each speaker has their own voice and a base personality
const speakers = {
  Maya: {
    voice: "coral",
    instructions: "You are Maya, a cheerful young woman who talks fast and smiles a lot.",
  },
  Leo: {
    voice: "onyx",
    instructions: "You are Leo, a calm older man with a deep, slow and thoughtful voice.",
  },
  Sam: {
    voice: "fable",
    instructions: "You are Sam, a nervous teenager who often hesitates.",
  },
};

// emotion changes line by line
const conversation = [
  { speaker: "Maya", emotion: "excited", text: "Guys! I just got the tickets for the concert, we're actually going!" },
  { speaker: "Leo", emotion: "skeptical", text: "Hold on. Isn't that the same night as Sam's exam?" },
  { speaker: "Sam", emotion: "worried and anxious", text: "Oh no... it is. I totally forgot. What do I do?" },
  { speaker: "Maya", emotion: "sympathetic and gentle", text: "Hey, don't panic. The exam is in the morning, the concert starts at nine." },
  { speaker: "Leo", emotion: "warm and reassuring", text: "She's right. Study hard this week, and you'll have earned the night off." },
  { speaker: "Sam", emotion: "relieved and happy", text: "Okay... okay, yeah. That actually works. Thanks, you two!" },
];

const outDir = "output";
fs.mkdirSync(outDir, { recursive: true });

for (const [i, line] of conversation.entries()) {
  const s = speakers[line.speaker];
  const file = path.join(outDir, `${String(i + 1).padStart(2, "0")}_${line.speaker.toLowerCase()}.mp3`);

  console.log(`${line.speaker} (${line.emotion}): ${line.text}`);

  const res = await client.audio.speech.create({
    model: "gpt-4o-mini-tts",
    voice: s.voice,
    input: line.text,
    instructions: `${s.instructions} Say this line in a ${line.emotion} tone.`,
    response_format: "mp3",
  });

  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  console.log(`  saved ${file}`);
}

console.log("\nDone!");

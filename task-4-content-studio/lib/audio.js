import { client } from "./client.js";
import { withFallback } from "./resilience.js";

export const VOICES = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer"];
const TTS1_VOICES = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"];

async function speak(params) {
  const res = await client.audio.speech.create({ ...params, response_format: "mp3" });
  return Buffer.from(await res.arrayBuffer());
}

// gpt-4o-mini-tts supports emotion instructions, tts-1 is the fallback (no instructions)
export function narrate(text, voice, emotion) {
  const words = text.split(/\s+/).length;

  return withFallback([
    {
      model: "gpt-4o-mini-tts",
      run: async () => ({
        result: await speak({
          model: "gpt-4o-mini-tts",
          voice,
          input: text,
          instructions: `Narrate this like a podcast host. Tone and emotion: ${emotion}.`,
        }),
        cost: (words / 150) * 0.015, // rough estimate, about $0.015 per minute
      }),
    },
    {
      model: "tts-1",
      run: async () => ({
        result: await speak({
          model: "tts-1",
          voice: TTS1_VOICES.includes(voice) ? voice : "alloy",
          input: text,
        }),
        cost: (text.length * 15) / 1_000_000, // $15 per 1M characters
      }),
    },
  ]);
}

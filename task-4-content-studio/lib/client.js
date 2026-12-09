import "dotenv/config";
import OpenAI from "openai";

// retries are handled by us in resilience.js so we can log them
export const client = new OpenAI({ maxRetries: 0, timeout: 120_000 });

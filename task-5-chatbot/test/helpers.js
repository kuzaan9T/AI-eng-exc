import mongoose from "mongoose";
import { connectDb, disconnectDb } from "../src/db.js";

// no waiting between retries in tests
process.env.RETRY_BASE_MS = "1";

const TEST_DB_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017";

// each test file gets its own database so they can run in parallel
export async function setupDb(name) {
  await connectDb(`${TEST_DB_URI}/chatbot_test_${name}`);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
}

export async function teardownDb() {
  await mongoose.connection.dropDatabase();
  await disconnectDb();
}

// replaces global fetch. handler gets (url, options) and returns { status, body }
export function mockFetch(handler) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    const out = await handler(String(url), options);
    if (out instanceof Error) throw out;
    const { status = 200, body = {} } = out;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  };
  return {
    calls,
    restore: () => (globalThis.fetch = original),
  };
}
